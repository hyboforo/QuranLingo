import { useState } from 'react';
import { router } from 'expo-router';
import { View } from 'react-native';
import { LessonPlayer } from '@/components/LessonPlayer';
import { Body, Button, Failed, Loading, Title } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { usePracticeSession } from '@/lib/queries';
import { colours, space } from '@/lib/theme';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/practice'));

export default function PracticeSessionScreen() {
  const [nonce] = useState(() => String(Date.now()));
  const session = usePracticeSession(nonce);
  if (session.isPending) return <Loading label="Choosing your practice…" />;
  if (session.isError) {
    if (session.error instanceof ApiError && session.error.code === 'nothing_to_practise') {
      return (
        <View style={{ flex: 1, backgroundColor: colours.cream, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
          <Title style={{ textAlign: 'center' }}>Nothing to practise yet</Title>
          <Body muted style={{ textAlign: 'center', marginBottom: space.xl }}>{session.error.message}</Body>
          <Button label="Back" onPress={leave} />
        </View>
      );
    }
    return (
      <View style={{ flex: 1, backgroundColor: colours.cream }}>
        <Failed error={session.error} retry={session.refetch} />
      </View>
    );
  }
  return <LessonPlayer exercises={session.data.exercises} submitPath="/api/practice/complete" onExit={leave} />;
}
