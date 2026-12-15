import { describe, expect, test } from "bun:test";
import {
  assignQuartileLevels,
  buildContributionAnalytics,
  exportHeatmapToSvg,
} from "../src/analytics";
import { parseCommitInput } from "../src/parser";

describe("Multi-Format Git Log Stream Parser", () => {
  test("parses pipe-delimited git log, multi-line native git log, and JSON aggregates", () => {
    const pipeFormat = `a1b2c3d|Jinto Josan|2026-12-10T14:22:00Z
e4f5a6b|Jinto Josan|1765454400`;
    const p1 = parseCommitInput(pipeFormat);
    expect(p1).toHaveLength(2);
    expect(p1[0]?.author).toBe("Jinto Josan");
    expect(p1[0]?.dateYmd).toBe("2026-12-10");

    const nativeGitLog = `commit 9f8e7d6c5b4a
Author: Ada Lovelace <ada@engine.uk>
Date:   2026-11-20T09:30:00Z

    Initial analytical kernel
`;
    const p2 = parseCommitInput(nativeGitLog);
    expect(p2).toHaveLength(1);
    expect(p2[0]?.author).toBe("Ada Lovelace");
    expect(p2[0]?.dateYmd).toBe("2026-11-20");

    const jsonAgg = JSON.stringify([{ dateYmd: "2026-12-01", count: 5, author: "Bot" }]);
    expect(parseCommitInput(jsonAgg)).toHaveLength(5);
  });
});

describe("Contribution Quartile Levels, Streak Math & SVG Exporter", () => {
  test("resists single-day outlier skew via empirical quartiles and computes current & longest streaks", () => {
    // 10 normal active days (1..10) plus ONE 500-commit automated migration outlier!
    // Linear scaling would crush days with 5-10 commits into Level 1, whereas empirical quartiles assign Level 2-3!
    const levels = assignQuartileLevels([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 500]);
    expect(levels[0]).toBe(0);
    expect(levels[6]).toBeGreaterThanOrEqual(2); // count=6 gets Level 2+, not crushed by 500!
    expect(levels[11]).toBe(4);

    // Build exact streak test:
    // 4-day historical streak: Dec 01, 02, 03, 04
    // Gap on Dec 05..12
    // 2-day active streak up to yesterday (Dec 13, Dec 14) with 0 commits yet on anchor Dec 15 (grace window!)
    const log = [
      "h1|Jinto|2026-12-01T10:00:00Z",
      "h2|Jinto|2026-12-02T10:00:00Z",
      "h3|Jinto|2026-12-03T10:00:00Z",
      "h4|Jinto|2026-12-04T10:00:00Z",
      "h5|Jinto|2026-12-13T15:00:00Z",
      "h6|Jinto|2026-12-14T15:00:00Z",
    ].join("\n");

    const analytics = buildContributionAnalytics(parseCommitInput(log), "2026-12-15");
    expect(analytics.totalCommits).toBe(6);
    expect(analytics.activeDays).toBe(6);
    expect(analytics.longestStreakDays).toBe(4);
    // Anchor is Dec 15 (0 commits so far today), yesterday Dec 14 & Dec 13 are active -> currentStreak === 2!
    expect(analytics.currentStreakDays).toBe(2);

    const svg = exportHeatmapToSvg(analytics, "emerald");
    expect(svg).toContain("<svg xmlns=");
    expect(svg).toContain('data-date="2026-12-14" data-count="1"');
  });
});
