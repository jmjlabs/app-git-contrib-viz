import {
  HEATMAP_PALETTES,
  buildContributionAnalytics,
  exportHeatmapToSvg,
  generateSyntheticGitLog,
} from "./analytics";
import { parseCommitInput } from "./parser";
import type { ContributionAnalytics, HeatmapCell, HeatmapPaletteId } from "./types";

const CELL_PX = 13;
const GAP_PX = 3;
const STEP_PX = CELL_PX + GAP_PX;
const PAD_LEFT = 40;
const PAD_TOP = 24;

function drawHeatmapCanvas(
  canvas: HTMLCanvasElement,
  analytics: ContributionAnalytics,
  paletteId: HeatmapPaletteId
): void {
  const ctx = canvas.getContext("2d")!;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const logicalW = PAD_LEFT + 53 * STEP_PX + 16;
  const logicalH = PAD_TOP + 7 * STEP_PX + 18;

  canvas.width = logicalW * dpr;
  canvas.height = logicalH * dpr;
  canvas.style.width = `${logicalW}px`;
  ctx.scale(dpr, dpr);

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, logicalW, logicalH);

  const palette = HEATMAP_PALETTES[paletteId];

  // Day-of-week labels
  ctx.fillStyle = "#4A4F4D";
  ctx.font = '11px ui-monospace, "SFMono-Regular", Menlo, monospace';
  const dowLabels: Array<[number, string]> = [
    [1, "Mon"],
    [3, "Wed"],
    [5, "Fri"],
  ];
  for (const [dow, label] of dowLabels) {
    ctx.fillText(label, 6, PAD_TOP + dow * STEP_PX + 10);
  }

  // Month boundary headers on Sunday top row
  let lastMonth = "";
  for (const cell of analytics.cells) {
    if (cell.dayOfWeek === 0) {
      const ym = cell.dateYmd.slice(0, 7);
      if (ym !== lastMonth) {
        lastMonth = ym;
        const monthShort = new Date(cell.dateYmd + "T00:00:00Z").toLocaleString("en-US", {
          month: "short",
          timeZone: "UTC",
        });
        ctx.fillStyle = "#4A4F4D";
        ctx.fillText(monthShort, PAD_LEFT + cell.weekIndex * STEP_PX, 15);
      }
    }
  }

  // Cells
  for (const cell of analytics.cells) {
    const x = PAD_LEFT + cell.weekIndex * STEP_PX;
    const y = PAD_TOP + cell.dayOfWeek * STEP_PX;
    ctx.fillStyle = palette[cell.level];
    ctx.fillRect(x, y, CELL_PX, CELL_PX);
  }
}

function drawPunchcardCanvas(
  canvas: HTMLCanvasElement,
  hourly: ReadonlyArray<number>,
  paletteId: HeatmapPaletteId
): void {
  const ctx = canvas.getContext("2d")!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = "#FAF9F6";
  ctx.fillRect(0, 0, w, h);

  const maxVal = Math.max(1, ...hourly);
  const padL = 16;
  const padB = 24;
  const barW = (w - padL * 2) / 24;
  const accent = HEATMAP_PALETTES[paletteId][3];

  ctx.font = '10px ui-monospace, "SFMono-Regular", Menlo, monospace';
  for (let hr = 0; hr < 24; hr++) {
    const val = hourly[hr] ?? 0;
    const barH = Math.round((val / maxVal) * (h - padB - 18));
    const x = padL + hr * barW;
    const y = h - padB - barH;

    ctx.fillStyle = accent;
    ctx.fillRect(x + 2, y, Math.max(4, barW - 4), barH);

    if (hr % 3 === 0) {
      ctx.fillStyle = "#4A4F4D";
      ctx.fillText(`${String(hr).padStart(2, "0")}h`, x + 1, h - 8);
    }
  }
}

