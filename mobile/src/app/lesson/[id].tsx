import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { LessonPlayer } from '@/components/LessonPlayer';
import { Failed, Loading } from '@/components/ui';
import { useLesson } from '@/lib/queries';
import { colours } from '@/lib/theme';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const lesson = useLesson(id);
  if (lesson.isPending) return <Loading label="Opening the lesson…" />;
  if (lesson.isError) {
    return (
      <View style={{ flex: 1, backgroundColor: colours.cream }}>
        <Failed error={lesson.error} retry={lesson.refetch} />
      </View>
    );
  }
  const l = lesson.data;
  return (
    <LessonPlayer
      key={l.id}
      exercises={l.exercises}
      submitPath={`/api/lessons/${l.id}/complete`}
      onExit={leave}
      onNext={(next) => router.replace({ pathname: '/lesson/[id]', params: { id: next } })}
      note={l.reviewStatus === 'APPROVED' ? null : 'These explanations are awaiting review by a qualified Quran teacher.'}
    />
  );
}
