import { Stack } from 'expo-router';
import { colours } from '@/lib/theme';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: true,
        title: '',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colours.cream },
        headerTintColor: colours.emerald,
        headerBackTitle: 'Back',
        contentStyle: { backgroundColor: colours.cream },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
    </Stack>
  );
}
