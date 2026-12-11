/**
 * AI 자동 검수: 사람이 확인하던 "검수 필요" 지점을 AI가 대신 확인한다.
 *
 * 지점마다
 *  1. 카카오에서 그 근처(반경 20km) 장소 후보를 여러 검색어로 모은다
 *  2. Gemini 에게 영상의 해당 구간 + 앞뒤 지점 + 후보 목록을 보여주고 맞는 후보를 고르게 한다
 *  3. 못 고르면 AI가 새 검색어를 제안 → 한 번 더 찾아서 다시 고르게 한다
 *  4. 그래도 없으면 "대략적인 위치(지역 중심)"로 확정한다
 * 결과는 모두 자동 확정(auto) 처리되고, aiChecked 가 찍혀서 다시 검수하지 않는다.
 *
 *   npm run verify            → 검수 필요 지점 (한 번에 최대 VERIFY_MAX 개, 기본 20)
 *   npm run verify -- <영상ID> → 그 영상만
 */
import "./env";
import type { Route, Stop } from "../lib/types";
import { distanceKm } from "../lib/time";
import { generateJson } from "./gemini";
import { groqJson, hasGroq } from "./groq";
import { searchKeyword, type KakaoPlace } from "./kakao";
import { listRouteIds, readRoute, writeRoute } from "./store";

const MAX_PER_RUN = Number(process.env.VERIFY_MAX || 20);
/** 이 확신도 이상이면 AI가 고른 후보를 채택 */
const ACCEPT = 0.6;
/** 기준점에서 이보다 먼 후보는 버림 (km) */
const MAX_CANDIDATE_KM = 60;
/** 영상 구간을 같이 보여줄지 (false 면 글만으로 판단, 한도 절약) */
const WITH_VIDEO = process.env.VERIFY_WITH_VIDEO !== "false";

interface Candidate extends KakaoPlace {
  km?: number;
}

interface Verdict {
  choice: number;
  confidence: number;
  isAreaLevel: boolean;
  newQueries: string[];
  reason: string;
}

const verdictSchema = {
  type: "OBJECT",
  properties: {
    choice: { type: "INTEGER", description: "맞는 후보 번호. 맞는 게 없으면 -1" },
    confidence: { type: "NUMBER", description: "0~1" },
    isAreaLevel: {
      type: "BOOLEAN",
      description: "이 지점이 특정 장소가 아니라 동네·시군 전체를 가리키면 true (예: '김포', '충남 논산')",
    },
    newQueries: {
      type: "ARRAY",
      items: { type: "STRING" },
      description: "choice 가 -1 일 때, 카카오맵에서 다시 찾아볼 검색어 최대 3개",
    },
    reason: { type: "STRING", description: "판단 근거 한 문장" },
  },
  required: ["choice", "confidence", "isAreaLevel", "newQueries", "reason"],
};

const located = (s?: Stop) => (s && s.lat !== undefined && s.lng !== undefined ? { lat: s.lat, lng: s.lng } : null);

/** 후보를 찾을 기준 좌표: 지역 중심이면 그 좌표, 장소가 이상하면 앞/뒤 지점 */
function anchorOf(stops: Stop[], i: number) {
  const s = stops[i];
  const suspicious = s.precision === "place" && (s.note ?? "").includes("km 떨어져");
  if (!suspicious && located(s)) return located(s)!;
  for (let d = 1; d < stops.length; d++) {
    const near = located(stops[i - d]) ?? located(stops[i + d]);
    if (near) return near;
  }
  return located(s);
}

function baseQueries(s: Stop): string[] {
  const areaWords = (s.area ?? "").split(/\s+/).filter(Boolean);
  const stripped = areaWords.reduce((n, w) => n.replace(w.replace(/[시군구읍면]$/, ""), ""), s.name).trim();
  return [...new Set([...(s.q ?? []), s.name, stripped].filter((q) => q && q.length >= 2))].slice(0, 4);
}

async function collect(queries: string[], anchor: { lat: number; lng: number } | null): Promise<Candidate[]> {
  const seen = new Map<string, Candidate>();
  for (const q of queries) {
    const docs = await searchKeyword(q, anchor ? { ...anchor, radiusM: 20000 } : undefined).catch(() => []);
    for (const d of docs) {
      const key = d.place_url || `${d.place_name}|${d.address_name}`;
      const km = anchor ? distanceKm(anchor, { lat: +d.y, lng: +d.x }) : undefined;
      if (km !== undefined && km > MAX_CANDIDATE_KM) continue;
      if (!seen.has(key)) seen.set(key, { ...d, km });
    }
  }
  return [...seen.values()].slice(0, 12);
}

