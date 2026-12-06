import { StyleSheet, Text, View } from 'react-native';
import { colours, radius, space } from '@/lib/theme';
import type { Challenge, DailyGoal, Level, Streak } from '@/lib/types';
import { Bar, Feather, Pill, Small } from './ui';

/** The top bar's three numbers: streak, total XP and level. */
export function StatsBar({ streak, totalXp, level }: { streak: Streak; totalXp: number; level: Level }) {
  return (
    <View style={styles.statsBar}>
      <Pill icon="sun" text={`${streak.current}`} colour={streak.learnedToday ? colours.flame : colours.faint} bg={streak.learnedToday ? '#FCE9D9' : colours.creamDeep} />
      <Pill icon="zap" text={`${totalXp} XP`} colour={colours.goldDark} bg={colours.goldSoft} />
      <Pill icon="award" text={`Level ${level.level}`} colour={colours.emerald} bg={colours.emeraldSoft} />
    </View>
  );
}

export function GoalCard({ goal }: { goal: DailyGoal }) {
  return (
    <View style={styles.card}>
      <View style={styles.between}>
        <Text style={styles.cardTitle}>{goal.met ? 'Daily goal reached!' : "Today's goal"}</Text>
        <Text style={styles.cardValue}>
          {Math.min(goal.earnedXp, goal.goalXp)} / {goal.goalXp} XP
        </Text>
      </View>
      <Bar value={goal.earnedXp / goal.goalXp} colour={goal.met ? colours.gold : colours.emerald} />
      {goal.met ? <Small style={{ marginTop: 6 }}>Māshāʾ Allāh. Anything more today is a bonus.</Small> : null}
    </View>
  );
}

export function ChallengeCard({ challenge }: { challenge: Challenge }) {
  return (
    <View style={[styles.card, styles.challenge]}>
      <View style={styles.challengeIcon}>
        <Feather name={challenge.completed ? 'check' : 'star'} size={20} color={colours.white} />
      </View>
      <View style={{ flex: 1 }}>
        <Small style={{ color: colours.goldDark, fontWeight: '800' }}>DAILY CHALLENGE · +{challenge.bonusXp} XP</Small>
        <Text style={styles.cardTitle}>{challenge.title}</Text>
        <View style={{ marginTop: 6 }}>
          <Bar value={challenge.progress / challenge.target} colour={colours.gold} height={8} />
        </View>
        <Small style={{ marginTop: 4 }}>{challenge.completed ? 'Done for today' : `${challenge.progress} of ${challenge.target}`}</Small>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  statsBar: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', marginBottom: space.lg },
  card: { backgroundColor: colours.white, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: colours.line, marginBottom: space.md },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: space.sm },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colours.ink },
  cardValue: { fontSize: 14, fontWeight: '800', color: colours.muted },
  challenge: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start', backgroundColor: '#FFFCF3', borderColor: colours.goldSoft },
  challengeIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: colours.gold, alignItems: 'center', justifyContent: 'center' },
});
