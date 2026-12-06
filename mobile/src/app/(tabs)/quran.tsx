import { StyleSheet, Text, View } from 'react-native';
import { Arabic, Card, Feather, Screen, Small, Title } from '@/components/ui';
import { colours, space } from '@/lib/theme';

/**
 * The Quran tab. The reader, translations and recitation need verified text and licensed audio, which are added in
 * Phase 3 with their sources named. Until then this says so plainly, and shows nothing that hasn't been checked.
 */
export default function Quran() {
  return (
    <Screen>
      <Title>Quran</Title>
      <Small style={{ marginBottom: space.lg }}>Read, listen and memorise, with every text and translation from a named source.</Small>
      <Card style={styles.hero}>
        <Arabic size={36} colour={colours.gold}>
          بِسْمِ ٱللَّهِ
        </Arabic>
        <Text style={styles.heroTitle}>The Quran reader is being prepared</Text>
        <Small style={{ color: 'rgba(255,255,255,0.85)', textAlign: 'center' }}>
          We only add Quranic text, translations and recitations from verified, licensed sources, each reviewed before it appears. Learn the letters now, and the reader will be ready when you are.
        </Small>
      </Card>
      {[
        { icon: 'book-open' as const, title: 'Surah reader', text: 'Arabic text with optional translation and transliteration.' },
        { icon: 'headphones' as const, title: 'Verse-by-verse audio', text: 'Choose a reciter, repeat a verse, slow it down.' },
        { icon: 'bookmark' as const, title: 'Bookmarks and memorisation', text: 'Track the verses you are learning by heart.' },
        { icon: 'search' as const, title: 'Search', text: 'Find a surah or verse quickly.' },
      ].map((f) => (
        <View key={f.title} style={styles.feature}>
          <View style={styles.icon}>
            <Feather name={f.icon} size={18} color={colours.emerald} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.featureTitle}>{f.title}</Text>
            <Small>{f.text}</Small>
          </View>
          <Small style={styles.soon}>Soon</Small>
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colours.emeraldDark, borderColor: colours.emeraldDark, alignItems: 'center', gap: space.sm, paddingVertical: space.xl },
  heroTitle: { color: colours.white, fontSize: 19, fontWeight: '800', textAlign: 'center' },
  feature: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: colours.line },
  icon: { width: 38, height: 38, borderRadius: 19, backgroundColor: colours.emeraldSoft, alignItems: 'center', justifyContent: 'center' },
  featureTitle: { fontWeight: '800', color: colours.ink, fontSize: 15 },
  soon: { fontWeight: '800', color: colours.goldDark },
});
