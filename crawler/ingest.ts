/**
 * 영상 하나를 처리한다: 유튜브 정보 → 타임라인 파싱 → Gemini 장소 추출 → 카카오 좌표 → data/routes 저장
 *
 *   npm run ingest -- 3nClvwspDX4
 *   npm run ingest -- https://www.youtube.com/watch?v=3nClvwspDX4
 *   npm run ingest -- 3nClvwspDX4 --force   (이미 있어도 다시)
 */
import "./env";
import type { Route } from "../lib/types";
import { parseChapters } from "./chapters";
import { extractStops } from "./gemini";
import { GEO_VERSION, locateStops } from "./geocode";
import { markSkipped, readRoute, writeRoute } from "./store";
import { getVideo } from "./youtube";

/** 이보다 짧은 영상(쇼츠 등)은 건너뜀 */
const MIN_DURATION_SEC = 180;

export function parseVideoId(input: string): string {
  const m = input.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/);
  return m ? m[1] : input.trim();
}

export async function ingest(id: string, force = false): Promise<"done" | "skipped" | "short" | "exists"> {
  const existing = readRoute(id);
  if (existing && !force) return "exists";
  // 사람이 승인한 지점이 있는 루트는 덮어쓰지 않도록 보호
  if (existing?.stops.some((s) => s.status === "approved" || s.precision === "manual") && force) {
    console.log(`  ${id} 는 검수 완료된 지점이 있어서 덮어쓰지 않아요. 지우고 싶으면 data/routes/${id}.json 을 직접 삭제하세요.`);
    return "exists";
  }

  const video = await getVideo(id);
  console.log(`\n▶ ${video.title} (${id})`);

  if (video.durationSec < MIN_DURATION_SEC) {
    markSkipped(id, "짧은 영상(쇼츠)");
    console.log("  짧은 영상이라 건너뜀");
    return "short";
  }

  const chapters = parseChapters(video.description);
  console.log(`  타임라인 ${chapters.length}개 챕터`);

  const drafts = await extractStops(video, chapters);
  if (drafts.length === 0) {
    markSkipped(id, "방문 장소 없음");
    console.log("  방문 장소를 찾지 못해서 건너뜀");
    return "skipped";
  }

  const stops = await locateStops(drafts);
  const route: Route = {
    id,
    title: video.title,
    date: video.publishedAt.slice(0, 10),
    tags: [...new Set(chapters.map((c) => c.region).filter((r): r is string => !!r))],
    thumbnail: video.thumbnail ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    chapters,
    stops,
    source: "ai",
    updatedAt: new Date().toISOString(),
    geoVersion: GEO_VERSION,
    // 새 영상은 처음 뽑을 때부터 평점·추천까지 같이 뽑으므로 구체화가 따로 필요 없음
    enrichVersion: 2,
  };
  writeRoute(route);
  const review = stops.filter((s) => s.status === "review").length;
  console.log(`  저장 완료: 지점 ${stops.length}개 (검수 필요 ${review}개)`);
  return "done";
}

// 직접 실행했을 때만 (check-new 에서 import 할 때는 실행 안 함)
if (process.argv[1]?.replace(/\\/g, "/").endsWith("crawler/ingest.ts")) {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const ids = args.filter((a) => !a.startsWith("--")).map(parseVideoId);
  if (!ids.length) {
    console.log("사용법: npm run ingest -- <영상ID 또는 URL> [--force]");
    process.exit(1);
  }
  (async () => {
    for (const id of ids) {
      const r = await ingest(id, force);
      if (r === "exists") console.log(`${id} 는 이미 처리됐어요. 다시 하려면 --force`);
    }
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
