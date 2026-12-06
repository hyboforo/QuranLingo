import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { colours, radius, space } from '@/lib/theme';
import { advance, answer, currentStep, grade, HEARTS, isFinished, newCompletionId, outOfHearts, progressOf, rightAnswerText, selfJudged, startRun, upcomingClips, type LessonRun } from '@/lib/lessonQueue';
import { useComplete } from '@/lib/queries';
import type { Answer, CompletionResult, Exercise } from '@/lib/types';
import { errorMessage } from '@/lib/api';
import { prefetchClips } from '@/lib/audio';
import { Bar, Body, Button, Feather, Heading, Small, Title } from './ui';
import { ExerciseView } from './exercises';
import { CompletionSummary } from './CompletionSummary';

const buzz = (kind: 'right' | 'wrong') => {
  if (Platform.OS === 'web') return;
  void Haptics.notificationAsync(kind === 'right' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
};

/**
 * Plays a list of exercises: one at a time, with hearts, a progress bar and feedback after each answer, then sends the
 * whole attempt to [submitPath] and shows what was earned. Used for both lessons and practice sessions.
 */
export function LessonPlayer({ exercises, submitPath, onExit, onNext, note }: {
  exercises: Exercise[];
  submitPath: string;
  onExit: () => void;
  /** Opens the lesson the result unlocked, if any. */
  onNext?: (lessonId: string) => void;
  note?: string | null;
}) {
  const [run, setRun] = useState<LessonRun>(() => startRun(exercises));
  const [pending, setPending] = useState<Answer | null>(null);
  const [checked, setChecked] = useState<{ correct: boolean } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [result, setResult] = useState<CompletionResult | null>(null);
  const completion = useRef<{ id: string; at: string } | null>(null);
  const complete = useComplete(submitPath);

  const step = currentStep(run);

  // Fetch the next few clips while this step is on screen, so the next one plays at once (and offline later).
  const clips = upcomingClips(run).join(' ');
  useEffect(() => prefetchClips(clips.split(' ')), [clips]);

  const submit = (finished: LessonRun) => {
    completion.current ??= { id: newCompletionId(), at: new Date().toISOString() };
    complete.mutate(
      { clientCompletionId: completion.current.id, completedAt: completion.current.at, attempts: finished.attempts },
      { onSuccess: setResult },
    );
  };

  const restart = () => {
    completion.current = null;
    complete.reset();
    setRun(startRun(exercises));
    setPending(null);
    setChecked(null);
  };

  const check = () => {
    if (!step || !pending) return;
    const correct = grade(step, pending);
    buzz(correct ? 'right' : 'wrong');
    setChecked({ correct });
    setRun(answer(run, step, pending, correct));
  };

  const next = () => {
    const moved = advance(run);
    setRun(moved);
    setPending(null);
    setChecked(null);
    if (isFinished(moved) && !outOfHearts(moved)) submit(moved);
  };

  // ── The end: sending, sent, or couldn't send ──────────────────────────────────────────────────────────────────
  if (result) return <CompletionSummary result={result} onDone={onExit} onNext={result.nextLessonId && onNext ? () => onNext(result.nextLessonId!) : undefined} />;

  if (isFinished(run) && !outOfHearts(run)) {
    return (
      <SafeAreaView style={styles.centre}>
        {complete.isError ? (
          <>
            <Feather name="cloud-off" size={40} color={colours.faint} />
            <Heading style={{ marginTop: space.lg, textAlign: 'center' }}>Your lesson is finished, but we couldn't save it yet</Heading>
            <Body muted style={{ textAlign: 'center', marginBottom: space.xl }}>{errorMessage(complete.error)} Your answers are kept: nothing will be counted twice.</Body>
            <Button label="Try saving again" onPress={() => submit(run)} style={{ alignSelf: 'stretch' }} />
            <Button label="Leave without saving" kind="ghost" onPress={onExit} style={{ alignSelf: 'stretch', marginTop: space.sm }} />
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color={colours.emerald} />
            <Heading style={{ marginTop: space.lg }}>Saving your progress…</Heading>
          </>
        )}
      </SafeAreaView>
    );
  }

  if (outOfHearts(run) && !checked) {
    return (
      <SafeAreaView style={styles.centre}>
        <Feather name="heart" size={48} color={colours.wrong} />
        <Title style={{ marginTop: space.lg, textAlign: 'center' }}>Time for a breather</Title>
        <Body muted style={{ textAlign: 'center', marginBottom: space.xl, maxWidth: 340 }}>
          You've used all your hearts on this try. Every mistake helps the letters stick: start the lesson again and you'll find it easier.
        </Body>
        <Button label="Try again" onPress={restart} style={{ alignSelf: 'stretch' }} />
        <Button label="Back to the path" kind="ghost" onPress={onExit} style={{ alignSelf: 'stretch', marginTop: space.sm }} />
      </SafeAreaView>
    );
  }

  if (!step) return null;
  const teaching = step.type === 'TEACH';
  const right = rightAnswerText(step);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Leave the lesson" onPress={() => setLeaving(true)} hitSlop={12}>
          <Feather name="x" size={26} color={colours.faint} />
        </Pressable>
        <View style={{ flex: 1, marginHorizontal: space.md }}>
          <Bar value={progressOf(run)} colour={colours.right} height={14} />
        </View>
        <View style={styles.hearts} accessibilityLabel={`${run.hearts} of ${HEARTS} hearts left`}>
          <Feather name="heart" size={20} color={colours.wrong} />
          <Text style={styles.heartCount}>{run.hearts}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.column}>
          {run.position >= exercises.length && !teaching ? <Small style={styles.again}>A SECOND LOOK</Small> : null}
          {/* Keyed by position, so an exercise that comes back starts fresh. */}
          <ExerciseView key={run.position} exercise={step} onChange={setPending} locked={!!checked} checked={checked} />
          {note && run.position === 0 ? <Small style={{ marginTop: space.lg }}>{note}</Small> : null}
        </View>
      </ScrollView>

      {checked ? (
        <View style={[styles.sheet, { backgroundColor: checked.correct ? colours.rightSoft : colours.wrongSoft }]} accessibilityLiveRegion="assertive">
          <View style={styles.column}>
            <View style={[styles.sheetHead]}>
              <Feather name={checked.correct ? 'check-circle' : 'refresh-ccw'} size={26} color={checked.correct ? colours.right : colours.wrong} />
              <Text style={[styles.sheetTitle, { color: checked.correct ? colours.right : colours.wrong }]}>
                {checked.correct
                  ? pick(['Well done!', 'Excellent!', 'That’s right!', 'Māshāʾ Allāh, correct!'], run.attempts.length)
                  : selfJudged(step)
                    ? 'Keep practising'
                    : 'Not quite'}
              </Text>
            </View>
            {!checked.correct && right ? (
              <Text style={styles.sheetLine}>
                The answer: <Text style={styles.sheetAnswer}>{right}</Text>
              </Text>
            ) : null}
            {step.explanation ? <Text style={styles.sheetLine}>{step.explanation}</Text> : null}
            {!checked.correct ? (
              <Text style={styles.sheetSmall}>
                {selfJudged(step) ? 'No heart lost for being honest. It will come back before the end.' : 'This one will come back before the end, so you can try it again.'}
              </Text>
            ) : null}
            <Button label="Continue" kind={checked.correct ? 'primary' : 'secondary'} onPress={next} style={{ marginTop: space.md }} />
          </View>
        </View>
      ) : (
        <View style={styles.footer}>
          <View style={styles.column}>
            {teaching ? <Button label="Got it" onPress={next} /> : <Button label="Check" onPress={check} disabled={!pending} />}
          </View>
        </View>
      )}

      {leaving ? (
        <View style={styles.overlay}>
          <View style={styles.dialog}>
            <Heading>Leave this lesson?</Heading>
            <Body muted style={{ marginBottom: space.lg }}>You'll lose your progress in this lesson. What you've already finished stays saved.</Body>
            <Button label="Keep learning" onPress={() => setLeaving(false)} />
            <Button label="Leave" kind="danger" onPress={onExit} style={{ marginTop: space.sm }} />
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const pick = (lines: string[], seed: number) => lines[seed % lines.length];

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colours.cream },
  centre: { flex: 1, backgroundColor: colours.cream, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  column: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm, width: '100%', maxWidth: 600, alignSelf: 'center' },
  hearts: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  heartCount: { fontWeight: '800', fontSize: 17, color: colours.wrong },
  body: { padding: space.lg, paddingBottom: space.xxl },
  again: { fontWeight: '800', letterSpacing: 1.2, color: colours.wrong, marginBottom: space.sm },
  footer: { padding: space.lg, borderTopWidth: 1, borderTopColor: colours.line },
  sheet: { padding: space.lg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm },
  sheetTitle: { fontSize: 21, fontWeight: '800' },
  sheetLine: { fontSize: 15, lineHeight: 22, color: colours.ink, marginBottom: 4 },
  sheetAnswer: { fontWeight: '800', fontSize: 18 },
  sheetSmall: { fontSize: 13, color: colours.muted, marginTop: 4 },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(7,48,42,0.45)', alignItems: 'center', justifyContent: 'center', padding: space.xl },
  dialog: { backgroundColor: colours.white, borderRadius: radius.xl, padding: space.xl, width: '100%', maxWidth: 420 },
});
