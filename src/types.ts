export type IntensityLevel = 0 | 1 | 2 | 3 | 4;
export type HeatmapPaletteId = "emerald" | "monochrome" | "amber";

export interface CommitRecord {
  hash: string;
  author: string;
  timestampMs: number;
  dateYmd: string; // YYYY-MM-DD UTC
  hourUtc: number; // 0..23
  dayOfWeekUtc: number; // 0 (Sun) .. 6 (Sat)
}

export interface HeatmapCell {
  dateYmd: string;
  weekIndex: number; // 0..52
  dayOfWeek: number; // 0..6
  count: number;
  level: IntensityLevel;
}

export interface AuthorStat {
  author: string;
  commits: number;
  sharePct: number;
}

export interface ContributionAnalytics {
  totalCommits: number;
  activeDays: number;
  maxDailyCommits: number;
  currentStreakDays: number;
  longestStreakDays: number;
  busiestDayOfWeek: string;
  dayOfWeekTotals: number[]; // length 7
  hourlyTotals: number[]; // length 24
  topAuthors: AuthorStat[];
  startDateYmd: string;
  endDateYmd: string;
  cells: HeatmapCell[];
}
