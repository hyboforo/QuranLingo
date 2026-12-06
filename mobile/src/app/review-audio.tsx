import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AudioPlayButton } from '@/components/AudioPlayButton';
import { Arabic, Banner, Button, Card, Choice, Failed, Field, Loading, Screen, Small } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { useReviewClip, useReviewClips } from '@/lib/queries';
import { colours, space } from '@/lib/theme';
import type { ReviewClip, ReviewStatus } from '@/lib/types';

const FILTERS: { status: ReviewStatus; label: string }[] = [
  { status: 'IN_REVIEW', label: 'Waiting' },
  { status: 'CHANGES_REQUESTED', label: 'Asked again' },
  { status: 'APPROVED', label: 'Approved' },
];

/**
 * For reviewers: listen to each clip, then approve it or ask for it to be recorded again. Nothing reaches learners
 * until it is approved here, and the reviewer's name and qualification are kept with each decision.
 */
export default function ReviewAudio() {
  const [status, setStatus] = useState<ReviewStatus>('IN_REVIEW');
  const [qualification, setQualification] = useState('');
  const clips = useReviewClips(status);

  return (
    <Screen edges={['bottom']}>
      <Small style={{ marginBottom: space.md }}>
        Listen to each clip all the way through. Approve it only if the pronunciation is correct and the recording is clear. Your name and qualification are recorded with each decision.
      </Small>
      <Field label="Your qualification (shown with your decisions)" value={qualification} onChangeText={setQualification} placeholder="e.g. Ijazah in Hafs ʿan ʿAsim" maxLength={120} />
      <View style={styles.filters}>
        {FILTERS.map((f) => (
          <Choice key={f.status} label={f.label} selected={status === f.status} onPress={() => setStatus(f.status)} />
        ))}
      </View>
      {clips.isPending ? (
        <Loading />
      ) : clips.isError ? (
        <Failed error={clips.error} retry={clips.refetch} />
      ) : clips.data.length === 0 ? (
        <Small style={{ textAlign: 'center', marginTop: space.xl }}>Nothing here.</Small>
      ) : (
        clips.data.map((clip) => <ClipCard key={clip.code} clip={clip} qualification={qualification} />)
      )}
    </Screen>
  );
}

function ClipCard({ clip, qualification }: { clip: ReviewClip; qualification: string }) {
  const review = useReviewClip();
  const [notes, setNotes] = useState('');
  const decide = (status: 'APPROVED' | 'CHANGES_REQUESTED') => review.mutate({ code: clip.code, status, qualification, notes });
  return (
    <Card>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={styles.code}>{clip.code}</Text>
          <Small>
            {clip.kind.toLowerCase()} · {clip.durationMs ? `${(clip.durationMs / 1000).toFixed(1)}s` : 'length unknown'} · {clip.reciter ?? 'reader not named'}
          </Small>
          <Small>{clip.license}</Small>
        </View>
        {clip.spokenText ? <Arabic size={34}>{clip.spokenText}</Arabic> : null}
      </View>
      <AudioPlayButton clip={{ code: clip.code, url: clip.url, durationMs: clip.durationMs, placeholder: clip.placeholder }} size="small" label={`Play ${clip.code}`} />
      {clip.lastReview ? (
        <Small style={{ marginTop: space.sm }}>
          Last: {clip.lastReview.status === 'APPROVED' ? 'approved' : 'asked again'} by {clip.lastReview.reviewer}
          {clip.lastReview.qualification ? ` (${clip.lastReview.qualification})` : ''}
          {clip.lastReview.notes ? `: “${clip.lastReview.notes}”` : ''}
        </Small>
      ) : null}
      {review.isError ? <Banner text={errorMessage(review.error)} /> : null}
      {clip.reviewStatus !== 'APPROVED' ? (
        <View style={{ marginTop: space.md }}>
          <Field label="Notes (optional)" value={notes} onChangeText={setNotes} placeholder="What should change?" maxLength={1000} />
          {clip.placeholder ? <Small style={{ marginBottom: space.sm, color: colours.goldDark, fontWeight: '700' }}>A placeholder voice can't be approved: it is replaced by a real recording.</Small> : null}
          <View style={styles.actions}>
            <Button label="Approve" icon="check" onPress={() => decide('APPROVED')} disabled={clip.placeholder} busy={review.isPending} style={{ flex: 1 }} />
            <Button label="Ask again" kind="secondary" onPress={() => decide('CHANGES_REQUESTED')} busy={review.isPending} style={{ flex: 1 }} />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', marginBottom: space.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.sm },
  code: { fontWeight: '800', fontSize: 15, color: colours.ink },
  actions: { flexDirection: 'row', gap: space.sm },
});
