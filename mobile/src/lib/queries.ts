import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import type { ReviewClip, ReviewStatus, Achievement, Attempt, CompletionResult, Home, LearningPath, Lesson, PracticeSession, Profile, Progress } from './types';

export const COURSE = 'quran-reading';

export const keys = {
  home: ['home'] as const,
  path: ['path', COURSE] as const,
  lesson: (id: string) => ['lesson', id] as const,
  profile: ['profile'] as const,
  progress: ['progress'] as const,
  achievements: ['achievements'] as const,
};

export const useHome = () => useQuery({ queryKey: keys.home, queryFn: () => api.get<Home>('/api/me/home') });
export const usePath = () => useQuery({ queryKey: keys.path, queryFn: () => api.get<LearningPath>(`/api/courses/${COURSE}/path`) });
export const useLesson = (id: string) => useQuery({ queryKey: keys.lesson(id), queryFn: () => api.get<Lesson>(`/api/lessons/${id}`), staleTime: Infinity });
export const useProfile = () => useQuery({ queryKey: keys.profile, queryFn: () => api.get<Profile>('/api/me') });
export const useProgress = () => useQuery({ queryKey: keys.progress, queryFn: () => api.get<Progress>('/api/me/progress') });
export const useAchievements = () => useQuery({ queryKey: keys.achievements, queryFn: () => api.get<Achievement[]>('/api/me/achievements') });

/** A practice session is made fresh each time it is opened, so it is fetched once and never refetched behind the learner. */
export const usePracticeSession = (nonce: string) =>
  useQuery({ queryKey: ['practice', nonce], queryFn: () => api.get<PracticeSession>('/api/practice/session'), staleTime: Infinity, gcTime: 0, retry: false });

export type Submission = { clientCompletionId: string; completedAt: string; attempts: Attempt[] };

/** Sends a finished lesson or practice session; everything the learner sees afterwards is refreshed. */
export function useComplete(path: string) {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (submission: Submission) => api.post<CompletionResult>(path, submission),
    // A dropped connection is retried with the same completion id, so the server counts it once.
    retry: 3,
    retryDelay: (n) => 1000 * 2 ** n,
    onSuccess: () => {
      for (const key of [keys.home, keys.path, keys.progress, keys.achievements]) void queries.invalidateQueries({ queryKey: key });
    },
  });
}

export function useUpdateProfile() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (change: Partial<Profile>) => api.patch<Profile>('/api/me', change),
    onSuccess: (profile) => {
      queries.setQueryData(keys.profile, profile);
      void queries.invalidateQueries({ queryKey: keys.home });
      void queries.invalidateQueries({ queryKey: keys.progress });
    },
  });
}

/** The audio review queue, for reviewers and admins. */
export const useReviewClips = (status: ReviewStatus | null) =>
  useQuery({ queryKey: ['review-audio', status], queryFn: () => api.get<ReviewClip[]>(`/api/review/audio${status ? `?status=${status}` : ''}`) });

export function useReviewClip() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: ({ code, ...body }: { code: string; status: 'APPROVED' | 'CHANGES_REQUESTED'; qualification?: string; notes?: string }) =>
      api.post<ReviewClip>(`/api/review/audio/${encodeURIComponent(code)}`, body),
    onSuccess: () => void queries.invalidateQueries({ queryKey: ['review-audio'] }),
  });
}
