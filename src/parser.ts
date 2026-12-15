import type { CommitRecord } from "./types";

function toUtcYmd(ms: number): { dateYmd: string; hourUtc: number; dayOfWeekUtc: number } {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return {
    dateYmd: `${y}-${m}-${day}`,
    hourUtc: d.getUTCHours(),
    dayOfWeekUtc: d.getUTCDay(),
  };
}

/**
 * Universal Git commit stream parser supporting:
 * 1. Pipe-delimited `git log --pretty=format:"%H|%an|%aI"` or `"%H|%an|%at"`
 * 2. Default `git log` blocks (`commit <sha>` + `Author:` + `Date:`)
 * 3. Plain list of ISO-8601 timestamps or `YYYY-MM-DD` lines
 * 4. JSON array of `{ date, author?, hash? }` or `{ dateYmd, count }` aggregates
 */
export function parseCommitInput(rawInput: string): CommitRecord[] {
  const trimmed = rawInput.trim();
  if (!trimmed) return [];

  // 1. JSON array format
  if (trimmed.startsWith("[")) {
    const parsed = JSON.parse(trimmed) as Array<Record<string, unknown>>;
    if (!Array.isArray(parsed)) throw new Error("Expected JSON array of commit objects");
    const out: CommitRecord[] = [];
    let seq = 1;
    for (const item of parsed) {
      const dateStr = String(item.date ?? item.dateYmd ?? item.created_at ?? "");
      const ms = Date.parse(dateStr);
      if (!Number.isFinite(ms)) continue;
      const count = typeof item.count === "number" ? Math.max(1, Math.min(500, item.count)) : 1;
      const author = String(item.author ?? "Author").trim() || "Author";
      const meta = toUtcYmd(ms);
      for (let c = 0; c < count; c++) {
        out.push({
          hash: String(item.hash ?? `json_${seq++}`),
          author,
          timestampMs: ms,
          ...meta,
        });
      }
    }
    return out;
  }

  const lines = trimmed.replace(/\r\n/g, "\n").split("\n");
  const records: CommitRecord[] = [];

  // 2. Standard multi-line `git log` output detection
  if (lines.some((l) => /^commit\s+[0-9a-f]{7,40}/i.test(l))) {
    let currHash = "";
    let currAuthor = "Author";

    for (const line of lines) {
      const cm = /^commit\s+([0-9a-f]{7,40})/i.exec(line);
      if (cm) {
        currHash = cm[1]!;
        continue;
      }
      const am = /^Author:\s*(.+?)(?:<[^>]+>)?$/i.exec(line);
      if (am) {
        currAuthor = am[1]!.trim() || "Author";
        continue;
      }
      const dm = /^Date:\s*(.+)$/i.exec(line);
      if (dm) {
        const ms = Date.parse(dm[1]!.trim());
        if (Number.isFinite(ms)) {
          records.push({
            hash: currHash || `commit_${records.length + 1}`,
            author: currAuthor,
            timestampMs: ms,
            ...toUtcYmd(ms),
          });
        }
      }
    }
    return records;
  }

  // 3. Pipe-delimited `hash|author|date` or `author|date` or bare ISO date per line
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (!line || line.startsWith("#")) continue;

    const parts = line.split("|").map((p) => p.trim());
    let hash = `c_${i + 1}`;
    let author = "Developer";
    let dateRaw = line;

    if (parts.length >= 3) {
      hash = parts[0] || hash;
      author = parts[1] || author;
      dateRaw = parts[2]!;
    } else if (parts.length === 2) {
      author = parts[0] || author;
      dateRaw = parts[1]!;
    }

    let ms: number;
    if (/^\d{9,10}$/.test(dateRaw)) {
      ms = Number.parseInt(dateRaw, 10) * 1000;
    } else if (/^\d{12,14}$/.test(dateRaw)) {
      ms = Number.parseInt(dateRaw, 10);
    } else {
      ms = Date.parse(dateRaw);
    }

    if (Number.isFinite(ms)) {
      records.push({
        hash,
        author,
        timestampMs: ms,
        ...toUtcYmd(ms),
      });
    }
  }

  return records;
}
