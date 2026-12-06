import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colours, radius, space } from '@/lib/theme';
import { encouragement, percent, plural, xpReason } from '@/lib/format';
import type { CompletionResult } from '@/lib/types';
import { Bar, Body, Button, Feather, Small, Title } from './ui';

/** The celebration at the end of a lesson: XP earned and why, the streak, the day's goal and anything newly earned. */
export function CompletionSummary({ result, onDone, onNext }: { result: CompletionResult; onDone: () => void; onNext?: () => void }) {
  const goal = result.dailyGoal;
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.column}>
          <View style={styles.burst}>
            <Feather name="award" size={56} color={colours.gold} />
          </View>
          <Title style={{ textAlign: 'center' }}>{result.mistakes === 0 ? 'Perfect lesson!' : 'Lesson complete!'}</Title>
          <Body muted style={{ textAlign: 'center', marginBottom: space.xl }}>{encouragement(result.accuracy)}</Body>

          <View style={styles.tiles}>
            <Tile icon="zap" colour={colours.gold} label="XP earned" value={`+${result.xpEarned}`} />
            <Tile icon="target" colour={colours.emerald} label="Accuracy" value={percent(result.accuracy)} />
            <Tile icon="sun" colour={colours.flame} label="Streak" value={plural(result.streak.current, 'day')} />
          </View>

          <View style={styles.card}>
            {result.xpBreakdown.map((line, i) => (
              <View key={i} style={styles.line}>
                <Text style={styles.lineLabel}>{xpReason(line.reason)}</Text>
                <Text style={styles.lineXp}>+{line.amount} XP</Text>
              </View>
            ))}
            {!result.recorded ? <Small>This lesson had already been saved, so nothing was counted twice.</Small> : null}
          </View>

          {result.streakExtended ? <Note icon="sun" colour={colours.flame} text={result.streak.current === 1 ? 'You started a streak! Come back tomorrow to keep it going.' : `Your streak is now ${plural(result.streak.current, 'day')}. Keep it up!`} /> : null}
          {result.leveledUp ? <Note icon="trending-up" colour={colours.emerald} text={`You reached level ${result.level.level}!`} /> : null}
          {result.challengeJustCompleted ? <Note icon="star" colour={colours.gold} text={`Today's challenge done: ${goal.challenge.title}.`} /> : null}

          <View style={styles.card}>
            <View style={styles.line}>
              <Text style={styles.lineLabel}>{goal.met ? 'Daily goal reached' : "Today's goal"}</Text>
              <Text style={styles.lineXp}>
                {Math.min(goal.earnedXp, goal.goalXp)} / {goal.goalXp} XP
              </Text>
            </View>
            <Bar value={goal.earnedXp / goal.goalXp} colour={goal.met ? colours.gold : colours.emerald} />
          </View>

          {result.newAchievements.map((a) => (
            <View key={a.code} style={[styles.card, styles.achievement]}>
              <View style={styles.badge}>
                <Feather name={a.icon as keyof typeof Feather.glyphMap} size={26} color={colours.white} />
              </View>
              <View style={{ flex: 1 }}>
                <Small style={{ color: colours.goldDark, fontWeight: '800' }}>NEW ACHIEVEMENT</Small>
                <Text style={styles.lineLabel}>{a.title}</Text>
                <Small>{a.description}</Small>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.column}>
          {onNext ? <Button label="Next lesson" onPress={onNext} icon="arrow-right" /> : null}
          <Button label={onNext ? 'Back to the path' : 'Continue'} kind={onNext ? 'ghost' : 'primary'} onPress={onDone} style={onNext ? { marginTop: space.sm } : undefined} />
        </View>
      </View>
    </SafeAreaView>
  );
}

function Tile({ icon, colour, label, value }: { icon: keyof typeof Feather.glyphMap; colour: string; label: string; value: string }) {
  return (
    <View style={[styles.tile, { borderColor: colour }]}>
      <Text style={[styles.tileLabel, { backgroundColor: colour }]}>{label}</Text>
      <View style={styles.tileValue}>
        <Feather name={icon} size={18} color={colour} />
        <Text style={[styles.tileText, { color: colour }]}>{value}</Text>
      </View>
    </View>
  );
}

function Note({ icon, colour, text }: { icon: keyof typeof Feather.glyphMap; colour: string; text: string }) {
  return (
    <View style={[styles.card, styles.achievement]}>
      <Feather name={icon} size={22} color={colour} />
      <Text style={[styles.lineLabel, { flex: 1 }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colours.cream },
  body: { padding: space.lg, paddingBottom: space.xxl },
  column: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  burst: { alignSelf: 'center', width: 112, height: 112, borderRadius: 56, backgroundColor: colours.goldSoft, alignItems: 'center', justifyContent: 'center', marginVertical: space.lg },
  tiles: { flexDirection: 'row', gap: space.sm, marginBottom: space.lg },
  tile: { flex: 1, borderWidth: 2, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colours.white },
  tileLabel: { color: colours.white, fontWeight: '800', fontSize: 12, textAlign: 'center', paddingVertical: 4 },
  tileValue: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.md },
  tileText: { fontWeight: '800', fontSize: 17 },
  card: { backgroundColor: colours.white, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: colours.line, marginBottom: space.md, gap: space.sm },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  lineLabel: { fontSize: 15, fontWeight: '700', color: colours.ink },
  lineXp: { fontSize: 15, fontWeight: '800', color: colours.goldDark },
  achievement: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  badge: { width: 52, height: 52, borderRadius: 26, backgroundColor: colours.gold, alignItems: 'center', justifyContent: 'center' },
  footer: { padding: space.lg, borderTopWidth: 1, borderTopColor: colours.line },
});
