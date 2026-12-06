import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { colours, fonts, radius, space } from '@/lib/theme';
import { errorMessage } from '@/lib/api';

export { colours };

export const tap = () => {
  if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => {});
};

export function Screen({ children, scroll = true, style, edges }: { children: ReactNode; scroll?: boolean; style?: StyleProp<ViewStyle>; edges?: ('top' | 'bottom')[] }) {
  return (
    <SafeAreaView style={styles.screen} edges={edges ?? ['top']}>
      {scroll ? (
        <ScrollView contentContainerStyle={[styles.content, style]} keyboardShouldPersistTaps="handled">
          <View style={styles.column}>{children}</View>
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.fill, style]}>
          <View style={[styles.column, styles.fill]}>{children}</View>
        </View>
      )}
    </SafeAreaView>
  );
}

export const Title = ({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) => <Text style={[styles.title, style]}>{children}</Text>;
export const Heading = ({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) => <Text style={[styles.heading, style]}>{children}</Text>;
export const Body = ({ children, style, muted }: { children: ReactNode; style?: StyleProp<TextStyle>; muted?: boolean }) => (
  <Text style={[styles.body, muted && { color: colours.muted }, style]}>{children}</Text>
);
export const Small = ({ children, style, numberOfLines }: { children: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number }) => (
  <Text style={[styles.small, style]} numberOfLines={numberOfLines}>
    {children}
  </Text>
);

/** Arabic, always in Amiri and right-to-left. */
export function Arabic({ children, size = 32, colour = colours.ink, style }: { children: ReactNode; size?: number; colour?: string; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ fontFamily: fonts.arabic, fontSize: size, lineHeight: size * 1.7, color: colour, writingDirection: 'rtl', textAlign: 'center' }, style]}>{children}</Text>;
}

export function Card({ children, style, onPress, label }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string }) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.card, style, pressed && { opacity: 0.85 }]}>
      {children}
    </Pressable>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'ghost' | 'gold' | 'danger';
