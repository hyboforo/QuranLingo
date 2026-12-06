import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colours, radius, space } from '@/lib/theme';
import { isPair } from '@/lib/lessonQueue';
import type { Answer, Exercise, Option } from '@/lib/types';
import { Arabic, Body, Feather, Small, tap } from './ui';
import { AudioPlayButton } from './AudioPlayButton';
import { ListenRepeat } from './ListenRepeat';

/**
 * One component per exercise type. Each reports the learner's answer as it changes ([onChange]), or null while it isn't
 * ready to check; the lesson player grades it when "Check" is pressed. [locked] is true once checked.
 */
type Props = { exercise: Exercise; onChange: (answer: Answer | null) => void; locked: boolean; checked?: { correct: boolean } | null };

export function ExerciseView(props: Props) {
  switch (props.exercise.type) {
    case 'TEACH':
      return <Teach exercise={props.exercise} />;
    case 'LISTEN_REPEAT':
      return <ListenRepeat {...props} />;
    case 'MULTIPLE_CHOICE':
    case 'LISTEN_SELECT':
    case 'FILL_MISSING':
      return <MultipleChoice {...props} />;
    case 'MATCH_PAIRS':
      return <MatchPairs {...props} />;
    case 'ARRANGE':
    case 'VERSE_SEQUENCE':
      return <Arrange {...props} />;
    default:
      return <Body muted>This kind of exercise arrives in a later update.</Body>;
  }
}

