/**
 * data/curated.json (사람이 정리한 영상별 정류지)을 카카오 장소 검색으로 좌표를 붙여서
 * data/routes/<영상ID>.json 으로 만든다.
 *
 *   npm run seed            → 아직 routes 에 없는 영상만
 *   npm run seed -- --force → 전부 다시
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "./env";
import type { Route } from "../lib/types";
import { locateStops, type DraftStop } from "./geocode";
import { routeExists, writeRoute } from "./store";

interface CuratedVideo {
  id: string;
  title: string;
  date: string;
  tags?: string[];
  note?: string;
  stops: DraftStop[];
}

async function main() {
  const force = process.argv.includes("--force");
  const curated = JSON.parse(readFileSync(join(process.cwd(), "data", "curated.json"), "utf8")) as CuratedVideo[];

  let done = 0;
  for (const v of curated) {
    if (!force && routeExists(v.id)) continue;
    console.log(`\n▶ ${v.title} (${v.id})`);
    const stops = await locateStops(v.stops);
    const route: Route = {
      id: v.id,
      title: v.title,
      date: v.date,
      tags: v.tags ?? [],
      thumbnail: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`,
      stops,
      source: "curated",
      updatedAt: new Date().toISOString(),
    };
    writeRoute(route);
    done++;
  }
  console.log(`\n완료: ${done}개 영상 처리. ✓=자동확정 ?=확신 낮음 ~=대략적인 위치 ✗=못 찾음`);
  console.log("검수가 필요한 지점은 npm run dev 후 http://localhost:3000/review 에서 고칠 수 있어요.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
