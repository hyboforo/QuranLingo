import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError, api } from './api';
import type { Session } from './types';

/**
 * Who is signed in. Only the refresh token is kept on the device (in the Keychain/Keystore; on the web, which has
 * neither, in local storage); the access token lives in memory and is renewed from it.
 */
const KEY = 'quranlingo.refreshToken';

const store = {
  get: () => (Platform.OS === 'web' ? AsyncStorage.getItem(KEY) : SecureStore.getItemAsync(KEY)),
  set: (value: string) => (Platform.OS === 'web' ? AsyncStorage.setItem(KEY, value) : SecureStore.setItemAsync(KEY, value)),
  clear: () => (Platform.OS === 'web' ? AsyncStorage.removeItem(KEY) : SecureStore.deleteItemAsync(KEY)),
};

export const deviceTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

type Status = 'loading' | 'signed-out' | 'signed-in';
type SessionContext = {
  status: Status;
  signIn: (email: string, password: string) => Promise<void>;
  register: (displayName: string, email: string, password: string) => Promise<void>;
  resetPassword: (email: string, code: string, newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** After the account is deleted: forget everything on this device without telling the server. */
  forget: () => Promise<void>;
};

const Context = createContext<SessionContext | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const queries = useQueryClient();

  useEffect(() => {
    api.onRefreshToken = (token) => void (token ? store.set(token) : store.clear()).catch(() => {});
    api.onSignedOut = () => {
      queries.clear();
      setStatus('signed-out');
    };
    (async () => {
      const token = await store.get().catch(() => null);
      if (!token) return setStatus('signed-out');
      api.resume(token);
      try {
        await api.get('/api/me');
        setStatus('signed-in');
      } catch (e) {
        // Offline: stay signed in and let each screen retry. Refused: the session has ended.
        setStatus(e instanceof ApiError && e.status === 0 ? 'signed-in' : api.signedIn ? 'signed-in' : 'signed-out');
      }
    })();
  }, [queries]);

  const begin = useCallback(
    (session: Session) => {
      queries.clear();
      api.use(session);
      setStatus('signed-in');
    },
    [queries],
  );

  const forget = useCallback(async () => {
    api.use(null);
    queries.clear();
    setStatus('signed-out');
  }, [queries]);

  const value = useMemo<SessionContext>(
    () => ({
      status,
      signIn: async (email, password) => begin(await api.post<Session>('/api/auth/login', { email: email.trim(), password })),
      register: async (displayName, email, password) =>
        begin(await api.post<Session>('/api/auth/register', { displayName: displayName.trim(), email: email.trim(), password, timeZone: deviceTimeZone() })),
      resetPassword: async (email, code, newPassword) =>
        begin(await api.post<Session>('/api/auth/reset-password', { email: email.trim(), code: code.trim(), newPassword })),
      signOut: async () => {
        const token = api.refreshToken;
        if (token) await api.post('/api/auth/logout', { refreshToken: token }).catch(() => {});
        await forget();
      },
      forget,
    }),
    [status, begin, forget],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useSession() {
  const value = useContext(Context);
  if (!value) throw new Error('useSession outside SessionProvider');
  return value;
}
