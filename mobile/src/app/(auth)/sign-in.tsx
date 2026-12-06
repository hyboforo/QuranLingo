import { useState } from 'react';
import { Link } from 'expo-router';
import { Banner, Button, Field, Screen, Small, Title } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { validEmail } from '@/lib/format';
import { useSession } from '@/lib/session';
import { colours, space } from '@/lib/theme';

export default function SignIn() {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  const emailError = tried && !validEmail(email) ? 'Enter your email address.' : null;
  const passwordError = tried && !password ? 'Enter your password.' : null;

  const submit = async () => {
    setTried(true);
    if (!validEmail(email) || !password) return;
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Title>Welcome back</Title>
      <Small style={{ marginBottom: space.xl }}>Sign in to pick up where you left off.</Small>
      {error ? <Banner text={error} /> : null}
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" error={emailError} />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} error={passwordError} />
      <Button label="Sign in" onPress={submit} busy={busy} style={{ marginTop: space.sm }} />
      <Link href="/forgot-password" style={{ color: colours.emerald, fontWeight: '700', textAlign: 'center', marginTop: space.xl, padding: space.sm }}>
        Forgot your password?
      </Link>
    </Screen>
  );
}
