import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Banner, Button, Card, Choice, Failed, Field, Loading, Screen, Small, Title } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useProfile, useUpdateProfile } from '@/lib/queries';
import { deviceTimeZone, useSession } from '@/lib/session';
import { colours, space } from '@/lib/theme';
import type { Profile } from '@/lib/types';

const GOALS = [
  { xp: 10, label: 'Casual', note: '10 XP · about 5 minutes' },
  { xp: 20, label: 'Regular', note: '20 XP · about 10 minutes' },
  { xp: 30, label: 'Serious', note: '30 XP · about 15 minutes' },
  { xp: 50, label: 'Intense', note: '50 XP · about 20+ minutes' },
];
const TIMES = ['06:00', '08:00', '12:30', '17:00', '19:00', '21:00'];

export default function ProfileScreen() {
  const profile = useProfile();
  const update = useUpdateProfile();
  const { signOut } = useSession();

  if (profile.isPending) return <Loading />;
  if (profile.isError) return <Failed error={profile.error} retry={profile.refetch} />;
  const p = profile.data;
  const save = (change: Partial<Profile>) => update.mutate(change);

  return (
    <Screen>
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{p.displayName.trim().charAt(0).toUpperCase() || '?'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Title style={{ marginBottom: 0 }}>{p.displayName}</Title>
          <Small>{p.email}</Small>
        </View>
      </View>
      {update.isError ? <Banner text={errorMessage(update.error)} /> : null}

      <NameCard profile={p} />

      <Card>
        <Text style={styles.cardTitle}>Daily goal</Text>
        <Small style={{ marginBottom: space.md }}>How much would you like to learn each day? You can change this any time.</Small>
        <View style={{ gap: space.sm }}>
          {GOALS.map((g) => (
            <Choice key={g.xp} label={`${g.label}  ·  ${g.note}`} selected={p.dailyGoalXp === g.xp} onPress={() => save({ dailyGoalXp: g.xp })} />
          ))}
        </View>
      </Card>

      <Card>
        <View style={styles.between}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Daily reminder</Text>
            <Small>A gentle nudge if you haven't learned yet that day.</Small>
          </View>
          <Switch
            accessibilityLabel="Daily reminder"
            value={p.remindersEnabled}
            onValueChange={(on) => save({ remindersEnabled: on, reminderFrequency: on && p.reminderFrequency === 'OFF' ? 'DAILY' : p.reminderFrequency })}
            trackColor={{ true: colours.emerald, false: colours.locked }}
            thumbColor={colours.white}
          />
        </View>
        {p.remindersEnabled ? (
          <>
            <Small style={{ marginTop: space.md, marginBottom: space.sm, fontWeight: '700' }}>Remind me at</Small>
            <View style={styles.wrap}>
              {TIMES.map((t) => (
                <Choice key={t} label={t} selected={p.reminderTime === t} onPress={() => save({ reminderTime: t })} />
              ))}
            </View>
            <Small style={{ marginTop: space.md, marginBottom: space.sm, fontWeight: '700' }}>How often</Small>
            <View style={styles.wrap}>
              <Choice label="Every day" selected={p.reminderFrequency === 'DAILY'} onPress={() => save({ reminderFrequency: 'DAILY' })} />
              <Choice label="A few times a week" selected={p.reminderFrequency === 'FEW_PER_WEEK'} onPress={() => save({ reminderFrequency: 'FEW_PER_WEEK' })} />
            </View>
            <Small style={{ marginTop: space.md }}>Reminders are sent as push notifications once those are switched on in a coming update; your choice is saved now.</Small>
          </>
        ) : null}
      </Card>

      <Card>
        <View style={styles.between}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>Show transliteration</Text>
            <Small>Latin letters under Arabic, to help while you learn to read.</Small>
          </View>
          <Switch accessibilityLabel="Show transliteration" value={p.showTransliteration} onValueChange={(on) => save({ showTransliteration: on })} trackColor={{ true: colours.emerald, false: colours.locked }} thumbColor={colours.white} />
        </View>
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Time zone</Text>
        <Small style={{ marginBottom: space.sm }}>Your day, streak and goal follow {p.timeZone}.</Small>
        {p.timeZone !== deviceTimeZone() ? <Button label={`Use this phone's (${deviceTimeZone()})`} kind="secondary" onPress={() => save({ timeZone: deviceTimeZone() })} /> : null}
      </Card>

      {p.role === 'ADMIN' || p.role === 'REVIEWER' ? (
        <Button label="Review audio" kind="secondary" icon="headphones" onPress={() => router.push('/review-audio')} style={{ marginTop: space.md }} />
      ) : null}
      <Button label="Sign out" kind="secondary" icon="log-out" onPress={() => void signOut()} style={{ marginTop: space.md }} />
      <DeleteAccount />
      <Small style={{ textAlign: 'center', marginTop: space.xl }}>QuranLingo 0.1 · Phase 1 · API {api.baseUrl}</Small>
    </Screen>
  );
}

function NameCard({ profile }: { profile: Profile }) {
  const update = useUpdateProfile();
  const [name, setName] = useState(profile.displayName);
  useEffect(() => setName(profile.displayName), [profile.displayName]);
  const changed = name.trim() && name.trim() !== profile.displayName;
  return (
    <Card>
      <Field label="Your name" value={name} onChangeText={setName} maxLength={60} />
      {changed ? <Button label="Save name" onPress={() => update.mutate({ displayName: name.trim() })} busy={update.isPending} /> : null}
    </Card>
  );
}

function DeleteAccount() {
  const { forget } = useSession();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return <Button label="Delete my account" kind="ghost" onPress={() => setOpen(true)} style={{ marginTop: space.sm }} />;
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.delete('/api/me', { password });
      await forget();
      router.replace('/');
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };
  return (
    <Card style={{ marginTop: space.md, borderColor: colours.wrongSoft }}>
      <Text style={[styles.cardTitle, { color: colours.wrong }]}>Delete your account?</Text>
      <Small style={{ marginBottom: space.md }}>This permanently deletes your account, progress, streak and achievements. It can't be undone.</Small>
      {error ? <Banner text={error} /> : null}
      <Field label="Enter your password to confirm" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
      <Button label="Delete permanently" kind="danger" onPress={confirm} busy={busy} disabled={!password} />
      <Button label="Keep my account" kind="ghost" onPress={() => setOpen(false)} style={{ marginTop: space.sm }} />
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.lg, marginBottom: space.lg },
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: colours.emerald, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colours.gold, fontSize: 28, fontWeight: '800' },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colours.ink, marginBottom: 2 },
  between: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
