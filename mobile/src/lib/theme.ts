/**
 * QuranLingo's look: deep emerald, warm cream, white and a little gold. Calm rather than loud; rounded and friendly.
 * Gold is kept for what is earned (streaks, XP, completed lessons), so it keeps meaning something.
 */
export const colours = {
  emerald: '#0F5B46',
  emeraldDark: '#0A4234',
  emeraldDeep: '#07302A',
  emeraldSoft: '#E3F0EA',
  emeraldMid: '#3E8A6F',
  cream: '#FBF6EC',
  creamDeep: '#F3EBDA',
  white: '#FFFFFF',
  gold: '#C9A24B',
  goldDark: '#A47F2C',
  goldSoft: '#F6EBCB',
  ink: '#1D2A24',
  muted: '#5E6B64',
  faint: '#8E9892',
  line: '#E6DECD',
  lineStrong: '#D3C8B1',
  locked: '#C9C4B8',
  // Feedback: a warm green for right, and a soft terracotta for "not quite" rather than an alarming red.
  right: '#2F8F5B',
  rightSoft: '#DCF0E3',
  wrong: '#B9583E',
  wrongSoft: '#F8E4DB',
  flame: '#E0782B',
} as const;

export const fonts = {
  /** Amiri: a classical Naskh, clear for learners and right for Quranic text. SIL Open Font License. */
  arabic: 'Amiri-Regular',
  arabicBold: 'Amiri-Bold',
} as const;

export const radius = { sm: 10, md: 16, lg: 22, xl: 28, round: 999 } as const;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
