/** The API's shapes, as the backend returns them (see /v3/api-docs). */

export type Session = { accessToken: string; expiresAt: string; refreshToken: string };

export type Profile = {
  id: string;
  email: string;
  displayName: string;
  role: string;
  dailyGoalXp: number;
  timeZone: string;
  remindersEnabled: boolean;
  reminderTime: string;
  reminderFrequency: 'DAILY' | 'FEW_PER_WEEK' | 'OFF';
  showTransliteration: boolean;
};

export type Level = { level: number; xpIntoLevel: number; xpForLevel: number; nextLevelAt: number };
export type Streak = { current: number; longest: number; learnedToday: boolean };
export type Challenge = { code: string; title: string; target: number; progress: number; completed: boolean; bonusXp: number };
export type DailyGoal = { day: string; goalXp: number; earnedXp: number; met: boolean; challenge: Challenge };
export type RevisionItem = { skill: string; label: string; accuracy: number | null; due: boolean };

export type Home = {
  displayName: string;
  partOfDay: 'morning' | 'afternoon' | 'evening';
  streak: Streak;
  dailyGoal: DailyGoal;
  totalXp: number;
  level: Level;
  continueLesson: { id: string; title: string; unitTitle: string; description: string | null; firstTime: boolean } | null;
  revision: RevisionItem[];
  canPractise: boolean;
};

export type LessonState = 'LOCKED' | 'AVAILABLE' | 'COMPLETED';
export type LessonNode = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  kind: 'LESSON' | 'CHECKPOINT';
  xpReward: number;
  state: LessonState;
  current: boolean;
  timesCompleted: number;
  bestAccuracy: number;
};
export type UnitNode = {
  slug: string;
  position: number;
  title: string;
  description: string | null;
  phase: number;
  available: boolean;
  completedLessons: number;
  totalLessons: number;
  lessons: LessonNode[];
};
export type LearningPath = { course: { slug: string; title: string; description: string | null }; units: UnitNode[] };

export type Option = { id: string; label: string | null; arabic: string | null; correct: boolean; matchKey: string | null };
export type ExerciseType =
  | 'TEACH'
  | 'MULTIPLE_CHOICE'
  | 'LISTEN_SELECT'
  | 'MATCH_PAIRS'
  | 'ARRANGE'
  | 'FILL_MISSING'
  | 'LISTEN_REPEAT'
  | 'VERSE_SEQUENCE'
  | 'FLASHCARD'
  | 'READING_COMPREHENSION';
export type Prompt = {
  instruction?: string;
  arabic?: string;
  title?: string;
  subtitle?: string;
  body?: string;
  note?: string | null;
  direction?: 'rtl' | 'ltr';
  forms?: { isolated: string; initial: string; medial: string; final: string };
  /** The code of the clip this prompt plays; the clip itself, when it may be played, is Exercise.audio. */
  audio?: string;
};
/** A clip the API says may be played. A placeholder is a stand-in voice and is always labelled as one. */
export type AudioClip = { code: string; url: string; durationMs: number | null; placeholder: boolean };
export type Exercise = { id: string; type: ExerciseType; prompt: Prompt; explanation: string | null; skills: string[]; options: Option[]; audio?: AudioClip | null };

export type Lesson = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  kind: 'LESSON' | 'CHECKPOINT';
  xpReward: number;
  contentVersion: number;
  reviewStatus: 'IN_REVIEW' | 'APPROVED' | 'CHANGES_REQUESTED';
  unitTitle: string;
  timesCompleted: number;
  exercises: Exercise[];
};

export type PracticeSession = { focus: RevisionItem[]; exercises: Exercise[] };

export type Achievement = { code: string; title: string; description: string; icon: string; earned?: boolean; earnedAt?: string | null };

export type CompletionResult = {
  completionId: string;
  recorded: boolean;
  xpEarned: number;
  xpBreakdown: { reason: string; amount: number }[];
  totalXp: number;
  level: Level;
  leveledUp: boolean;
  accuracy: number;
  mistakes: number;
  streak: Streak;
  streakExtended: boolean;
  dailyGoal: DailyGoal;
  dailyGoalJustMet: boolean;
  challengeJustCompleted: boolean;
  newAchievements: Achievement[];
  nextLessonId: string | null;
};

export type DayActivity = { day: string; xp: number; goalXp: number | null; goalMet: boolean };
export type Progress = {
  totalXp: number;
  level: Level;
  streak: Streak;
  lessonsCompleted: number;
  lessonsAvailable: number;
  unitsCompleted: number;
  unitsAvailable: number;
  lettersMastered: number;
  lettersTotal: number;
  wordsLearned: number;
  surahsStudied: number;
  versesMemorised: number;
  readingLevel: string;
  practiceSessions: number;
  weeklyActivity: DayActivity[];
  goalCompletionRate: number;
  needsRevision: RevisionItem[];
  achievements: Achievement[];
};

/** What the app sends for each answer: the same shapes the server's Grader reads. */
export type Answer =
  | { optionId: string }
  | { pairs: [string, string][]; mistakes: number }
  | { order: string[] }
  | { knewIt: boolean };
export type Attempt = { exerciseId: string; answer: Answer };

export type ReviewStatus = 'IN_REVIEW' | 'APPROVED' | 'CHANGES_REQUESTED';
export type ReviewClip = {
  code: string;
  kind: string;
  url: string;
  spokenText: string | null;
  reciter: string | null;
  license: string;
  source: string | null;
  durationMs: number | null;
  placeholder: boolean;
  reviewStatus: ReviewStatus;
  lastReview: { reviewer: string; qualification: string | null; notes: string | null; status: ReviewStatus; at: string } | null;
};
