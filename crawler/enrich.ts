/**
 * 루트를 AI가 영상을 직접 보고 구체화한다.
 *  - 사람이 정리한 루트에 실제로 들른 세부 장소(아파트, 식당 등)를 추가
 *  - 억텐션이 매긴 점수·추천·한 줄 평을 뽑아서 지점에 붙임
 *
 *   npm run enrich              → 아직 안 한 영상 (한 번에 최대 ENRICH_MAX 개, 기본 2)
 *   npm run enrich -- <영상ID>   → 그 영상만 (이미 했어도 다시)
 */
import "./env";
import type { Route, Stop } from "../lib/types";
import { toSec } from "../lib/time";
import { parseChapters } from "./chapters";
import { extractStops } from "./gemini";
import { GEO_VERSION, locateStops, type DraftStop } from "./geocode";
import { listRouteIds, readRoute, writeRoute } from "./store";
import { getVideo } from "./youtube";

/** 구체화 로직 버전. 2 = 평점·추천 추출 추가 */
export const ENRICH_VERSION = 2;
const MAX_PER_RUN = Number(process.env.ENRICH_MAX || 2);

const norm = (s: string) => s.replace(/\s|\(.*?\)/g, "");

/** AI 결과를 버리고 기존 지점을 유지할 때도 평점·추천은 시간·이름이 맞는 지점에 옮겨 붙인다 */
function mergeRatings(stops: Stop[], drafts: DraftStop[]): Stop[] {
  return stops.map((s) => {
    const d = drafts.find(
      (x) =>
        (x.rating !== undefined || x.recommended || x.comment) &&
        (Math.abs(toSec(x.t) - s.sec) <= 90 || norm(x.name).includes(norm(s.name)) || norm(s.name).includes(norm(x.name))),
    );
    return d
      ? { ...s, rating: d.rating, ratingText: d.ratingText, recommended: d.recommended, comment: d.comment, category: d.category ?? s.category }
      : s;
  });
}

async function enrich(route: Route): Promise<boolean> {
  // 사람이 직접 고친 지점이 있으면 지점 목록은 건드리지 않음
  const humanEdited = route.stops.some((s) => s.status === "approved" || s.precision === "manual");

  const video = await getVideo(route.id);
  const chapters = parseChapters(video.description);
  const hints: DraftStop[] = route.stops.map((s) => ({ t: s.t, name: s.name, area: s.area, q: s.q }));

  console.log(`\n▶ ${route.title} (${route.id}) 기존 지점 ${route.stops.length}개`);
  const drafts = await extractStops(video, chapters, hints);
  const rated = drafts.filter((d) => d.rating !== undefined || d.recommended).length;
  const now = new Date().toISOString();

  // 직접 고친 루트이거나 AI가 기존보다 적게 뽑았으면 (영상 분석 실패 등) 지점은 유지하고 평점만 붙임
  if (humanEdited || drafts.length < route.stops.length) {
    console.log(
      humanEdited
        ? "  직접 고친 지점이 있어서 지점 목록은 유지"
        : `  AI 결과 ${drafts.length}개 < 기존 ${route.stops.length}개 → 지점 목록은 유지`,
    );
    writeRoute({
      ...route,
      stops: mergeRatings(route.stops, drafts),
      enrichedAt: now,
      enrichVersion: ENRICH_VERSION,
      updatedAt: now,
    });
    console.log(`  평점·추천 ${rated}곳`);
    return true;
  }

  const stops = await locateStops(drafts);
  writeRoute({
    ...route,
    chapters: chapters.length ? chapters : route.chapters,
    stops,
    enrichedAt: now,
    enrichVersion: ENRICH_VERSION,
    geoVersion: GEO_VERSION,
    updatedAt: now,
  });
  console.log(`  지점 ${route.stops.length}개 → ${stops.length}개, 평점·추천 ${rated}곳`);
  return true;
}

async function main() {
  const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const targets = (only.length ? only : listRouteIds())
    .map((id) => readRoute(id))
    .filter((r): r is Route => !!r && r.stops.length > 0)
    .filter((r) => only.length > 0 || (r.enrichVersion ?? 0) < ENRICH_VERSION)
    // 오래된 영상보다 최근 영상부터
    .sort((a, b) => b.date.localeCompare(a.date));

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
