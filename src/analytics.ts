import type {
  AuthorStat,
  CommitRecord,
  ContributionAnalytics,
  HeatmapCell,
  HeatmapPaletteId,
  IntensityLevel,
} from "./types";

const DAY_MS = 86_400_000;
const DOW_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const HEATMAP_PALETTES: Record<
  HeatmapPaletteId,
  [string, string, string, string, string]
> = {
  emerald: ["#ECEAE2", "#B9E3D2", "#56C29C", "#1B634B", "#0E382A"],
  monochrome: ["#ECEAE2", "#C4C3BC", "#888B89", "#434745", "#111312"],
  amber: ["#ECEAE2", "#F4DFB0", "#E5B95C", "#B97D18", "#6E4706"],
};

function parseUtcMidnight(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

function formatUtcYmd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Computes empirical quartile thresholds (`p25`, `p50`, `p75`) across active non-zero days
 * so a single 60-commit automated release day never squashes normal 2-8 commit days into Level 1!
 */
export function assignQuartileLevels(counts: ReadonlyArray<number>): IntensityLevel[] {
  const nonZero = counts.filter((c) => c > 0).sort((a, b) => a - b);
  if (nonZero.length === 0) {
    return counts.map(() => 0);
  }

  const pct = (q: number): number =>
    nonZero[Math.min(nonZero.length - 1, Math.floor(nonZero.length * q))]!;

  const q1 = Math.max(1, pct(0.25));
  const q2 = Math.max(q1 + 1, pct(0.5));
  const q3 = Math.max(q2 + 1, pct(0.75));

  return counts.map((c): IntensityLevel => {
    if (c <= 0) return 0;
    if (c <= q1) return 1;
    if (c <= q2) return 2;
    if (c <= q3) return 3;
    return 4;
  });
}

/**
 * Aggregates `CommitRecord[]` into a 53-week Sunday-aligned contribution calendar
 * ending on `anchorEndYmd` (defaults to latest commit date or today UTC) along with
 * exact streak, punchcard, and contributor metrics.
 */
export function buildContributionAnalytics(
  commits: ReadonlyArray<CommitRecord>,
  anchorEndYmd?: string
): ContributionAnalytics {
  const resolvedEndYmd =
    anchorEndYmd ??
    (commits.length > 0
      ? commits.reduce((max, c) => (c.dateYmd > max ? c.dateYmd : max), commits[0]!.dateYmd)
      : formatUtcYmd(Date.now()));

  const endMs = parseUtcMidnight(resolvedEndYmd);
  const endDow = new Date(endMs).getUTCDay(); // 0..6
  // Align 53-week grid so column 52 contains `endMs`, starting 52 weeks earlier on Sunday
  const gridStartSundayMs = endMs - (52 * 7 + endDow) * DAY_MS;

  const dailyCounts = new Map<string, number>();
  const dowTotals = [0, 0, 0, 0, 0, 0, 0];
  const hourlyTotals = new Array<number>(24).fill(0);
  const authorCounts = new Map<string, number>();

  let windowTotalCommits = 0;

  for (const c of commits) {
    const dayMs = parseUtcMidnight(c.dateYmd);
    if (dayMs < gridStartSundayMs || dayMs > endMs) continue;

    windowTotalCommits += 1;
    dailyCounts.set(c.dateYmd, (dailyCounts.get(c.dateYmd) ?? 0) + 1);
    dowTotals[c.dayOfWeekUtc] = (dowTotals[c.dayOfWeekUtc] ?? 0) + 1;
    hourlyTotals[c.hourUtc] = (hourlyTotals[c.hourUtc] ?? 0) + 1;
    authorCounts.set(c.author, (authorCounts.get(c.author) ?? 0) + 1);
  }

  const totalDays = 52 * 7 + endDow + 1;
  const rawCellDates: Array<{ ymd: string; weekIdx: number; dow: number; count: number }> = [];

  for (let offset = 0; offset < totalDays; offset++) {
    const ms = gridStartSundayMs + offset * DAY_MS;
    const ymd = formatUtcYmd(ms);
    const weekIdx = Math.floor(offset / 7);
    const dow = offset % 7;
    rawCellDates.push({
      ymd,
      weekIdx,
      dow,
      count: dailyCounts.get(ymd) ?? 0,
    });
  }

  const levels = assignQuartileLevels(rawCellDates.map((d) => d.count));
  const cells: HeatmapCell[] = rawCellDates.map((d, i) => ({
    dateYmd: d.ymd,
    weekIndex: d.weekIdx,
    dayOfWeek: d.dow,
    count: d.count,
    level: levels[i]!,
  }));

  // Compute Longest Streak, Active Days, Max Daily, and Current Streak (allowing today to be 0 if yesterday was active)
  let longestStreak = 0;
  let runningStreak = 0;
  let activeDays = 0;
  let maxDaily = 0;

  for (const cell of cells) {
    if (cell.count > 0) {
      activeDays += 1;
      runningStreak += 1;
      if (runningStreak > longestStreak) longestStreak = runningStreak;
      if (cell.count > maxDaily) maxDaily = cell.count;
    } else {
      runningStreak = 0;
    }
  }

  let currentStreak = 0;
  let cursor = cells.length - 1;
  if (cursor >= 0 && cells[cursor]!.count === 0) {
    // Grace window: if anchor day itself has 0 commits yet, check streak ending yesterday
    cursor -= 1;
  }
  while (cursor >= 0 && cells[cursor]!.count > 0) {
    currentStreak += 1;
    cursor -= 1;
  }

  let busiestDowIdx = 0;
  for (let d = 1; d < 7; d++) {
    if (dowTotals[d]! > dowTotals[busiestDowIdx]!) busiestDowIdx = d;
  }

  const topAuthors: AuthorStat[] = Array.from(authorCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([author, cnt]) => ({
      author,
      commits: cnt,
      sharePct:
        windowTotalCommits > 0
          ? Number(((cnt / windowTotalCommits) * 100).toFixed(1))
          : 0,
    }));

  return {
    totalCommits: windowTotalCommits,
    activeDays,
    maxDailyCommits: maxDaily,
    currentStreakDays: currentStreak,
    longestStreakDays: longestStreak,
    busiestDayOfWeek: windowTotalCommits > 0 ? DOW_NAMES[busiestDowIdx]! : "--",
    dayOfWeekTotals: dowTotals,
    hourlyTotals,
    topAuthors,
    startDateYmd: formatUtcYmd(gridStartSundayMs),
    endDateYmd: resolvedEndYmd,
    cells,
  };
}

/**
 * Synthesizes a clean, standalone Vector SVG contribution graph ready for embedding
 * directly in GitHub READMEs or consulting portfolios.
 */
export function exportHeatmapToSvg(
  analytics: ContributionAnalytics,
  paletteId: HeatmapPaletteId = "emerald"
): string {
  const palette = HEATMAP_PALETTES[paletteId];
  const cellSize = 13;
  const gap = 3;
  const step = cellSize + gap;
  const padLeft = 38;
  const padTop = 28;
  const width = padLeft + 53 * step + 18;
  const height = padTop + 7 * step + 32;

  const rects = analytics.cells
    .map((c) => {
      const x = padLeft + c.weekIndex * step;
      const y = padTop + c.dayOfWeek * step;
      const fill = palette[c.level];
      return `  <rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" fill="${fill}" data-date="${c.dateYmd}" data-count="${c.count}"><title>${c.dateYmd}: ${c.count} commits</title></rect>`;
    })
    .join("\n");

  const dayLabels = [
    { dow: 1, txt: "Mon" },
    { dow: 3, txt: "Wed" },
    { dow: 5, txt: "Fri" },
  ]
    .map(
      (d) =>
        `  <text x="8" y="${padTop + d.dow * step + 10}" font-family="ui-monospace,monospace" font-size="10" fill="#4A4F4D">${d.txt}</text>`
    )
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#FAF9F6" stroke="#111312" stroke-width="2" />
  <text x="${padLeft}" y="18" font-family="ui-monospace,monospace" font-size="11" font-weight="700" fill="#111312">${analytics.totalCommits} contributions (${analytics.startDateYmd} to ${analytics.endDateYmd}) · Longest Streak: ${analytics.longestStreakDays}d</text>
${dayLabels}
${rects}
</svg>
`;
}

/** Generates a realistic 365-day polyglot systems engineering commit log for live demoing. */
export function generateSyntheticGitLog(endYmd = "2026-12-15"): string {
  const endMs = parseUtcMidnight(endYmd);
  const authors = ["Jinto Josan", "Jinto Josan", "Jinto Josan", "CI Release Bot"];
  const lines: string[] = [];
  let seed = 202612;
  const rng = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (let d = 364; d >= 0; d--) {
    const dayMs = endMs - d * DAY_MS;
    const dow = new Date(dayMs).getUTCDay();
    const activeChance = dow === 0 || dow === 6 ? 0.42 : 0.78;
    if (rng() > activeChance && d > 12) continue;

    const count = d <= 12 ? Math.floor(rng() * 6) + 2 : Math.floor(rng() * 9) + 1;
    for (let c = 0; c < count; c++) {
      const hour = 9 + Math.floor(rng() * 13);
      const ts = new Date(dayMs + hour * 3_600_000).toISOString();
      const sha = Math.floor(rng() * 0xffffffff)
        .toString(16)
        .padStart(8, "0");
      const author = authors[Math.floor(rng() * authors.length)]!;
      lines.push(`${sha}|${author}|${ts}`);
    }
  }
  return lines.join("\n");
}