export function Button({ label, onPress, kind = 'primary', disabled, busy, icon, style }: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  busy?: boolean;
  icon?: keyof typeof Feather.glyphMap;
  style?: StyleProp<ViewStyle>;
}) {
  const palette = {
    primary: { bg: colours.emerald, fg: colours.white, edge: colours.emeraldDeep },
    gold: { bg: colours.gold, fg: colours.white, edge: colours.goldDark },
    secondary: { bg: colours.white, fg: colours.emerald, edge: colours.lineStrong },
    ghost: { bg: 'transparent', fg: colours.emerald, edge: 'transparent' },
    danger: { bg: colours.white, fg: colours.wrong, edge: colours.wrongSoft },
  }[kind];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: off && kind !== 'ghost' ? colours.locked : palette.bg, borderBottomColor: off ? colours.locked : palette.edge },
        kind === 'secondary' && { borderWidth: 2, borderColor: colours.line },
        kind === 'ghost' && { borderBottomWidth: 0 },
        pressed && { transform: [{ translateY: 2 }], borderBottomWidth: kind === 'ghost' ? 0 : 2 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={kind === 'primary' || kind === 'gold' ? colours.white : colours.emerald} />
      ) : (
        <View style={styles.row}>
          {icon && <Feather name={icon} size={18} color={off && kind !== 'ghost' ? colours.white : palette.fg} style={{ marginRight: 8 }} />}
          <Text style={[styles.buttonText, { color: off && kind !== 'ghost' ? colours.white : palette.fg }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function Field({ label, error, ...input }: TextInputProps & { label: string; error?: string | null }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: space.md }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colours.faint}
        {...input}
        onFocus={(e) => {
          setFocused(true);
          input.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          input.onBlur?.(e);
        }}
        accessibilityLabel={label}
        style={[styles.input, focused && { borderColor: colours.emerald }, error ? { borderColor: colours.wrong } : null]}
      />
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export function Banner({ text, kind = 'error' }: { text: string; kind?: 'error' | 'info' }) {
  return (
    <View style={[styles.banner, kind === 'info' && { backgroundColor: colours.emeraldSoft }]} accessibilityLiveRegion="polite">
      <Feather name={kind === 'error' ? 'alert-circle' : 'info'} size={18} color={kind === 'error' ? colours.wrong : colours.emerald} />
      <Text style={[styles.bannerText, kind === 'info' && { color: colours.emeraldDark }]}>{text}</Text>
    </View>
  );
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <View style={styles.centre} accessibilityLabel={label}>
      <ActivityIndicator size="large" color={colours.emerald} />
    </View>
  );
}

/** A friendly failure with a way to try again: what every screen shows when a request fails. */
export function Failed({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <View style={styles.centre}>
      <Feather name="wifi-off" size={36} color={colours.faint} />
      <Body muted style={{ textAlign: 'center', marginVertical: space.lg, maxWidth: 300 }}>
        {errorMessage(error)}
      </Body>
      <Button label="Try again" kind="secondary" onPress={retry} />
    </View>
  );
}

export function Bar({ value, colour = colours.emerald, height = 12, track = colours.creamDeep }: { value: number; colour?: string; height?: number; track?: string }) {
  const width = `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` as const;
  return (
    <View style={{ height, borderRadius: height, backgroundColor: track, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}>
      <View style={{ width, height: '100%', borderRadius: height, backgroundColor: colour }} />
    </View>
  );
}

export function Pill({ icon, text, colour, bg }: { icon: keyof typeof Feather.glyphMap; text: string; colour: string; bg: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      <Feather name={icon} size={16} color={colour} />
      <Text style={[styles.pillText, { color: colour }]}>{text}</Text>
    </View>
  );
}

export function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={() => {
        tap();
        onPress();
      }}
      style={[styles.choice, selected && { borderColor: colours.emerald, backgroundColor: colours.emeraldSoft }]}
    >
      <Text style={[styles.choiceText, selected && { color: colours.emerald }]}>{label}</Text>
    </Pressable>
  );
}

export { Feather };

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colours.cream },
  content: { padding: space.lg, paddingBottom: space.xxl },
  column: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  fill: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center' },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  title: { writingDirection: 'ltr', fontSize: 28, fontWeight: '800', color: colours.ink, marginBottom: space.sm },
  heading: { writingDirection: 'ltr', fontSize: 19, fontWeight: '700', color: colours.ink, marginBottom: space.sm },
  body: { writingDirection: 'ltr', fontSize: 16, lineHeight: 23, color: colours.ink },
  small: { writingDirection: 'ltr', fontSize: 13, lineHeight: 18, color: colours.muted },
  card: { backgroundColor: colours.white, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: colours.line, marginBottom: space.md },
  button: { minHeight: 52, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, borderBottomWidth: 4 },
  buttonText: { fontSize: 16, fontWeight: '800', letterSpacing: 0.3 },
  label: { fontSize: 14, fontWeight: '700', color: colours.muted, marginBottom: 6 },
  input: { backgroundColor: colours.white, borderWidth: 2, borderColor: colours.line, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: 13, fontSize: 16, color: colours.ink },
  fieldError: { color: colours.wrong, fontSize: 13, marginTop: 4 },
  banner: { flexDirection: 'row', gap: space.sm, alignItems: 'center', backgroundColor: colours.wrongSoft, padding: space.md, borderRadius: radius.md, marginBottom: space.md },
  bannerText: { flex: 1, color: colours.wrong, fontSize: 14, lineHeight: 20 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, paddingVertical: 7, borderRadius: radius.round },
  pillText: { fontWeight: '800', fontSize: 15 },
  choice: { borderWidth: 2, borderColor: colours.line, borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: space.lg, backgroundColor: colours.white },
  choiceText: { fontWeight: '700', color: colours.ink, fontSize: 15 },
});
