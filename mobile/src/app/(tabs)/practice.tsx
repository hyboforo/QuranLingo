import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Body, Button, Card, Failed, Feather, Loading, Screen, Small, Title } from '@/components/ui';
import { percent } from '@/lib/format';
import { useHome } from '@/lib/queries';
import { colours, space } from '@/lib/theme';

/** Practice: a mixed review of what has been learned, weakest and most overdue first. */
export default function Practice() {
  const home = useHome();
  const { refetch } = home;
  useFocusEffect(useCallback(() => void refetch(), [refetch]));

  if (home.isPending) return <Loading />;
  if (home.isError) return <Failed error={home.error} retry={home.refetch} />;
  const { revision, canPractise } = home.data;
  const due = revision.filter((r) => r.due);

  return (
    <Screen>
      <Title>Practice</Title>
      <Small style={{ marginBottom: space.lg }}>A short mixed review of what you've learned. Each session earns 10 XP, and mistakes come back sooner.</Small>

      {canPractise ? (
        <Card style={styles.hero}>
          <Feather name="refresh-cw" size={30} color={colours.gold} />
          <Text style={styles.heroTitle}>{due.length ? `${due.length} ${due.length === 1 ? 'skill' : 'skills'} ready to review` : 'Keep your letters fresh'}</Text>
          <Body style={{ color: 'rgba(255,255,255,0.85)', marginBottom: space.lg, textAlign: 'center' }}>About 8 questions, a few minutes.</Body>
          <Button label="Start practice" kind="gold" icon="play" onPress={() => router.push('/practice-session')} style={{ alignSelf: 'stretch' }} />
        </Card>
      ) : (
        <Card>
          <Feather name="lock" size={24} color={colours.faint} />
          <Text style={[styles.cardTitle, { marginTop: space.sm }]}>Finish your first lesson to unlock practice</Text>
          <Small>Practice reviews what you've already learned, so it opens after Lesson 1.</Small>
          <Button label="Go to lessons" kind="secondary" onPress={() => router.push('/')} style={{ marginTop: space.md }} />
        </Card>
      )}

      {revision.length > 0 ? (
        <>
          <Text style={styles.section}>Your skills</Text>
          {revision.map((r) => (
            <View key={r.skill} style={styles.skill}>
              <View style={[styles.dot, { backgroundColor: r.due ? colours.flame : colours.right }]} />
              <Text style={styles.skillLabel}>{r.label}</Text>
              <Small>{r.accuracy == null ? '' : percent(r.accuracy)}</Small>
              <Small style={{ width: 92, textAlign: 'right', color: r.due ? colours.flame : colours.muted, fontWeight: '700' }}>{r.due ? 'Review now' : 'Looking good'}</Small>
            </View>
          ))}
        </>
      ) : null}

      <Text style={styles.section}>Coming soon</Text>
      {[
        { icon: 'headphones' as const, title: 'Listening practice', text: 'Hear a letter or word and pick what you heard, once reviewed recitation audio is added.' },
        { icon: 'mic' as const, title: 'Pronunciation practice', text: 'Record yourself and compare with a reciter.' },
        { icon: 'bookmark' as const, title: 'Memorisation review', text: 'Revise the verses you are memorising, on a schedule.' },
      ].map((c) => (
        <Card key={c.title} style={{ flexDirection: 'row', gap: space.md, opacity: 0.75 }}>
          <Feather name={c.icon} size={22} color={colours.faint} />
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>{c.title}</Text>
            <Small>{c.text}</Small>
          </View>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colours.emerald, borderColor: colours.emerald, alignItems: 'center' },
  heroTitle: { color: colours.white, fontSize: 20, fontWeight: '800', marginTop: space.sm, textAlign: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colours.ink },
  section: { fontSize: 18, fontWeight: '800', color: colours.ink, marginTop: space.lg, marginBottom: space.md },
  skill: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colours.line },
  dot: { width: 10, height: 10, borderRadius: 5 },
  skillLabel: { flex: 1, fontWeight: '700', color: colours.ink, fontSize: 15 },
});
