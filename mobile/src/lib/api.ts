import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { Session } from './types';

/** A refusal from the server, with its code ("wrong_credentials") and a message written to be shown as it is. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Where the API is. EXPO_PUBLIC_API_URL wins; otherwise the computer running the dev server (its address is in Expo's
 * hostUri), so a phone on the same Wi-Fi reaches the local backend; otherwise localhost.
 */
function defaultBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');
  const host = Constants.expoConfig?.hostUri?.split(':')[0];
  if (host && Platform.OS !== 'web') return `http://${host}:8080`;
  return 'http://localhost:8080';
}

/**
 * Talks to the QuranLingo API. The access token lives only in memory and is renewed with the refresh token shortly
 * before it runs out; [onRefreshToken] stores each new refresh token, and [onSignedOut] runs when the session has
 * ended for good (signed out elsewhere, or the password changed).
 */
class Api {
  baseUrl = defaultBaseUrl();
  private session: { accessToken: string; expiresAt: number; refreshToken: string } | null = null;
  private refreshing: Promise<boolean> | null = null;
  onRefreshToken: (token: string | null) => void = () => {};
  onSignedOut: () => void = () => {};

  use(session: Session | null) {
    this.session = session && { accessToken: session.accessToken, expiresAt: Date.parse(session.expiresAt) || 0, refreshToken: session.refreshToken };
    this.onRefreshToken(session?.refreshToken ?? null);
  }

  /** Starts from a refresh token kept from last time: the next request swaps it for a session. */
  resume(refreshToken: string) {
    this.session = { accessToken: '', expiresAt: 0, refreshToken };
  }

  get signedIn() {
    return this.session != null;
  }

  get refreshToken() {
    return this.session?.refreshToken ?? null;
  }

  async request<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    await this.fresh();
    let response = await this.send(path, init);
    if (response.status === 401 && this.session && (await this.refresh())) response = await this.send(path, init);
    if (response.status === 401 && this.session && !path.startsWith('/api/auth/')) {
      this.session = null;
      this.onRefreshToken(null);
      this.onSignedOut();
    }
    return this.read<T>(response);
  }

  get = <T>(path: string) => this.request<T>(path);
  post = <T>(path: string, body?: unknown) => this.request<T>(path, { method: 'POST', body: body ?? {} });
  patch = <T>(path: string, body: unknown) => this.request<T>(path, { method: 'PATCH', body });
  delete = <T>(path: string, body?: unknown) => this.request<T>(path, { method: 'DELETE', body });

  private async send(path: string, init: { method?: string; body?: unknown }) {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    if (this.session?.accessToken) headers.Authorization = `Bearer ${this.session.accessToken}`;
    try {
      return await fetch(`${this.baseUrl}${path}`, { method: init.method ?? 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
    } catch {
      throw new ApiError(0, 'offline', "We couldn't reach QuranLingo. Check your connection and try again.");
    }
  }

  private async read<T>(response: Response): Promise<T> {
    const text = await response.text();
    const body = text ? JSON.parse(text) : null;
    if (!response.ok) {
      throw new ApiError(response.status, body?.code ?? 'error', body?.detail ?? 'Something went wrong. Please try again.');
    }
    return body as T;
  }

  /** Renews the access token a minute before it expires (or when there isn't one yet). */
  private async fresh() {
    if (this.session && this.session.expiresAt - Date.now() < 60_000) await this.refresh();
  }

  private refresh(): Promise<boolean> {
    if (!this.session) return Promise.resolve(false);
    this.refreshing ??= (async () => {
      try {
        const response = await fetch(`${this.baseUrl}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: this.session!.refreshToken }),
        });
        if (!response.ok) return false;
        this.use((await response.json()) as Session);
        return true;
      } catch {
        return false; // offline: keep the refresh token and try again on the next request
      } finally {
        this.refreshing = null;
      }
    })();
    return this.refreshing;
  }
}

export const api = new Api();

export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
