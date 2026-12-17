import { chunk, kakaoRouteUrl, naverRouteUrl, type Point } from "./links";

export type LL = [number, number];
export type Dir = 1 | -1;

export interface RoadMeta {
  ref: string;
  name: string;
  km: number;
  a: string | null;
  b: string | null;
  aPt: LL;
  bPt: LL;
}

export interface RoadData extends RoadMeta {
  ab: number[];
  abGaps: number[];
  ba: number[];
  baGaps: number[];
}

interface Line {
  pts: LL[];
  cum: number[];
  gaps: Set<number>;
  len: number;
}

export interface Leg {
  ref: string;
  dir: Dir;
  km: number;
  pts: LL[];
  gaps: number[];
  /** 다음 국도로 갈아타는 지점 (마지막 국도면 없음) */
  switchAt?: LL;
}

export interface Plan {
  legs: Leg[];
  km: number;
  waypoints: Point[];
  segments: { from: number; to: number; kakao: string; naver: string }[];
  start?: { name: string; lat: number; lng: number };
}

export type PlanError =
  | { kind: "noMeet"; from: string; to: string }
  | { kind: "noMeetDir"; from: string; to: string; toward: string }
  | { kind: "missing"; ref: string };

export interface PlanInput {
  refs: string[];
  roads: Record<string, RoadData>;
  mode: "auto" | "manual" | "start";
  /** 국도별 방향 (manual: 전부, auto/start: 마지막만 쓰고 나머지는 무시) */
  dirs: (Dir | null)[];
  start?: { name: string; lat: number; lng: number };
  spacingKm: number;
  appname: string;
}

const MEET_KM = 0.2;
const CLUSTER_KM = 1;

export function km(a: LL, b: LL): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function toLine(flat: number[], gaps: number[]): Line {
  const pts: LL[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + km(pts[i - 1], pts[i]));
  return { pts, cum, gaps: new Set(gaps), len: cum[cum.length - 1] };
}

const cache = new WeakMap<RoadData, { ab: Line; ba: Line }>();
function lines(r: RoadData) {
  let c = cache.get(r);
  if (!c) {
    c = { ab: toLine(r.ab, r.abGaps), ba: toLine(r.ba, r.baGaps) };
    cache.set(r, c);
  }
  return c;
}

/** 위경도를 평면(km)으로 근사 */
const KX = 111.32 * Math.cos((36.5 * Math.PI) / 180);
const KY = 110.57;
const xy = (p: LL) => [p[1] * KX, p[0] * KY];

function pointAt(line: Line, s: number): LL {
  if (s <= 0) return line.pts[0];
  if (s >= line.len) return line.pts[line.pts.length - 1];
  let lo = 0;
  let hi = line.cum.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (line.cum[m] <= s) lo = m;
    else hi = m;
  }
  const seg = line.cum[hi] - line.cum[lo] || 1;
  const t = (s - line.cum[lo]) / seg;
  const a = line.pts[lo];
  const b = line.pts[hi];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** 선 위에서 p와 가장 가까운 위치 (출발점부터 km) */
function project(line: Line, p: LL): { s: number; d: number } {
  const [px, py] = xy(p);
  let best = { s: 0, d: Infinity };
  for (let i = 0; i + 1 < line.pts.length; i++) {
    const [x1, y1] = xy(line.pts[i]);
    const [x2, y2] = xy(line.pts[i + 1]);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / L)) : 0;
    const d = Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    if (d < best.d) best = { s: line.cum[i] + (line.cum[i + 1] - line.cum[i]) * t, d };
  }
  return best;
}