function prompt(route: Route, i: number, cands: Candidate[], withVideo: boolean): string {
  const s = route.stops[i];
  const prev = route.stops[i - 1];
  const next = route.stops[i + 1];
  const chapter = [...(route.chapters ?? [])].reverse().find((c) => c.sec <= s.sec);
  const fmt = (x?: Stop) => (x ? `${x.name} (${x.placeName ?? x.address ?? "위치 미정"})` : "없음");
  const list = cands.length
    ? cands
        .map(
          (c, k) =>
            `${k}. ${c.place_name} | ${c.category_name || "분류 없음"} | ${c.road_address_name || c.address_name}` +
            (c.km !== undefined ? ` | 기준점에서 ${c.km.toFixed(1)}km` : ""),
        )
        .join("\n")
    : "(후보 없음)";

  return `드라이브 유튜버 '억텐션' 영상 속 지점의 실제 위치를 확인하는 중이야.
${withVideo ? "첨부한 영상 구간(이 지점이 나오는 장면)의 말과 화면(표지판, 간판, 이정표, 내비 화면)을 근거로 삼아." : ""}

[영상] ${route.title}
[챕터] ${chapter ? `${chapter.region ? `[${chapter.region}] ` : ""}${chapter.title}` : "없음"}
[확인할 지점] ${s.t} "${s.name}" / 지역: ${s.area ?? "모름"}${s.note ? ` / 메모: ${s.note}` : ""}
[바로 앞 지점] ${fmt(prev)}
[바로 다음 지점] ${fmt(next)}

[카카오맵 후보]
${list}

규칙:
- 영상에서 실제로 간 곳과 같은 장소인 후보만 골라. 이름만 비슷하고 다른 곳이면 고르지 마.
- 도로 끝, 고개, 이름 없는 길처럼 정확히 맞는 후보가 없으면 -1.
- "김포", "충남 논산"처럼 지점 자체가 동네·시군 전체를 뜻하면 isAreaLevel=true, choice=-1.
- 확실하지 않으면 confidence 를 낮게.`;
}

const VERDICT_SHAPE =
  '{"choice": 맞는 후보 번호(없으면 -1), "confidence": 0~1, "isAreaLevel": true/false, "newQueries": [검색어 최대 3개], "reason": "근거 한 문장"}';

/** 글만 보고 판단: Groq 가 있으면 Groq(무료 한도 넉넉), 없으면 Gemini */
async function askText(route: Route, i: number, cands: Candidate[]): Promise<Verdict> {
  const text = prompt(route, i, cands, false);
  if (hasGroq()) {
    try {
      return normalize(await groqJson<Verdict>(text, VERDICT_SHAPE));
    } catch (e) {
      console.log(`    Groq 실패 → Gemini 로 (${String(e).slice(0, 120)})`);
    }
  }
  return normalize(await generateJson<Verdict>([{ text }], verdictSchema));
}

/** 영상 구간까지 보여주고 판단 (Gemini 만 가능) */
async function askVideo(route: Route, i: number, cands: Candidate[]): Promise<Verdict> {
  const s = route.stops[i];
  const clip = {
    fileData: { fileUri: `https://www.youtube.com/watch?v=${route.id}` },
    videoMetadata: { startOffset: `${s.sec}s`, endOffset: `${s.sec + 90}s` },
  };
  return normalize(await generateJson<Verdict>([clip, { text: prompt(route, i, cands, true) }], verdictSchema, true));
}

function normalize(v: Partial<Verdict>): Verdict {
  return {
    choice: Number.isInteger(v.choice) ? (v.choice as number) : -1,
    confidence: typeof v.confidence === "number" ? v.confidence : 0,
    isAreaLevel: !!v.isAreaLevel,
    newQueries: Array.isArray(v.newQueries) ? v.newQueries.filter((q) => typeof q === "string") : [],
    reason: typeof v.reason === "string" ? v.reason : "",
  };
}

const settled = (v: Verdict) => v.isAreaLevel || (v.choice >= 0 && v.confidence >= ACCEPT);

