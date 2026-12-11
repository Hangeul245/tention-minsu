import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Route } from "./types";
import { categoryOf, type Category } from "./category";

const DIR = join(process.cwd(), "data", "routes");

export function getAllRoutes(): Route[] {
  if (!existsSync(DIR)) return [];
  return readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(DIR, f), "utf8")) as Route)
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function getRoute(id: string): Route | null {
  const p = join(DIR, `${id}.json`);
  if (!/^[\w-]{11}$/.test(id) || !existsSync(p)) return null;
  return JSON.parse(readFileSync(p, "utf8")) as Route;
}

export interface Place {
  routeId: string;
  routeTitle: string;
  routeDate: string;
  index: number; // 루트 안에서 몇 번째 지점인지 (1부터)
  t: string;
  sec: number;
  name: string;
  placeName?: string;
  address?: string;
  lat: number;
  lng: number;
  rating?: number;
  ratingText?: string;
  recommended?: boolean;
  comment?: string;
  approx: boolean;
  category: Category;
  pick: boolean;
}

/** 추천 기준: 억텐션이 직접 추천했거나 5점 만점에 4점 이상 */
export const isPick = (s: { recommended?: boolean; rating?: number }) => !!s.recommended || (s.rating ?? 0) >= 4;

/** 모든 영상의 좌표 있는 지점 (추천 → 점수 → 최신 영상 순) */
export function getPlaces(): Place[] {
  return getAllRoutes()
    .flatMap((r) =>
      r.stops.flatMap((s, i) =>
        s.lat !== undefined && s.lng !== undefined
          ? [
              {
                routeId: r.id,
                routeTitle: r.title,
                routeDate: r.date,
                index: i + 1,
                t: s.t,
                sec: s.sec,
                name: s.name,
                placeName: s.placeName,
                address: s.address,
                lat: s.lat,
                lng: s.lng,
                rating: s.rating,
                ratingText: s.ratingText,
                recommended: s.recommended,
                comment: s.comment,
                approx: s.precision === "area" && !s.areaLevel,
                category: categoryOf(s),
                pick: isPick(s),
              },
            ]
          : [],
      ),
    )
    .sort(
      (a, b) =>
        Number(b.pick) - Number(a.pick) ||
        Number(!!b.recommended) - Number(!!a.recommended) ||
        (b.rating ?? 0) - (a.rating ?? 0) ||
        b.routeDate.localeCompare(a.routeDate) ||
        a.index - b.index,
    );
}

export const getPicks = (): Place[] => getPlaces().filter((p) => p.pick);
