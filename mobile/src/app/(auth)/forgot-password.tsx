import { useState } from 'react';
import { Banner, Button, Field, Screen, Small, Title } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { passwordProblem, validEmail } from '@/lib/format';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

/** Two steps: ask for a code by email, then set a new password with it (which also signs in). */
export default function ForgotPassword() {
  const { resetPassword } = useSession();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);

  const sendCode = async () => {
    setTried(true);
    if (!validEmail(email)) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/auth/forgot-password', { email: email.trim() });
      setStep('code');
      setTried(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setTried(true);
    if (!/^\d{6}$/.test(code.trim()) || passwordProblem(password)) return;
    setBusy(true);
    setError(null);
    try {
      await resetPassword(email, code, password);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  if (step === 'email') {
    return (
      <Screen edges={['bottom']}>
        <Title>Reset your password</Title>
        <Small style={{ marginBottom: space.xl }}>Enter your account's email and we'll send you a 6-digit code.</Small>
        {error ? <Banner text={error} /> : null}
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" onSubmitEditing={sendCode} error={tried && !validEmail(email) ? 'Enter a valid email address.' : null} />
        <Button label="Send code" onPress={sendCode} busy={busy} />
      </Screen>
    );
  }
  return (
    <Screen edges={['bottom']}>
      <Title>Check your email</Title>
      <Small style={{ marginBottom: space.xl }}>
        If {email.trim()} has an account, a code is on its way. It works for 30 minutes. Setting a new password signs you out on every other device.
      </Small>
      {error ? <Banner text={error} /> : null}
      <Field label="6-digit code" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" error={tried && !/^\d{6}$/.test(code) ? 'Enter the 6 digits from the email.' : null} />
      <Field label="New password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder="At least 8 characters" onSubmitEditing={reset} error={tried ? passwordProblem(password) : null} />
      <Button label="Set new password" onPress={reset} busy={busy} />
      <Button label="Send a new code" kind="ghost" onPress={() => (setStep('email'), setCode(''), setError(null))} style={{ marginTop: space.sm }} />
    </Screen>
  );
}
