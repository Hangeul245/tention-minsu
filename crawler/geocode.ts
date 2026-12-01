import type { Access, Stop } from "../lib/types";
import { distanceKm, toSec } from "../lib/time";
import { inArea, searchAddress, searchKeyword, type KakaoPlace } from "./kakao";

/** 좌표를 찾기 전 단계의 정류지 (curated.json 이나 AI 결과) */
export interface DraftStop {
  t: string;
  name: string;
  area?: string;
  q?: string[];
  access?: Access;
  confidence?: number;
  note?: string;
}

/** 이 값보다 확신도가 낮으면 좌표를 찾아도 검수 대기열로 보낸다 */
const AUTO_CONFIDENCE = 0.7;
/** 바로 앞 지점과 이보다 멀면 이상하다고 보고 검수로 보낸다 (km) */
const MAX_JUMP_KM = 250;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cache = new Map<string, KakaoPlace[]>();

async function keyword(query: string): Promise<KakaoPlace[]> {
  if (!cache.has(query)) {
    await sleep(60);
    cache.set(query, await searchKeyword(query));
  }
  return cache.get(query)!;
}

async function findPlace(draft: DraftStop): Promise<KakaoPlace | null> {
  const queries = draft.q?.length ? draft.q : [draft.name];
  const firstArea = draft.area?.split(/\s+/)[0];

  for (const query of queries) {
    const hit = (await keyword(query)).find((d) => inArea(d.address_name, draft.area));
    if (hit) return hit;
    // "용양보" 만으로 안 나오면 "김화읍 용양보" 처럼 지역을 붙여서 한 번 더
    if (firstArea && !query.includes(firstArea)) {
      const hit2 = (await keyword(`${firstArea} ${query}`)).find((d) => inArea(d.address_name, draft.area));
      if (hit2) return hit2;
    }
  }
  return null;
}

/** 장소를 못 찾았을 때 시/군/읍면 중심 좌표로 대신 */
async function findAreaCenter(area: string): Promise<{ lat: number; lng: number; address: string } | null> {
  const tokens = area.split(/\s+/).filter(Boolean);
  const tries = [area, [...tokens].reverse().join(" ")];
  for (const q of tries) {
    const docs = await searchAddress(q);
    if (docs[0]) return { lat: +docs[0].y, lng: +docs[0].x, address: docs[0].address_name };
  }
  // 주소 검색에 안 걸리면 (예: "토성면") 키워드 검색 첫 결과
  const kw = await keyword(area);
  if (kw[0]) return { lat: +kw[0].y, lng: +kw[0].x, address: kw[0].address_name };
  return null;
}

export async function locateStops(drafts: DraftStop[]): Promise<Stop[]> {
  const out: Stop[] = [];
  let prev: { lat: number; lng: number } | null = null;

  for (const d of drafts) {
    const base: Stop = {
      t: d.t,
      sec: toSec(d.t),
      name: d.name,
      area: d.area,
      q: d.q,
      access: d.access ?? "unknown",
      confidence: d.confidence,
      note: d.note,
      precision: "none",
      status: "review",
    };

    const place = await findPlace(d);
    if (place) {
      base.lat = +place.y;
      base.lng = +place.x;
      base.placeName = place.place_name;
      base.address = place.road_address_name || place.address_name;
      base.placeUrl = place.place_url;
      base.precision = "place";
      base.status = d.confidence === undefined || d.confidence >= AUTO_CONFIDENCE ? "auto" : "review";
    } else if (d.area) {
      const c = await findAreaCenter(d.area);
      if (c) {
        base.lat = c.lat;
        base.lng = c.lng;
        base.address = c.address;
        base.precision = "area";
        base.status = "review";
      }
    }

    if (base.lat !== undefined && base.lng !== undefined) {
      const here = { lat: base.lat, lng: base.lng };
      if (prev && distanceKm(prev, here) > MAX_JUMP_KM) {
        base.status = "review";
        base.note = [base.note, `앞 지점과 ${Math.round(distanceKm(prev, here))}km 떨어져 있음`]
          .filter(Boolean)
          .join(" / ");
      }
      prev = here;
    }

    const mark = base.precision === "place" ? (base.status === "auto" ? "✓" : "?") : base.precision === "area" ? "~" : "✗";
    console.log(`  ${mark} ${d.t} ${d.name}  →  ${base.placeName ?? base.address ?? "못 찾음"}`);
    out.push(base);
  }
  return out;
}
