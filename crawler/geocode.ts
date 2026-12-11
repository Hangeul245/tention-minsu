import type { Access, Stop } from "../lib/types";
import { inferCategory, type Category } from "../lib/category";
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
  rating?: number;
  ratingText?: string;
  recommended?: boolean;
  comment?: string;
  category?: Category;
}

/** 이 값보다 확신도가 낮으면 좌표를 찾아도 검수 대기열로 보낸다 */
const AUTO_CONFIDENCE = 0.7;
/** 바로 앞 지점과 이보다 멀면 이상하다고 보고 검수로 보낸다 (km) */
const MAX_JUMP_KM = 250;

/** 좌표 찾기 로직 버전 (바꾸면 seed 가 curated 루트를 다시 계산함) */
export const GEO_VERSION = 2;

const PROVINCES = new Set([
  "서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기", "강원",
  "충북", "충남", "전북", "전남", "경북", "경남", "제주",
]);

/**
 * "김포", "충남 논산", "광주 광산구"처럼 이름이 전부 지역명이면 true.
 * 이런 지점을 키워드로 검색하면 김포공항, 논산선샤인랜드 같은 엉뚱한 장소가 잡히므로
 * 지역 중심 좌표를 써야 한다.
 */
export function isAreaOnly(d: DraftStop): boolean {
  if (d.q?.length) return false;
  const area = d.area ?? "";
  const stems = area.split(/\s+/).map((a) => a.replace(/(특별시|광역시|특별자치시|특별자치도|시|군|구|읍|면)$/, ""));
  return d.name
    .split(/\s+/)
    .filter(Boolean)
    .every(
      (t) =>
        PROVINCES.has(t.replace(/도$/, "")) ||
        stems.some((st) => st && (t === st || t.startsWith(st))) ||
        /^[가-힣]{1,4}(시|군|구|읍|면)$/.test(t),
    );
}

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
      rating: d.rating,
      ratingText: d.ratingText,
      recommended: d.recommended,
      comment: d.comment,
      category: d.category,
      precision: "none",
      status: "review",
    };

    const areaOnly = isAreaOnly(d);
    const place = areaOnly ? null : await findPlace(d);
    if (areaOnly && d.area) {
      const c = await findAreaCenter(d.area);
      if (c) {
        base.lat = c.lat;
        base.lng = c.lng;
        base.address = c.address;
        base.precision = "area";
        base.areaLevel = true;
        base.status = "auto"; // 지역 단위 지점은 지역 중심이 정답이라 검수 불필요
      }
    } else if (place) {
      base.lat = +place.y;
      base.lng = +place.x;
      base.placeName = place.place_name;
      base.address = place.road_address_name || place.address_name;
      base.placeUrl = place.place_url;
      base.kakaoCategory = place.category_name || undefined;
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

    const mark = base.areaLevel ? "□" : base.precision === "place" ? (base.status === "auto" ? "✓" : "?") : base.precision === "area" ? "~" : "✗";
    console.log(`  ${mark} ${d.t} ${d.name}  →  ${base.placeName ?? base.address ?? "못 찾음"}`);
    if (!base.category) base.category = inferCategory(base);
    out.push(base);
  }
  return out;
}
