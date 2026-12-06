import { useState } from 'react';
import { Link } from 'expo-router';
import { Banner, Button, Field, Screen, Small, Title } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { passwordProblem, validEmail } from '@/lib/format';
import { useSession } from '@/lib/session';
import { colours, space } from '@/lib/theme';

export default function SignUp() {
  const { register } = useSession();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  const errors = {
    name: tried && !name.trim() ? 'Tell us what to call you.' : null,
    email: tried && !validEmail(email) ? 'Enter a valid email address.' : null,
    password: tried ? passwordProblem(password) : null,
  };

  const submit = async () => {
    setTried(true);
    if (!name.trim() || !validEmail(email) || passwordProblem(password)) return;
    setBusy(true);
    setError(null);
    try {
      await register(name, email, password);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Title>Create your account</Title>
      <Small style={{ marginBottom: space.xl }}>Your progress, streak and achievements are saved to it, on every device.</Small>
      {error ? <Banner text={error} /> : null}
      <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" textContentType="name" maxLength={60} error={errors.name} />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" error={errors.email} />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder="At least 8 characters" onSubmitEditing={submit} error={errors.password} />
      <Button label="Create account" onPress={submit} busy={busy} style={{ marginTop: space.sm }} />
      <Link href="/sign-in" replace style={{ color: colours.emerald, fontWeight: '700', textAlign: 'center', marginTop: space.xl, padding: space.sm }}>
        I already have an account
      </Link>
    </Screen>
  );
}