function bootstrap(): void {
  const logInput = document.getElementById("log-input") as HTMLTextAreaElement | null;
  const paletteSelect = document.getElementById("palette-select") as HTMLSelectElement | null;
  const fileInput = document.getElementById("file-input") as HTMLInputElement | null;
  const exportSvgBtn = document.getElementById("export-svg-btn");
  const exportPngBtn = document.getElementById("export-png-btn");

  const heatmapCanvas = document.getElementById("heatmap-canvas") as HTMLCanvasElement | null;
  const punchCanvas = document.getElementById("punchcard-canvas") as HTMLCanvasElement | null;
  const hoverReadout = document.getElementById("hover-readout");
  const authorsList = document.getElementById("authors-list");

  if (!logInput || !heatmapCanvas || !punchCanvas) {
    throw new Error("Missing git-contrib-viz DOM elements");
  }

  logInput.value = generateSyntheticGitLog("2026-12-15");
  let latestAnalytics: ContributionAnalytics = buildContributionAnalytics([]);

  const recomputeAndRender = (): void => {
    const paletteId = (paletteSelect?.value ?? "emerald") as HeatmapPaletteId;
    let commits: ReturnType<typeof parseCommitInput> = [];
    try {
      commits = parseCommitInput(logInput.value);
    } catch {
      commits = [];
    }

    latestAnalytics = buildContributionAnalytics(commits);
    drawHeatmapCanvas(heatmapCanvas, latestAnalytics, paletteId);
    drawPunchcardCanvas(punchCanvas, latestAnalytics.hourlyTotals, paletteId);

    const setKpi = (id: string, val: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    setKpi("k-total", String(latestAnalytics.totalCommits));
    setKpi("k-curr", `${latestAnalytics.currentStreakDays} days`);
    setKpi("k-long", `${latestAnalytics.longestStreakDays} days`);
    setKpi(
      "k-active",
      `${latestAnalytics.activeDays}d / ${latestAnalytics.maxDailyCommits} max`
    );
    setKpi("k-dow", latestAnalytics.busiestDayOfWeek);

    if (authorsList) {
      authorsList.innerHTML = latestAnalytics.topAuthors
        .map(
          (a) => `<div class="author-row">
            <strong>${a.author.replace(/</g, "&lt;")}</strong>
            <span>${a.commits} commits (${a.sharePct}%)</span>
          </div>`
        )
        .join("");
    }
  };

  heatmapCanvas.addEventListener("mousemove", (e) => {
    if (!hoverReadout) return;
    const rect = heatmapCanvas.getBoundingClientRect();
    const logicalW = PAD_LEFT + 53 * STEP_PX + 16;
    const scaleX = rect.width > 0 ? logicalW / rect.width : 1;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleX;

    const weekIdx = Math.floor((mx - PAD_LEFT) / STEP_PX);
    const dow = Math.floor((my - PAD_TOP) / STEP_PX);
    if (weekIdx < 0 || weekIdx > 52 || dow < 0 || dow > 6) return;

    const found: HeatmapCell | undefined = latestAnalytics.cells.find(
      (c) => c.weekIndex === weekIdx && c.dayOfWeek === dow
    );
    if (found) {
      hoverReadout.textContent = `${found.dateYmd} · ${found.count} ${found.count === 1 ? "commit" : "commits"} (Quartile L${found.level})`;
    }
  });

  logInput.addEventListener("input", recomputeAndRender);
  paletteSelect?.addEventListener("change", recomputeAndRender);

  fileInput?.addEventListener("change", async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    logInput.value = await f.text();
    recomputeAndRender();
    fileInput.value = "";
  });

  exportSvgBtn?.addEventListener("click", () => {
    const paletteId = (paletteSelect?.value ?? "emerald") as HeatmapPaletteId;
    const svg = exportHeatmapToSvg(latestAnalytics, paletteId);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    a.download = "contributions-heatmap.svg";
    a.click();
  });

  exportPngBtn?.addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = heatmapCanvas.toDataURL("image/png");
    a.download = "contributions-heatmap.png";
    a.click();
  });

  recomputeAndRender();
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  bootstrap();
}