function segDist(a1: number[], a2: number[], b1: number[], b2: number[]): { d: number; t: number } {
  const cross = (o: number[], p: number[], q: number[]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const d1 = cross(b1, b2, a1);
  const d2 = cross(b1, b2, a2);
  const d3 = cross(a1, a2, b1);
  const d4 = cross(a1, a2, b2);
  if (d1 * d2 < 0 && d3 * d4 < 0) return { d: 0, t: d1 / (d1 - d2) };
  const ptSeg = (p: number[], s1: number[], s2: number[]) => {
    const dx = s2[0] - s1[0];
    const dy = s2[1] - s1[1];
    const L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - s1[0]) * dx + (p[1] - s1[1]) * dy) / L)) : 0;
    return { d: Math.hypot(p[0] - (s1[0] + t * dx), p[1] - (s1[1] + t * dy)), t };
  };
  const c = [
    { d: ptSeg(a1, b1, b2).d, t: 0 },
    { d: ptSeg(a2, b1, b2).d, t: 1 },
    { d: ptSeg(b1, a1, a2).d, t: ptSeg(b1, a1, a2).t },
    { d: ptSeg(b2, a1, a2).d, t: ptSeg(b2, a1, a2).t },
  ];
  return c.reduce((m, x) => (x.d < m.d ? x : m));
}

