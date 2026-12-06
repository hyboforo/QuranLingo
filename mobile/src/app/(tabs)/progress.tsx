import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Bar, Card, Failed, Feather, Loading, Screen, Small, Title } from '@/components/ui';
import { percent, weekday } from '@/lib/format';
import { useProgress } from '@/lib/queries';
import { colours, radius, space } from '@/lib/theme';

export default function ProgressScreen() {
  const progress = useProgress();
  const { refetch } = progress;
  useFocusEffect(useCallback(() => void refetch(), [refetch]));

  if (progress.isPending) return <Loading />;
  if (progress.isError) return <Failed error={progress.error} retry={progress.refetch} />;
  const p = progress.data;
  const most = Math.max(1, ...p.weeklyActivity.map((d) => Math.max(d.xp, d.goalXp ?? 0)));

  return (
    <Screen>
      <Title>Your progress</Title>
      <Small style={{ marginBottom: space.lg }}>Reading level: {p.readingLevel}</Small>

      <View style={styles.grid}>
        <Stat icon="sun" colour={colours.flame} value={`${p.streak.current}`} label="Day streak" />
        <Stat icon="zap" colour={colours.goldDark} value={`${p.totalXp}`} label="Total XP" />
        <Stat icon="award" colour={colours.emerald} value={`${p.level.level}`} label="Level" />
        <Stat icon="trending-up" colour={colours.flame} value={`${p.streak.longest}`} label="Longest streak" />
      </View>

      <Card>
        <View style={styles.between}>
          <Text style={styles.cardTitle}>Level {p.level.level}</Text>
          <Small>
            {p.level.xpIntoLevel} / {p.level.xpForLevel} XP to level {p.level.level + 1}
          </Small>
        </View>
        <Bar value={p.level.xpIntoLevel / p.level.xpForLevel} colour={colours.gold} />
      </Card>

      <Card>
        <Text style={styles.cardTitle}>This week</Text>
        <View style={styles.chart} accessibilityLabel={`XP over the last 7 days: ${p.weeklyActivity.map((d) => `${weekday(d.day)} ${d.xp}`).join(', ')}`}>
          {p.weeklyActivity.map((d) => (
            <View key={d.day} style={styles.barColumn}>
              <Small style={styles.barValue}>{d.xp || ''}</Small>
              <View style={styles.barTrack}>
                <View style={[styles.barFill, { height: `${(d.xp / most) * 100}%`, backgroundColor: d.goalMet ? colours.gold : colours.emerald }]} />
              </View>
              <Small style={{ fontWeight: '700' }}>{weekday(d.day)}</Small>
            </View>
          ))}
        </View>
        <Small>
          <Text style={{ color: colours.goldDark, fontWeight: '800' }}>Gold</Text> days met the daily goal. Goal met on {percent(p.goalCompletionRate)} of the last 30 days.
        </Small>
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Learning</Text>
        <Row label="Lessons completed" value={`${p.lessonsCompleted} of ${p.lessonsAvailable}`} />
        <Row label="Units completed" value={`${p.unitsCompleted} of ${p.unitsAvailable}`} />
        <Row label="Letters mastered" value={`${p.lettersMastered} of ${p.lettersTotal}`} />
        <Row label="Practice sessions" value={`${p.practiceSessions}`} />
        <Row label="Words learned" value={p.wordsLearned ? `${p.wordsLearned}` : 'From Unit 7'} />
        <Row label="Surahs studied" value={p.surahsStudied ? `${p.surahsStudied}` : 'From Unit 8'} />
        <Row label="Verses memorised" value={p.versesMemorised ? `${p.versesMemorised}` : 'Coming later'} last />
      </Card>

      {p.needsRevision.length ? (
        <Card>
          <Text style={styles.cardTitle}>Needs revision</Text>
          {p.needsRevision.map((r) => (
            <Row key={r.skill} label={r.label} value={r.accuracy == null ? 'Due' : percent(r.accuracy)} />
          ))}
        </Card>
      ) : null}

      <Text style={styles.section}>Achievements</Text>
      <View style={styles.badges}>
        {p.achievements.map((a) => (
          <View key={a.code} style={[styles.badge, !a.earned && { opacity: 0.45 }]} accessibilityLabel={`${a.title}: ${a.description}${a.earned ? ', earned' : ', not yet earned'}`}>
            <View style={[styles.badgeIcon, { backgroundColor: a.earned ? colours.gold : colours.locked }]}>
              <Feather name={(a.earned ? a.icon : 'lock') as keyof typeof Feather.glyphMap} size={22} color={colours.white} />
            </View>
            <Text style={styles.badgeTitle} numberOfLines={2}>
              {a.title}
            </Text>
            <Small style={{ textAlign: 'center' }} numberOfLines={3}>
              {a.description}
            </Small>
          </View>
        ))}
      </View>
    </Screen>
  );
}

function Stat({ icon, colour, value, label }: { icon: keyof typeof Feather.glyphMap; colour: string; value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Feather name={icon} size={20} color={colour} />
      <View>
        <Text style={styles.statValue}>{value}</Text>
        <Small>{label}</Small>
      </View>
    </View>
  );
}

function Row({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.row, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md },
  stat: { flexBasis: '48%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colours.white, borderRadius: radius.md, borderWidth: 1, borderColor: colours.line, padding: space.md },
  statValue: { fontSize: 20, fontWeight: '800', color: colours.ink },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colours.ink, marginBottom: space.sm },
  chart: { flexDirection: 'row', height: 150, alignItems: 'flex-end', gap: space.sm, marginVertical: space.sm },
  barColumn: { flex: 1, alignItems: 'center', height: '100%' },
  barValue: { height: 18, fontWeight: '700' },
  barTrack: { flex: 1, width: '70%', justifyContent: 'flex-end', backgroundColor: colours.cream, borderRadius: 6, overflow: 'hidden', marginBottom: 4 },
  barFill: { width: '100%', borderRadius: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colours.line },
  rowLabel: { fontSize: 15, color: colours.ink },
  rowValue: { fontSize: 15, fontWeight: '800', color: colours.ink },
  section: { fontSize: 18, fontWeight: '800', color: colours.ink, marginTop: space.md, marginBottom: space.md },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  badge: { width: '31.5%', backgroundColor: colours.white, borderRadius: radius.md, borderWidth: 1, borderColor: colours.line, padding: space.sm, alignItems: 'center', gap: 4 },
  badgeIcon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  badgeTitle: { fontWeight: '800', color: colours.ink, fontSize: 13, textAlign: 'center' },
});
