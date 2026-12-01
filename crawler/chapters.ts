import type { Chapter } from "../lib/types";
import { toSec } from "../lib/time";

/**
 * 유튜브 설명란에서 타임라인(챕터)을 뽑는다.
 *
 * 지원하는 줄 형태:
 *   00:41 [철원] 국도 3호선의 끝
 *   1:02:03 - 제목
 *   [00:41](https://www.youtube.com/watch?v=...&t=41s) [철원] 국도 3호선의 끝   (복사 붙여넣기한 마크다운)
 *
 * `[지역]` 태그가 붙은 챕터 뒤에 오는 챕터들은 다음 태그가 나올 때까지 같은 지역으로 본다.
 */
const LINE = /^\s*\[?((?:\d{1,2}:)?\d{1,2}:\d{2})\]?(?:\([^)]*\))?\s*[-–—:|]?\s*(.+?)\s*$/;
const REGION = /^\[([^\]]{1,20})\]\s*(.*)$/;

export function parseChapters(description: string): Chapter[] {
  const chapters: Chapter[] = [];
  let region: string | undefined;

  for (const raw of description.split(/\r?\n/)) {
    const m = raw.match(LINE);
    if (!m) continue;
    const t = normalizeTime(m[1]);
    let title = m[2].trim();
    const r = title.match(REGION);
    if (r) {
      region = r[1].trim();
      title = r[2].trim() || region;
    }
    chapters.push({ t, sec: toSec(t), title, region });
  }

  // 유튜브 챕터 규칙상 첫 챕터는 00:00 이고 시간이 증가해야 한다. 아니면 타임라인이 아닌 것으로 본다.
  if (chapters.length < 2) return [];
  const increasing = chapters.every((c, i) => i === 0 || c.sec > chapters[i - 1].sec);
  return increasing ? chapters : [];
}

function normalizeTime(t: string): string {
  const parts = t.split(":");
  if (parts.length === 2) return `${parts[0].padStart(2, "0")}:${parts[1]}`;
  return t;
}