/** A 선이 B 선과 만나는 구간들 (A 위의 km 범위) */
export function meetings(A: Line, B: Line): { from: number; to: number }[] {
  const cell = 1;
  const grid = new Map<string, number[]>();
  const bxy = B.pts.map(xy);
  for (let j = 0; j + 1 < bxy.length; j++) {
    const minX = Math.floor(Math.min(bxy[j][0], bxy[j + 1][0]) / cell);
    const maxX = Math.floor(Math.max(bxy[j][0], bxy[j + 1][0]) / cell);
    const minY = Math.floor(Math.min(bxy[j][1], bxy[j + 1][1]) / cell);
    const maxY = Math.floor(Math.max(bxy[j][1], bxy[j + 1][1]) / cell);
    for (let x = minX; x <= maxX; x++)
      for (let y = minY; y <= maxY; y++) {
        const k = `${x}:${y}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k)!.push(j);
      }
  }
  const hits: number[] = [];
  const axy = A.pts.map(xy);
  for (let i = 0; i + 1 < axy.length; i++) {
    if (A.gaps.has(i)) continue;
    const minX = Math.floor((Math.min(axy[i][0], axy[i + 1][0]) - MEET_KM) / cell);
    const maxX = Math.floor((Math.max(axy[i][0], axy[i + 1][0]) + MEET_KM) / cell);
    const minY = Math.floor((Math.min(axy[i][1], axy[i + 1][1]) - MEET_KM) / cell);
    const maxY = Math.floor((Math.max(axy[i][1], axy[i + 1][1]) + MEET_KM) / cell);
    const seen = new Set<number>();
    let best: { d: number; t: number } | null = null;
    for (let x = minX; x <= maxX; x++)
      for (let y = minY; y <= maxY; y++)
        for (const j of grid.get(`${x}:${y}`) ?? []) {
          if (seen.has(j) || B.gaps.has(j)) continue;
          seen.add(j);
          const r = segDist(axy[i], axy[i + 1], bxy[j], bxy[j + 1]);
          if (r.d <= MEET_KM && (!best || r.d < best.d)) best = r;
        }
    if (best) hits.push(A.cum[i] + (A.cum[i + 1] - A.cum[i]) * best.t);
  }
  hits.sort((x, y) => x - y);
  const out: { from: number; to: number }[] = [];
  for (const h of hits) {
    const last = out[out.length - 1];
    if (last && h - last.to <= CLUSTER_KM) last.to = h;
    else out.push({ from: h, to: h });
  }
  return out;
}

/** 방향 이름: dir 1 = a→b */
export function dirLabel(r: RoadMeta, dir: Dir): string {
  const name = dir === 1 ? r.b : r.a;
  if (name) return `${name} 방향`;
  const [from, to] = dir === 1 ? [r.aPt, r.bPt] : [r.bPt, r.aPt];
  const dLat = to[0] - from[0];
  const dLng = (to[1] - from[1]) * Math.cos((from[0] * Math.PI) / 180);
  if (Math.abs(dLat) >= Math.abs(dLng)) return dLat > 0 ? "북쪽으로" : "남쪽으로";
  return dLng > 0 ? "동쪽으로" : "서쪽으로";
}

/** 방향선(ab 또는 ba)에서 두 점 사이를 잘라낸다 */
function slice(line: Line, from: LL, to: LL): { pts: LL[]; gaps: number[]; km: number } {
  let s1 = project(line, from).s;
  let s2 = project(line, to).s;
  if (s2 < s1) [s1, s2] = [s2, s1];
  const pts: LL[] = [pointAt(line, s1)];
  const gaps: number[] = [];
  for (let i = 0; i < line.pts.length; i++) {
    if (line.cum[i] <= s1) continue;
    if (line.cum[i] >= s2) break;
    if (line.gaps.has(i - 1)) gaps.push(pts.length - 1);
    pts.push(line.pts[i]);
  }
  const lastIdx = line.cum.findIndex((c) => c >= s2);
  if (lastIdx > 0 && line.gaps.has(lastIdx - 1)) gaps.push(pts.length - 1);
  pts.push(pointAt(line, s2));
  return { pts, gaps, km: s2 - s1 };
}

export function plan(input: PlanInput): Plan | PlanError {
  const { refs, roads, mode, dirs, start, spacingKm, appname } = input;
  for (const r of refs) if (!roads[r]) return { kind: "missing", ref: r };

  const legs: Leg[] = [];
  let entry: number | undefined;

  if (mode === "start" && start) entry = project(lines(roads[refs[0]]).ab, [start.lat, start.lng]).s;

  for (let i = 0; i < refs.length; i++) {
    const road = roads[refs[i]];
    const { ab, ba } = lines(road);
    const L = ab.len;
    const want = dirs[i] ?? null;
    let dir: Dir;
    let sOut: number;

    if (i < refs.length - 1) {
      const next = roads[refs[i + 1]];
      const ms = meetings(ab, lines(next).ab);
      if (!ms.length) return { kind: "noMeet", from: refs[i], to: refs[i + 1] };
      const firstFrom = (s: number, d: Dir) => {
        const c = d === 1 ? ms.filter((m) => m.to >= s - 0.3) : ms.filter((m) => m.from <= s + 0.3).reverse();
        if (!c.length) return null;
        return d === 1 ? Math.max(s, c[0].from) : Math.min(s, c[0].to);
      };
      if (mode === "manual" && want) {
        dir = want;
        if (entry === undefined) entry = dir === 1 ? 0 : L;
        const s = firstFrom(entry, dir);
        if (s === null) return { kind: "noMeetDir", from: refs[i], to: refs[i + 1], toward: dirLabel(road, dir) };
        sOut = s;
      } else if (entry === undefined) {
        const fwd = firstFrom(0, 1);
        const back = firstFrom(L, -1);
        const fwdKm = fwd === null ? -1 : fwd;
        const backKm = back === null ? -1 : L - back;
        if (fwdKm >= backKm) {
          dir = 1;
          entry = 0;
          sOut = fwd!;
        } else {
          dir = -1;
          entry = L;
          sOut = back!;
        }
      } else {
        const e = entry;
        const fwd = firstFrom(e, 1);
        const back = firstFrom(e, -1);
        const fwdKm = fwd === null ? Infinity : fwd - e;
        const backKm = back === null ? Infinity : e - back;
        if (fwdKm <= backKm) {
          dir = 1;
          sOut = fwd!;
        } else {
          dir = -1;
          sOut = back!;
        }
      }
    } else {
      if (want) dir = want;
      else if (entry === undefined) dir = 1;
      else dir = L - entry >= entry ? 1 : -1;
      if (entry === undefined) entry = dir === 1 ? 0 : L;
      sOut = dir === 1 ? L : 0;
    }

    const fromPt = pointAt(ab, entry);
    const toPt = pointAt(ab, sOut);
    const cut = slice(dir === 1 ? ab : ba, fromPt, toPt);
    legs.push({
      ref: refs[i],
      dir,
      km: cut.km,
      pts: cut.pts,
      gaps: cut.gaps,
      switchAt: i < refs.length - 1 ? toPt : undefined,
    });

    if (i < refs.length - 1) entry = project(lines(roads[refs[i + 1]]).ab, toPt).s;
  }

  const waypoints = sample(legs, spacingKm, start);
  const segments = chunk(waypoints).map((pts) => ({
    from: pts[0].index,
    to: pts[pts.length - 1].index,
    kakao: kakaoRouteUrl(pts),
    naver: naverRouteUrl(pts, appname),
  }));
  return { legs, km: legs.reduce((n, l) => n + l.km, 0), waypoints, segments, start };
}

/** 국도 위에 spacing km마다 경유지를 찍는다. 갈아타는 지점은 꼭 넣고, 끊긴(바다·누락) 구간엔 찍지 않는다 */
function sample(legs: Leg[], spacing: number, start?: { name: string; lat: number; lng: number }): Point[] {
  const out: Point[] = [];
  const push = (name: string, p: LL) => {
    const last = out[out.length - 1];
    if (last && km([last.lat, last.lng], p) < 0.3) return;
    out.push({ name, lat: +p[0].toFixed(6), lng: +p[1].toFixed(6), index: out.length + 1 });
  };
  if (start) push(start.name, [start.lat, start.lng]);
  legs.forEach((leg, li) => {
    const label = `${leg.ref}번 국도`;
    push(li === 0 ? `${label} 시작` : `${legs[li - 1].ref}→${leg.ref}번 갈아타기`, leg.pts[0]);
    let since = 0;
    for (let i = 1; i < leg.pts.length; i++) {
      const gap = leg.gaps.includes(i - 1);
      const d = km(leg.pts[i - 1], leg.pts[i]);
      if (gap) {
        since = 0;
        push(label, leg.pts[i]);
        continue;
      }
      since += d;
      if (since >= spacing) {
        push(label, leg.pts[i]);
        since = 0;
      }
    }
    if (li === legs.length - 1) push(`${label} 끝`, leg.pts[leg.pts.length - 1]);
  });
  out.forEach((p, i) => (p.index = i + 1));
  return out;
}

export function toGpx(p: Plan): string {
  const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);
  const wpts = p.legs
    .filter((l) => l.switchAt)
    .map((l, i) => `<wpt lat="${l.switchAt![0].toFixed(6)}" lon="${l.switchAt![1].toFixed(6)}"><name>${esc(`${l.ref}→${p.legs[i + 1].ref}번 갈아타기`)}</name></wpt>`);
  const segs = p.legs.flatMap((l) => {
    const parts: LL[][] = [[]];
    l.pts.forEach((pt, i) => {
      parts[parts.length - 1].push(pt);
      if (l.gaps.includes(i)) parts.push([]);
    });
    return parts.filter((x) => x.length > 1);
  });
  const name = esc(p.legs.map((l) => `${l.ref}번`).join("→") + " 국도");
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="억텐민수 (tention-minsu.vercel.app)" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${name}</name><copyright author="OpenStreetMap contributors"><license>https://opendatacommons.org/licenses/odbl/</license></copyright></metadata>
${wpts.join("\n")}
<trk><name>${name}</name>
${segs.map((s) => `<trkseg>${s.map((pt) => `<trkpt lat="${pt[0].toFixed(6)}" lon="${pt[1].toFixed(6)}"/>`).join("")}</trkseg>`).join("\n")}
</trk>
</gpx>
`;
}

export function parseRefs(text: string): string[] {
  return (text.match(/\d+/g) ?? []).map((n) => String(+n));
}
