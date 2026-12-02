/**
 * 사람이 정리한 루트(curated)를 AI가 영상을 직접 보고 구체화한다.
 * 예: "춘천교도소" 하나만 있던 영상 → 실제로 들른 아파트 단지들까지 지점으로 추가
 *
 *   npm run enrich              → 아직 안 한 영상 (한 번에 최대 ENRICH_MAX 개, 기본 3)
 *   npm run enrich -- <영상ID>   → 그 영상만 (이미 했어도 다시)
 */
import "./env";
import type { Route } from "../lib/types";
import { parseChapters } from "./chapters";
import { extractStops } from "./gemini";
import { GEO_VERSION, locateStops, type DraftStop } from "./geocode";
import { listRouteIds, readRoute, writeRoute } from "./store";
import { getVideo } from "./youtube";

const MAX_PER_RUN = Number(process.env.ENRICH_MAX || 3);

async function enrich(route: Route): Promise<boolean> {
  // 사람이 직접 고친 지점이 있으면 건드리지 않음
  if (route.stops.some((s) => s.status === "approved" || s.precision === "manual")) {
    console.log(`  ${route.id}: 직접 고친 지점이 있어서 건너뜀`);
    return false;
  }

  const video = await getVideo(route.id);
  const chapters = parseChapters(video.description);
  const hints: DraftStop[] = route.stops.map((s) => ({ t: s.t, name: s.name, area: s.area, q: s.q }));

  console.log(`\n▶ ${route.title} (${route.id}) 기존 지점 ${route.stops.length}개`);
  const drafts = await extractStops(video, chapters, hints);

  // AI가 기존보다 적게 뽑았으면 (영상 분석 실패 등) 기존 루트 유지
  if (drafts.length < route.stops.length) {
    console.log(`  AI 결과 ${drafts.length}개 < 기존 ${route.stops.length}개 → 기존 유지`);
    writeRoute({ ...route, enrichedAt: new Date().toISOString() });
    return true;
  }

  const stops = await locateStops(drafts);
  writeRoute({
    ...route,
    chapters: chapters.length ? chapters : route.chapters,
    stops,
    enrichedAt: new Date().toISOString(),
    geoVersion: GEO_VERSION,
    updatedAt: new Date().toISOString(),
  });
  console.log(`  지점 ${route.stops.length}개 → ${stops.length}개`);
  return true;
}

async function main() {
  const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const targets = (only.length ? only : listRouteIds())
    .map((id) => readRoute(id))
    .filter((r): r is Route => !!r && (only.length > 0 || (r.source === "curated" && !r.enrichedAt)));

  if (!targets.length) {
    console.log("구체화할 영상 없음");
    return;
  }
  console.log(`구체화 대상 ${targets.length}개 중 이번에 ${Math.min(targets.length, MAX_PER_RUN)}개`);

  let done = 0;
  let failed = 0;
  for (const r of targets.slice(0, MAX_PER_RUN)) {
    try {
      if (await enrich(r)) done++;
    } catch (e) {
      failed++;
      console.error(`  ${r.id} 실패 (다음 실행 때 다시):`, String(e).slice(0, failed === 1 ? 1500 : 300));
      if (String(e).includes(" 429:")) break;
    }
  }
  console.log(`\n구체화 완료 ${done}개${failed ? `, 실패 ${failed}개` : ""}`);
  if (failed > 0 && done === 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
