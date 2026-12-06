import { Tabs } from 'expo-router';
import type { ColorValue } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { colours } from '@/lib/theme';

const icon = (name: keyof typeof Feather.glyphMap) => ({ color, size }: { color: ColorValue; size: number }) => <Feather name={name} size={size} color={color as string} />;

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colours.emerald,
        tabBarInactiveTintColor: colours.faint,
        tabBarStyle: { backgroundColor: colours.white, borderTopColor: colours.line, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontWeight: '700', fontSize: 11, marginBottom: 6 },
        sceneStyle: { backgroundColor: colours.cream },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Learn', tabBarIcon: icon('home') }} />
      <Tabs.Screen name="practice" options={{ title: 'Practice', tabBarIcon: icon('refresh-cw') }} />
      <Tabs.Screen name="quran" options={{ title: 'Quran', tabBarIcon: icon('book-open') }} />
      <Tabs.Screen name="progress" options={{ title: 'Progress', tabBarIcon: icon('bar-chart-2') }} />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: icon('user') }} />
    </Tabs>
  );
}
