# app-git-contrib-viz

Git commit log parser and 53-week contribution heatmap analytics engine built with strict TypeScript and Bun, transforming raw `git log` streams and JSON event dumps into outlier-resistant quartile calendars, streak & hourly punchcard telemetry, HiDPI Canvas 2D visualizations, and embeddable standalone Vector `.svg` badges.

Live Demo: `https://jmjlabs.github.io/app-git-contrib-viz/`

---

## System Intention & Functional Specification

The engineering goal of `app-git-contrib-viz` is to provide an offline, privacy-preserving Git repository activity analyzer and vector badge generator with zero backend dependencies:

1. **Multi-Format Git Stream Ingestion (`src/parser.ts`):** Autodetects and parses compact `git log --pretty=format:"%H|%an|%aI"` (or Unix epoch `%at`), standard multi-line `git log` output (`commit` / `Author:` / `Date:`), bare ISO-8601 timestamp lists, and JSON `{ dateYmd, count }` aggregates.
2. **Sunday-Aligned 53-Week Calendar & Empirical Quartile Binning (`src/analytics.ts`):** Aligns a 53-column $	imes$ 7-row UTC calendar matrix to the target anchor date and assigns intensity levels (`0..4`) via empirical non-zero quartiles ($P_{25}, P_{50}, P_{75}$) so a single 300-commit monorepo import day never crushes normal daily coding activity into the lowest color bucket.
3. **Streak, Day-of-Week, Hourly Punchcard & Contributor Analytics:** Computes **Current Streak** (with a same-day grace window when today has 0 commits so far but yesterday was active), **Longest Streak**, **Active Days**, **Busiest Day-of-Week**, **24-Hour UTC Punchcard Histogram**, and **Author Share Breakdown**.
4. **Dual HiDPI Canvas 2D + Standalone Vector `.svg` Export:** Renders interactive hover-inspectable Canvas heatmaps alongside self-contained `<svg>` files (`<title>` tooltips per day) ready to embed directly in GitHub profile READMEs or static consulting portfolios.

---

## Architecture & Data Flow

```text
+-------------------------------------------------------------------------+
|     git log (%H|%an|%aI / native multi-line) OR JSON Event Stream       |
+------------------------------------+------------------------------------+
                                     |
                                     v
+-------------------------------------------------------------------------+
|                 Commit Stream Parser (src/parser.ts)                    |
|  - Autodetects format & normalizes UTC YYYY-MM-DD, hour, dayOfWeek      |
+------------------------------------+------------------------------------+
                                     | CommitRecord[]
                                     v
+-------------------------------------------------------------------------+
|              Calendar & Streak Engine (src/analytics.ts)                |
|  - 53-week Sunday-aligned grid + empirical quartile level assignment    |
|  - Current (grace-aware) & Longest streaks + 24h punchcard + authors    |
+-------------------+---------------------------------+-------------------+
                    |                                 |
                    v                                 v
     +------------------------------+   +------------------------------+
     | HiDPI Canvas 2D Workbench    |   | Standalone Vector SVG Writer |
     | - Hover cell inspector + PNG |   | - Embeddable portfolio badge |
     +------------------------------+   +------------------------------+
```

---

## Module Responsibilities

| Module | Path | Responsibility |
| :--- | :--- | :--- |
| **Types & Contracts** | `src/types.ts` | `CommitRecord`, `HeatmapCell`, `IntensityLevel` (`0..4`), `AuthorStat`, and `ContributionAnalytics`. |
| **Git Log Parser** | `src/parser.ts` | Multi-format parser supporting pipe-delimited logs, native `git log`, Unix epochs, and JSON dumps. |
| **Analytics & SVG** | `src/analytics.ts` | Empirical quartile classifier, 53-week calendar builder, streak/punchcard calculators, and Vector `.svg` serializer. |
| **Visualizer UI** | `src/main.ts`, `public/*` | Live log ingestion textarea, local file loader, Canvas 2D heatmap + 24h punchcard chart, and `.svg`/`.png` exporters. |

---

## Design Decisions & Trade-offs

1. **Empirical Non-Zero Quartiles ($P_{25}, P_{50}, P_{75}$) vs. Linear `count / maxDaily` Scaling**
   - *Decision:* Sort strictly positive daily counts (`c > 0`) and partition levels `1..4` at the 25th, 50th, and 75th percentiles.
   - *Trade-off:* Linear scaling (`Math.ceil(4 * count / max)`) breaks whenever a repository has a single automated formatting or subtree-merge day with 200+ commits; empirical quartiles keep levels `1..4` balanced across the developer's true daily distribution.
2. **Same-Day Grace Window on `currentStreakDays`**
   - *Decision:* If the anchor end date itself (`today`) has `0` commits so far, begin backward streak counting from `yesterday` (`cursor - 1`).
   - *Trade-off:* Matches GitHub's streak behavior so opening a dashboard at 9:00 AM before pushing the day's first commit displays the user's active ongoing streak rather than resetting to `0`.

---

## Time & Space Complexity

| Operation | Time Complexity | Space Complexity | Notes |
| :--- | :---: | :---: | :--- |
| Commit Log Parsing | $O(C)$ | $O(C)$ | Single pass over $C$ commit lines. |
| 53-Week Calendar & Quartiles | $O(C + D \log D)$ | $O(D + A)$ | $D \le 371$ calendar days, $A =$ unique authors. |
| Vector SVG Serialization | $O(D)$ | $O(D)$ | Emits $\le 371$ `<rect>` elements (`~32 KB` SVG). |

---

## Edge Cases Handled

- **Out-of-Order Multi-Branch Commit Streams:** Aggregation indexes commits into a `Map<YYYY-MM-DD, count>` rather than assuming chronological input sorting, handling multi-repo concatenated `git log` dumps accurately.
- **Zero-Commit Empty Input:** `assignQuartileLevels` and `buildContributionAnalytics` return clean all-zero level grids without `NaN` division-by-zero errors in author share percentages or punchcard bar heights.
- **UTC Boundary Determinism:** Uses `Date.UTC` and `.getUTCDay()` / `.getUTCHours()` consistently so calendar cells never shift by $\pm 1$ day across viewer browser timezones.

---

## Usage & Verification Commands

```bash
# Install dependencies
bun install

# Typecheck & lint strict TypeScript
make lint

# Run parser formats, outlier quartile resistance, and streak tests
make test

# Build production static bundle into ./dist
make build

# Export your own repo log and drop it into the local UI
git log --pretty=format:"%H|%an|%aI" > /tmp/commits.log
make serve
```

---

## Key Engineering Learnings

- **Order-Statistic Quantiles Tame Heavy-Tailed Developer Telemetry:** Commit counts per day follow a heavy-tailed distribution; rank-based percentiles ($O(D \log D)$ over at most 371 days) require zero tuning parameters while adapting cleanly to both solo libraries and high-frequency monorepos.

---

## License

MIT License © 2026 Jinto Josan / jmjlabs
