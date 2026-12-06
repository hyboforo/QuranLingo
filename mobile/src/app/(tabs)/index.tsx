import { useCallback } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { PathMap } from '@/components/PathMap';
import { ChallengeCard, GoalCard, StatsBar } from '@/components/Stats';
import { Body, Button, Card, Failed, Feather, Loading, Small, Title } from '@/components/ui';
import { greeting } from '@/lib/format';
import { useHome, usePath } from '@/lib/queries';
import { colours, space } from '@/lib/theme';

/** Learn: today's numbers, what to do next, and the whole path. */
export default function Learn() {
  const home = useHome();
  const path = usePath();
  const { refetch: refetchHome } = home;
  const { refetch: refetchPath } = path;
  useFocusEffect(
    useCallback(() => {
      void refetchHome();
      void refetchPath();
    }, [refetchHome, refetchPath]),
  );

  if (home.isPending || path.isPending) return <Loading />;
  if (home.isError || path.isError) return <Failed error={home.error ?? path.error} retry={() => (home.refetch(), path.refetch())} />;
  const h = home.data;
  const due = h.revision.filter((r) => r.due);

  return (
    <SafeAreaView style={{ flex: 1 }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl }}
        refreshControl={<RefreshControl refreshing={home.isRefetching} onRefresh={() => (home.refetch(), path.refetch())} tintColor={colours.emerald} />}
      >
        <View style={styles.column}>
          <StatsBar streak={h.streak} totalXp={h.totalXp} level={h.level} />
          <Title>{greeting(h.partOfDay, h.displayName)}</Title>
          <Small style={{ marginBottom: space.lg }}>
            {h.streak.learnedToday ? 'You have learned today. Your streak is safe.' : h.streak.current > 0 ? `Learn today to keep your ${h.streak.current}-day streak.` : 'A few minutes today starts your streak.'}
          </Small>

          {h.continueLesson ? (
            <Card style={styles.continue}>
              <Small style={{ color: colours.gold, fontWeight: '800' }}>{h.continueLesson.firstTime ? 'START HERE' : 'CONTINUE'} · {h.continueLesson.unitTitle.toUpperCase()}</Small>
              <Text style={styles.continueTitle}>{h.continueLesson.title}</Text>
              {h.continueLesson.description ? <Body style={{ color: 'rgba(255,255,255,0.85)', marginBottom: space.md }}>{h.continueLesson.description}</Body> : null}
              <Button label={h.continueLesson.firstTime ? 'Start lesson' : 'Continue learning'} kind="gold" icon="play" onPress={() => router.push({ pathname: '/lesson/[id]', params: { id: h.continueLesson!.id } })} />
            </Card>
          ) : (
            <Card>
              <Text style={styles.cardTitle}>You've finished every lesson released so far</Text>
              <Small>New units are on their way. Until then, practice keeps the letters fresh.</Small>
            </Card>
          )}

          <GoalCard goal={h.dailyGoal} />
          <ChallengeCard challenge={h.dailyGoal.challenge} />

          {h.canPractise && due.length > 0 ? (
            <Card onPress={() => router.push('/practice')} label="Review letters due for revision">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <Feather name="refresh-cw" size={22} color={colours.emerald} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Time to review</Text>
                  <Small numberOfLines={2}>{due.map((r) => r.label).join(', ')}</Small>
                </View>
                <Feather name="chevron-right" size={22} color={colours.faint} />
              </View>
            </Card>
          ) : null}

          <Text style={styles.section}>{path.data.course.title}</Text>
          <PathMap units={path.data.units} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  continue: { backgroundColor: colours.emerald, borderColor: colours.emerald },
  continueTitle: { color: colours.white, fontSize: 22, fontWeight: '800', marginVertical: 4 },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colours.ink, marginBottom: 2 },
  section: { fontSize: 20, fontWeight: '800', color: colours.ink, marginTop: space.lg, marginBottom: space.lg },
});