async function verifyStop(route: Route, i: number): Promise<void> {
  const s = route.stops[i];
  const anchor = anchorOf(route.stops, i);
  let cands = await collect(baseQueries(s), anchor);

  // 1) 글로 먼저 판단 (한도 부담 적음)
  let v = await askText(route, i, cands);

  // 2) 못 골랐으면 AI가 제안한 검색어로 후보를 다시 모아서 한 번 더
  if (!settled(v) && v.newQueries.length) {
    const more = await collect(v.newQueries.slice(0, 3), anchor);
    if (more.length) {
      const v2 = await askText(route, i, more);
      if (settled(v2) || v2.confidence > v.confidence) {
        cands = more;
        v = v2;
      }
    }
  }

  // 3) 그래도 애매하면 그 장면 영상을 Gemini 에게 보여줌 (한도를 많이 써서 마지막에)
  if (!settled(v) && WITH_VIDEO && cands.length) {
    try {
      const vv = await askVideo(route, i, cands);
      if (settled(vv) || vv.confidence > v.confidence) v = vv;
    } catch (e) {
      if (String(e).includes(" 429:")) throw e;
      console.log(`    영상 구간 분석 실패 → 글 판단 결과 사용 (${String(e).slice(0, 120)})`);
    }
  }

  const now = new Date().toISOString();
  const pick = v.choice >= 0 ? cands[v.choice] : undefined;

  if (pick && v.confidence >= ACCEPT) {
    route.stops[i] = {
      ...s,
      lat: +pick.y,
      lng: +pick.x,
      placeName: pick.place_name,
      address: pick.road_address_name || pick.address_name,
      placeUrl: pick.place_url,
      kakaoCategory: pick.category_name || undefined,
      precision: "place",
      status: "auto",
      confidence: v.confidence,
      note: `AI 검수: ${v.reason}`,
      aiChecked: now,
    };
    console.log(`  ✓ ${s.t} ${s.name} → ${pick.place_name} (${v.confidence.toFixed(2)})`);
  } else {
    // 정확한 장소를 못 찾음 → 지금 위치(지역 중심)를 대략적인 위치로 확정
    route.stops[i] = {
      ...s,
      precision: s.precision === "none" ? "none" : s.precision === "place" ? "place" : "area",
      areaLevel: v.isAreaLevel || undefined,
      status: "auto",
      note: `AI 검수: ${v.isAreaLevel ? "지역 단위 지점" : "정확한 장소 못 찾음"} - ${v.reason}`,
      aiChecked: now,
    };
    console.log(`  ~ ${s.t} ${s.name} → ${v.isAreaLevel ? "지역 단위로 확정" : "대략적인 위치로 확정"}`);
  }
}

async function main() {
  const only = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const ids = only.length ? only : listRouteIds();
  let done = 0;
  let failed = 0;

  outer: for (const id of ids) {
    const route = readRoute(id);
    if (!route) continue;
    const targets = route.stops
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => s.status === "review" && !s.aiChecked && s.precision !== "manual");
    if (!targets.length) continue;

    console.log(`\n▶ ${route.title} (${id}) 검수 ${targets.length}개`);
    for (const { i } of targets) {
      if (done >= MAX_PER_RUN) {
        writeRoute({ ...route, updatedAt: new Date().toISOString() });
        console.log(`\n이번 실행 한도(${MAX_PER_RUN}개) 도달. 나머지는 다음 실행 때 이어서 해요.`);
        break outer;
      }
      try {
        await verifyStop(route, i);
        done++;
      } catch (e) {
        failed++;
        console.error(`  ✗ ${route.stops[i].name} 검수 실패 (다음 실행 때 다시):`, String(e).slice(0, failed === 1 ? 1500 : 300));
        if (String(e).includes(" 429:")) {
          writeRoute({ ...route, updatedAt: new Date().toISOString() });
          console.log("무료 한도 초과로 이번 실행은 여기까지.");
          break outer;
        }
      }
    }
    writeRoute({ ...route, updatedAt: new Date().toISOString() });
  }

  console.log(`\n검수 완료 ${done}개${failed ? `, 실패 ${failed}개` : ""}`);
  // 하나도 못 하고 전부 실패했으면 Actions 에 빨간불이 뜨게 (조용히 실패하지 않도록)
  if (failed > 0 && done === 0) {
    console.error("검수가 전부 실패했어요. 위 에러 메시지를 확인하세요.");
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
