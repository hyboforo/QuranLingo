import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { Logo } from '@/components/Logo';
import { Arabic, Body, Button, Feather, Screen, Small, Title, colours } from '@/components/ui';
import { space } from '@/lib/theme';

const promises: { icon: keyof typeof Feather.glyphMap; text: string }[] = [
  { icon: 'book-open', text: 'Start from the very first letter, at your own pace' },
  { icon: 'zap', text: 'Short daily lessons, with streaks to keep you going' },
  { icon: 'shield', text: 'Quranic content from named, reviewed sources' },
];

export default function Welcome() {
  return (
    <Screen edges={['top', 'bottom']}>
      <View style={styles.hero}>
        <Logo size={104} />
        <Title style={{ marginTop: space.xl, textAlign: 'center' }}>QuranLingo</Title>
        <Arabic size={30} colour={colours.emerald}>
          اقْرَأْ
        </Arabic>
        <Body muted style={{ textAlign: 'center', maxWidth: 320 }}>
          Learn to read, understand and memorise the Quran, one small step a day.
        </Body>
      </View>
      {promises.map((p) => (
        <View key={p.text} style={styles.promise}>
          <View style={styles.icon}>
            <Feather name={p.icon} size={18} color={colours.emerald} />
          </View>
          <Body style={{ flex: 1 }}>{p.text}</Body>
        </View>
      ))}
      <View style={{ marginTop: space.xl, gap: space.sm }}>
        <Button label="Get started" onPress={() => router.push('/sign-up')} />
        <Button label="I already have an account" kind="secondary" onPress={() => router.push('/sign-in')} />
      </View>
      <Small style={{ textAlign: 'center', marginTop: space.lg }}>Free to learn. No ads.</Small>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', paddingTop: space.xxl, paddingBottom: space.xl },
  promise: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.md },
  icon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colours.emeraldSoft, alignItems: 'center', justifyContent: 'center' },
});
