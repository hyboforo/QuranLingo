import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { RecordingPresets, requestRecordingPermissionsAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { configureAudio } from '@/lib/audio';
import { colours, radius, space } from '@/lib/theme';
import type { Answer, Exercise } from '@/lib/types';
import { AudioPlayButton } from './AudioPlayButton';
import { Arabic, Choice, Feather, Small, tap } from './ui';

const MAX_SECONDS = 6;

/**
 * Listen, say it, compare. The learner can record themselves and play both back, then judges it themselves: no app
 * can fairly grade recitation, and pretending to would teach the wrong thing. The recording stays on the phone.
 */
export function ListenRepeat({ exercise, onChange, locked }: { exercise: Exercise; onChange: (a: Answer | null) => void; locked: boolean }) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 200);
  const [mine, setMine] = useState<string | null>(null);
  const [micRefused, setMicRefused] = useState(false);
  const [verdict, setVerdict] = useState<boolean | null>(null);
  const yours = useAudioPlayer(mine ? { uri: mine } : null);
  const yoursStatus = useAudioPlayerStatus(yours);

  const stop = async () => {
    await recorder.stop();
    await configureAudio(false);
    setMine(recorder.uri);
  };

  // A recording stops by itself after a few seconds, so a forgotten one doesn't run on.
  useEffect(() => {
    if (state.isRecording && state.durationMillis >= MAX_SECONDS * 1000) void stop();
  }, [state.isRecording, state.durationMillis]);

  // Leaving mid-recording releases the microphone.
  useEffect(
    () => () => {
      void configureAudio(false);
    },
    [],
  );

  const record = async () => {
    tap();
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) return setMicRefused(true);
    await configureAudio(true);
    await recorder.prepareToRecordAsync();
    recorder.record();
  };

  const judge = (knewIt: boolean) => {
    setVerdict(knewIt);
    onChange({ knewIt });
  };

  return (
    <View>
      <Text style={styles.instruction}>{exercise.prompt.instruction}</Text>
      {exercise.prompt.arabic ? (
        <Arabic size={88} colour={colours.emerald}>
          {exercise.prompt.arabic}
        </Arabic>
      ) : null}
      {exercise.audio ? <AudioPlayButton clip={exercise.audio} autoPlay label="Hear it" /> : null}

      <View style={styles.recordCard}>
        {micRefused ? (
          <Small style={{ textAlign: 'center' }}>
            Microphone access is off{Platform.OS === 'web' ? ' in this browser' : ''}. You can still say it aloud and compare it with the recording.
          </Small>
        ) : state.isRecording ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Stop recording" onPress={() => void stop()} style={[styles.recordButton, styles.recording]}>
            <Feather name="square" size={22} color={colours.white} />
            <Text style={styles.recordText}>Stop · {Math.max(0, MAX_SECONDS - Math.floor(state.durationMillis / 1000))}s</Text>
          </Pressable>
        ) : (
          <View style={styles.row}>
            <Pressable accessibilityRole="button" accessibilityLabel={mine ? 'Record again' : 'Record yourself'} disabled={locked} onPress={() => void record()} style={styles.recordButton}>
              <Feather name="mic" size={22} color={colours.white} />
              <Text style={styles.recordText}>{mine ? 'Record again' : 'Record yourself'}</Text>
            </Pressable>
            {mine ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Play your recording"
                disabled={!yoursStatus.isLoaded}
                onPress={() => (tap(), void yours.seekTo(0).then(() => yours.play()))}
                style={styles.playMine}
              >
                <Feather name="play" size={18} color={colours.emerald} />
                <Text style={styles.playMineText}>Your try</Text>
              </Pressable>
            ) : null}
          </View>
        )}
        <Small style={{ textAlign: 'center', marginTop: space.sm }}>Your recording stays on this device.</Small>
      </View>

      <Text style={styles.question}>How did it sound?</Text>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Choice label="I said it right" selected={verdict === true} onPress={() => !locked && judge(true)} />
        </View>
        <View style={{ flex: 1 }}>
          <Choice label="I need more practice" selected={verdict === false} onPress={() => !locked && judge(false)} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  instruction: { fontSize: 22, fontWeight: '800', color: colours.ink, marginBottom: space.sm },
  recordCard: { backgroundColor: colours.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colours.line, padding: space.lg, marginTop: space.lg },
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'center', justifyContent: 'center' },
  recordButton: { flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: colours.gold, paddingHorizontal: space.lg, paddingVertical: 12, borderRadius: radius.round, borderBottomWidth: 3, borderBottomColor: colours.goldDark, alignSelf: 'center' },
  recording: { backgroundColor: colours.wrong, borderBottomColor: '#8E3F2B' },
  recordText: { color: colours.white, fontWeight: '800', fontSize: 15 },
  playMine: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, paddingVertical: 10, borderRadius: radius.round, borderWidth: 2, borderColor: colours.line },
  playMineText: { fontWeight: '800', color: colours.emerald },
  question: { fontSize: 16, fontWeight: '800', color: colours.ink, marginTop: space.lg, marginBottom: space.sm },
});