/** Shows a new letter: big, with its name, sound and the four shapes it takes in a word. */
export function Teach({ exercise }: { exercise: Exercise }) {
  const p = exercise.prompt;
  return (
    <View>
      <Small style={styles.eyebrow}>NEW LETTER</Small>
      <Text style={styles.teachTitle}>{p.title}</Text>
      <View style={styles.bigLetter}>
        <Arabic size={110} colour={colours.emerald}>
          {p.arabic}
        </Arabic>
        {exercise.audio ? (
          <View style={{ marginBottom: space.md }}>
            <AudioPlayButton clip={exercise.audio} autoPlay size="small" label={`Hear ${p.title?.replace(/^Meet /, '') ?? 'the letter'}`} />
          </View>
        ) : null}
      </View>
      {p.subtitle ? <Body style={styles.subtitle}>{p.subtitle}</Body> : null}
      {p.body ? <Body muted style={{ textAlign: 'center', marginBottom: space.lg }}>{p.body}</Body> : null}
      {p.forms ? (
        <View>
          <Small style={[styles.eyebrow, { textAlign: 'center' }]}>ITS SHAPES IN A WORD</Small>
          {/* Laid out right to left, as Arabic is read: on its own, then at the start, middle and end of a word. */}
          <View style={styles.forms}>
            {(['isolated', 'initial', 'medial', 'final'] as const).map((form) => (
              <View key={form} style={styles.form}>
                <Arabic size={34}>{p.forms![form]}</Arabic>
                <Small>{{ isolated: 'Alone', initial: 'Start', medial: 'Middle', final: 'End' }[form]}</Small>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      {p.note ? (
        <View style={styles.note}>
          <Feather name="info" size={16} color={colours.goldDark} />
          <Text style={styles.noteText}>{p.note}</Text>
        </View>
      ) : null}
    </View>
  );
}

function Instruction({ exercise }: { exercise: Exercise }) {
  return <Text style={styles.instruction}>{exercise.prompt.instruction}</Text>;
}

export function MultipleChoice({ exercise, onChange, locked, checked }: Props) {
  const [chosen, setChosen] = useState<string | null>(null);
  const arabicOptions = exercise.options.every((o) => o.arabic && !o.label);
  return (
    <View>
      <Instruction exercise={exercise} />
      {exercise.audio && exercise.type === 'LISTEN_SELECT' ? (
        <View style={[styles.promptCard, { paddingVertical: space.xl }]}>
          <AudioPlayButton clip={exercise.audio} autoPlay label="Play the sound again" />
        </View>
      ) : null}
      {exercise.prompt.arabic ? (
        <View style={styles.promptCard}>
          <Arabic size={exercise.prompt.arabic.length > 3 ? 48 : 84}>{exercise.prompt.arabic}</Arabic>
        </View>
      ) : null}
      <View style={arabicOptions ? styles.grid : undefined}>
        {exercise.options.map((option) => {
          const selected = chosen === option.id;
          const showRight = checked && option.correct;
          const showWrong = checked && selected && !checked.correct;
          return (
            <Pressable
              key={option.id}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: locked }}
              accessibilityLabel={option.label ?? option.arabic ?? ''}
              disabled={locked}
              onPress={() => {
                tap();
                setChosen(option.id);
                onChange({ optionId: option.id });
              }}
              style={[
                styles.option,
                arabicOptions && styles.optionTile,
                selected && styles.optionSelected,
                showRight && styles.optionRight,
                showWrong && styles.optionWrong,
              ]}
            >
              {option.arabic ? <Arabic size={arabicOptions ? 44 : 30}>{option.arabic}</Arabic> : null}
              {option.label ? <Text style={[styles.optionText, selected && { color: colours.emerald }]}>{option.label}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Tap a tile in each column to pair them. A right pair locks in green; a wrong one flashes and counts as a slip.
 * The answer is ready once every tile is paired; it is right only with no slips.
 */
export function MatchPairs({ exercise, onChange, locked }: Props) {
  const left = useMemo(() => exercise.options.filter((o) => o.arabic), [exercise]);
  const right = useMemo(() => exercise.options.filter((o) => !o.arabic), [exercise]);
  const [picked, setPicked] = useState<Option | null>(null);
  const [pairs, setPairs] = useState<[string, string][]>([]);
  const [mistakes, setMistakes] = useState(0);
  const [flash, setFlash] = useState<string[]>([]);
  const matched = new Set(pairs.flat());

  const press = (option: Option) => {
    if (locked || matched.has(option.id)) return;
    tap();
    if (!picked || picked.id === option.id) return setPicked(picked?.id === option.id ? null : option);
    const sameSide = !!picked.arabic === !!option.arabic;
    if (sameSide) return setPicked(option);
    if (isPair(picked, option)) {
      const next = [...pairs, [picked.id, option.id] as [string, string]];
      setPairs(next);
      setPicked(null);
      if (next.length === left.length) onChange({ pairs: next, mistakes });
    } else {
      setMistakes(mistakes + 1);
      setFlash([picked.id, option.id]);
      setPicked(null);
      setTimeout(() => setFlash([]), 600);
    }
  };

  const tile = (option: Option) => {
    const done = matched.has(option.id);
    const on = picked?.id === option.id;
    const bad = flash.includes(option.id);
    return (
      <Pressable
        key={option.id}
        accessibilityRole="button"
        accessibilityLabel={option.label ?? option.arabic ?? ''}
        accessibilityState={{ selected: on, disabled: done }}
        onPress={() => press(option)}
        style={[styles.matchTile, on && styles.optionSelected, done && styles.matchDone, bad && styles.optionWrong]}
      >
        {option.arabic ? <Arabic size={34} colour={done ? colours.faint : colours.ink}>{option.arabic}</Arabic> : <Text style={[styles.optionText, done && { color: colours.faint }]}>{option.label}</Text>}
      </Pressable>
    );
  };

  return (
    <View>
      <Instruction exercise={exercise} />
      <View style={styles.matchColumns}>
        <View style={styles.matchColumn}>{left.map(tile)}</View>
        <View style={styles.matchColumn}>{right.map(tile)}</View>
      </View>
      {mistakes > 0 ? <Small style={{ textAlign: 'center' }}>{mistakes === 1 ? 'One slip so far' : `${mistakes} slips so far`}: keep going.</Small> : null}
    </View>
  );
}

/** Tap tiles to build the answer; tap a placed tile to take it back. Arabic order is shown right to left. */
export function Arrange({ exercise, onChange, locked }: Props) {
  const [order, setOrder] = useState<string[]>([]);
  const rtl = exercise.prompt.direction !== 'ltr';
  const byId = new Map(exercise.options.map((o) => [o.id, o]));
  const update = (next: string[]) => {
    setOrder(next);
    onChange(next.length === exercise.options.length ? { order: next } : null);
  };
  return (
    <View>
      <Instruction exercise={exercise} />
      <View style={[styles.answerLine, { flexDirection: rtl ? 'row-reverse' : 'row' }]} accessibilityLabel="Your answer">
        {order.length === 0 ? <Small style={{ alignSelf: 'center' }}>Tap the tiles below</Small> : null}
        {order.map((id) => (
          <Pressable key={id} disabled={locked} accessibilityRole="button" accessibilityLabel={`Remove ${byId.get(id)?.arabic ?? byId.get(id)?.label}`} onPress={() => (tap(), update(order.filter((x) => x !== id)))} style={styles.arrangeTile}>
            <Arabic size={34}>{byId.get(id)?.arabic ?? byId.get(id)?.label}</Arabic>
          </Pressable>
        ))}
      </View>
      <View style={[styles.bank, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
        {exercise.options.map((option) => {
          const used = order.includes(option.id);
          return (
            <Pressable
              key={option.id}
              disabled={used || locked}
              accessibilityRole="button"
              accessibilityLabel={option.arabic ?? option.label ?? ''}
              onPress={() => (tap(), update([...order, option.id]))}
              style={[styles.arrangeTile, used && styles.arrangeUsed]}
            >
              <Arabic size={34} colour={used ? 'transparent' : colours.ink}>{option.arabic ?? option.label}</Arabic>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  eyebrow: { fontWeight: '800', letterSpacing: 1.2, color: colours.gold, marginBottom: 4 },
  teachTitle: { fontSize: 26, fontWeight: '800', color: colours.ink },
  bigLetter: { alignItems: 'center', backgroundColor: colours.white, borderRadius: radius.xl, borderWidth: 1, borderColor: colours.line, marginVertical: space.lg, paddingVertical: space.sm },
  subtitle: { textAlign: 'center', fontWeight: '700', marginBottom: space.sm },
  forms: { flexDirection: 'row-reverse', justifyContent: 'space-between', gap: space.sm, marginTop: space.sm },
  form: { flex: 1, alignItems: 'center', backgroundColor: colours.white, borderRadius: radius.md, borderWidth: 1, borderColor: colours.line, paddingBottom: space.sm },
  note: { flexDirection: 'row', gap: space.sm, backgroundColor: colours.goldSoft, borderRadius: radius.md, padding: space.md, marginTop: space.lg, alignItems: 'flex-start' },
  noteText: { flex: 1, color: colours.ink, fontSize: 14, lineHeight: 20 },
  instruction: { fontSize: 22, fontWeight: '800', color: colours.ink, marginBottom: space.lg },
  promptCard: { alignItems: 'center', backgroundColor: colours.white, borderRadius: radius.xl, borderWidth: 1, borderColor: colours.line, marginBottom: space.lg },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, justifyContent: 'space-between' },
  option: { borderWidth: 2, borderBottomWidth: 4, borderColor: colours.line, borderRadius: radius.md, backgroundColor: colours.white, paddingVertical: 14, paddingHorizontal: space.lg, marginBottom: space.md, alignItems: 'center' },
  optionTile: { width: '47%', marginBottom: 0, paddingVertical: 4 },
  optionSelected: { borderColor: colours.emerald, backgroundColor: colours.emeraldSoft },
  optionRight: { borderColor: colours.right, backgroundColor: colours.rightSoft },
  optionWrong: { borderColor: colours.wrong, backgroundColor: colours.wrongSoft },
  optionText: { fontSize: 17, fontWeight: '700', color: colours.ink },
  matchColumns: { flexDirection: 'row', gap: space.md, marginBottom: space.md },
  matchColumn: { flex: 1, gap: space.md },
  matchTile: { minHeight: 64, borderWidth: 2, borderBottomWidth: 4, borderColor: colours.line, borderRadius: radius.md, backgroundColor: colours.white, alignItems: 'center', justifyContent: 'center' },
  matchDone: { backgroundColor: colours.creamDeep, borderColor: colours.creamDeep },
  answerLine: { minHeight: 84, borderBottomWidth: 2, borderColor: colours.lineStrong, flexWrap: 'wrap', gap: space.sm, paddingVertical: space.sm, marginBottom: space.xl, justifyContent: 'center' },
  bank: { flexWrap: 'wrap', gap: space.sm, justifyContent: 'center' },
  arrangeTile: { minWidth: 60, paddingHorizontal: space.md, borderWidth: 2, borderBottomWidth: 4, borderColor: colours.line, borderRadius: radius.md, backgroundColor: colours.white, alignItems: 'center' },
  arrangeUsed: { backgroundColor: colours.creamDeep, borderColor: colours.creamDeep },
});

