import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colours, radius, space } from '@/lib/theme';
import type { LessonNode, UnitNode } from '@/lib/types';
import { Bar, Feather, Small, tap } from './ui';

/** The learning path: each unit as a banner, its lessons as a winding line of stepping stones. */
export function PathMap({ units }: { units: UnitNode[] }) {
  return (
    <View>
      {units.map((unit) => (
        <View key={unit.slug} style={{ marginBottom: space.xl }}>
          <View style={[styles.banner, !unit.available && styles.bannerLocked]}>
            <Text style={styles.unitNumber}>UNIT {unit.position}</Text>
            <Text style={styles.unitTitle}>{unit.title}</Text>
            {unit.description ? <Text style={styles.unitDescription}>{unit.description}</Text> : null}
            {unit.available ? (
              <View style={{ marginTop: space.md }}>
                <Bar value={unit.totalLessons ? unit.completedLessons / unit.totalLessons : 0} colour={colours.gold} track="rgba(255,255,255,0.25)" height={8} />
                <Text style={styles.unitCount}>
                  {unit.completedLessons} of {unit.totalLessons} lessons
                </Text>
              </View>
            ) : (
              <View style={styles.coming}>
                <Feather name="clock" size={14} color={colours.muted} />
                <Text style={styles.comingText}>Coming in a later update</Text>
              </View>
            )}
          </View>
          {unit.lessons.map((lesson, i) => (
            <Stone key={lesson.id} lesson={lesson} offset={OFFSETS[i % OFFSETS.length]} />
          ))}
        </View>
      ))}
    </View>
  );
}

const OFFSETS = [0, 46, 70, 46, 0, -46, -70, -46];

function Stone({ lesson, offset }: { lesson: LessonNode; offset: number }) {
  const locked = lesson.state === 'LOCKED';
  const done = lesson.state === 'COMPLETED';
  const checkpoint = lesson.kind === 'CHECKPOINT';
  const fill = locked ? colours.locked : done ? colours.gold : colours.emerald;
  const edge = locked ? '#ADA799' : done ? colours.goldDark : colours.emeraldDeep;
  const icon: keyof typeof Feather.glyphMap = locked ? 'lock' : checkpoint ? 'flag' : done ? 'check' : 'star';
  return (
    <View style={[styles.stoneRow, { transform: [{ translateX: offset }] }]}>
      {lesson.current ? (
        <View style={styles.startBubble}>
          <Text style={styles.startText}>{lesson.timesCompleted ? 'AGAIN' : 'START'}</Text>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${lesson.title}, ${locked ? 'locked' : done ? 'completed' : 'available'}`}
        accessibilityState={{ disabled: locked }}
        disabled={locked}
        onPress={() => {
          tap();
          router.push({ pathname: '/lesson/[id]', params: { id: lesson.id } });
        }}
        style={({ pressed }) => [
          styles.stone,
          { backgroundColor: fill, borderBottomColor: edge },
          lesson.current && styles.stoneCurrent,
          pressed && { transform: [{ translateY: 3 }], borderBottomWidth: 3 },
        ]}
      >
        <Feather name={icon} size={checkpoint ? 30 : 28} color={colours.white} />
      </Pressable>
      <Small style={[styles.stoneLabel, locked && { color: colours.faint }]} numberOfLines={2}>
        {lesson.title}
      </Small>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { backgroundColor: colours.emerald, borderRadius: radius.lg, padding: space.lg, marginBottom: space.lg, borderBottomWidth: 4, borderBottomColor: colours.emeraldDeep },
  bannerLocked: { backgroundColor: colours.creamDeep, borderBottomColor: colours.line },
  unitNumber: { color: colours.gold, fontWeight: '800', letterSpacing: 1.2, fontSize: 12 },
  unitTitle: { color: colours.white, fontWeight: '800', fontSize: 20, marginTop: 2 },
  unitDescription: { color: 'rgba(255,255,255,0.85)', fontSize: 14, marginTop: 4, lineHeight: 20 },
  unitCount: { color: 'rgba(255,255,255,0.85)', fontSize: 12, marginTop: 6, fontWeight: '700' },
  coming: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.sm },
  comingText: { color: colours.muted, fontSize: 13, fontWeight: '700' },
  stoneRow: { alignItems: 'center', marginBottom: space.md },
  stone: { width: 74, height: 70, borderRadius: 37, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 6 },
  stoneCurrent: { borderWidth: 4, borderColor: colours.goldSoft },
  stoneLabel: { marginTop: 6, maxWidth: 150, textAlign: 'center', fontWeight: '700', color: colours.ink },
  startBubble: { backgroundColor: colours.white, borderRadius: radius.sm, borderWidth: 2, borderColor: colours.line, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 6 },
  startText: { color: colours.emerald, fontWeight: '800', fontSize: 12, letterSpacing: 1 },
});
