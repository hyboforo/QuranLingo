import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Loading } from '@/components/ui';
import { SessionProvider, useSession } from '@/lib/session';
import { colours } from '@/lib/theme';
import { configureAudio } from '@/lib/audio';

const queries = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });

// React Native has no window focus: refresh when the app comes back to the front, so yesterday's streak isn't shown today.
if (Platform.OS !== 'web') AppState.addEventListener('change', (status) => focusManager.setFocused(status === 'active'));
void configureAudio(false);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    'Amiri-Regular': require('../../assets/fonts/Amiri-Regular.ttf'),
    'Amiri-Bold': require('../../assets/fonts/Amiri-Bold.ttf'),
  });
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queries}>
        <SessionProvider>
          <StatusBar style="dark" />
          {fontsLoaded || fontError ? <Routes /> : <Loading />}
        </SessionProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

/** Signed out, only the welcome and account screens exist; signed in, only the app. */
function Routes() {
  const { status } = useSession();
  if (status === 'loading') return <Loading />;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colours.cream } }}>
      <Stack.Protected guard={status === 'signed-out'}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      <Stack.Protected guard={status === 'signed-in'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="lesson/[id]" options={{ gestureEnabled: false, animation: 'slide_from_bottom' }} />
        <Stack.Screen name="practice-session" options={{ gestureEnabled: false, animation: 'slide_from_bottom' }} />
        <Stack.Screen name="review-audio" options={{ headerShown: true, title: 'Review audio', headerTintColor: colours.emerald, headerStyle: { backgroundColor: colours.cream }, headerShadowVisible: false }} />
      </Stack.Protected>
    </Stack>
  );
}
