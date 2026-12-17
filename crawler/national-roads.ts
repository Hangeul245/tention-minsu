/**
 * OpenStreetMap 국도 노선(network=KR:national)을 받아서
 * 방향별 주행선(ab: A끝→B끝, ba: B끝→A끝)으로 만들어 public/national/ 에 저장한다.
 *
 *   npm run roads            # 전체
 *   ROADS=1,3,5 npm run roads  # 일부만
 *
 * 데이터 © OpenStreetMap contributors (ODbL)
 */
import "./env";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const OVERPASS = process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter";
const OUT = resolve(process.cwd(), "public/national");
const BRIDGE_KM = 20;
const WRONG_WAY = 20;
const GAP_COST = 3;
const SIMPLIFY_KM = 0.02;

type LL = [number, number];
interface OsmWay {
  type: "way";
  id: number;
  nodes: number[];
  geometry: { lat: number; lon: number }[];
  tags?: Record<string, string>;
}
interface OsmRel {
  type: "relation";
  id: number;
  tags?: Record<string, string>;
  members: { type: string; ref: number; role: string }[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function overpass<T>(q: string): Promise<T[]> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(OVERPASS, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "tention-minsu (fan project)" },
      body: "data=" + encodeURIComponent(q),
    });
    if (res.ok) return ((await res.json()) as { elements: T[] }).elements;
    console.warn(`  overpass ${res.status}, ${attempt + 1}번째 재시도`);
    await sleep(15000 * (attempt + 1));
  }
  throw new Error("overpass 응답 없음");
}

function km(a: LL, b: LL): number {
  const R = 6371;
  const dLat = ((b[0] - a[0]) * Math.PI) / 180;
  const dLng = ((b[1] - a[1]) * Math.PI) / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos((a[0] * Math.PI) / 180) * Math.cos((b[0] * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

class Heap {
  private a: [number, number][] = [];
  get size() {
    return this.a.length;
  }
  push(n: number, d: number) {
    const a = this.a;
    a.push([d, n]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const a = this.a;
    const top = a[0];
    const last = a.pop()!;
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

interface Edge {
  to: number;
  len: number;
  legal: boolean;
  gap: boolean;
}

class Graph {
  pos = new Map<number, LL>();
  adj = new Map<number, Edge[]>();
  ends = new Set<number>();

  add(from: number, to: number, len: number, legal: boolean, gap = false) {
    if (!this.adj.has(from)) this.adj.set(from, []);
    this.adj.get(from)!.push({ to, len, legal, gap });
  }

  addWay(w: OsmWay) {
    const t = w.tags ?? {};
    const oneway = t.oneway === "yes" || t.oneway === "1" || t.oneway === "true" || t.junction === "roundabout";
    const reverse = t.oneway === "-1";
    w.nodes.forEach((n, i) => this.pos.set(n, [w.geometry[i].lat, w.geometry[i].lon]));
    for (let i = 0; i + 1 < w.nodes.length; i++) {
      const a = w.nodes[i];
      const b = w.nodes[i + 1];
      const len = km(this.pos.get(a)!, this.pos.get(b)!);
      this.add(a, b, len, !reverse);
      this.add(b, a, len, !oneway);
    }
    this.ends.add(w.nodes[0]);
    this.ends.add(w.nodes[w.nodes.length - 1]);
  }

  components(): number[][] {
    const seen = new Set<number>();
    const out: number[][] = [];
    for (const start of this.pos.keys()) {
      if (seen.has(start)) continue;
      const comp: number[] = [];
      const stack = [start];
      seen.add(start);
      while (stack.length) {
        const n = stack.pop()!;
        comp.push(n);
        for (const e of this.adj.get(n) ?? []) {
          if (!seen.has(e.to)) {
            seen.add(e.to);
            stack.push(e.to);
          }
        }
      }
      out.push(comp);
    }
    return out;
  }

  /** 끊긴 조각(지도 데이터 누락, 바다 건너는 구간)을 가장 가까운 끝점끼리 잇는다 */
  bridge() {
    for (;;) {
      const comps = this.components();
      if (comps.length <= 1) return;
      const compOf = new Map<number, number>();
      comps.forEach((c, i) => c.forEach((n) => compOf.set(n, i)));
      const cand = [...this.ends].filter((n) => this.pos.has(n));
      const cell = 0.1;
      const grid = new Map<string, number[]>();
      const key = (p: LL) => `${Math.floor(p[0] / cell)}:${Math.floor(p[1] / cell)}`;
      cand.forEach((n) => {
        const k = key(this.pos.get(n)!);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k)!.push(n);
      });
      let best: [number, number, number] | null = null;
      const reach = Math.ceil(BRIDGE_KM / 9) + 1;
      for (const n of cand) {
        const p = this.pos.get(n)!;
        const cy = Math.floor(p[0] / cell);
        const cx = Math.floor(p[1] / cell);
        for (let dy = -reach; dy <= reach; dy++)
          for (let dx = -reach; dx <= reach; dx++)
            for (const m of grid.get(`${cy + dy}:${cx + dx}`) ?? []) {
              if (compOf.get(m) === compOf.get(n)) continue;
              const d = km(p, this.pos.get(m)!);
              if (d <= BRIDGE_KM && (!best || d < best[2])) best = [n, m, d];
            }
      }
      if (!best) return;
      this.add(best[0], best[1], best[2], true, true);
      this.add(best[1], best[0], best[2], true, true);
    }
  }

  dijkstra(src: number, directed: boolean) {
    const dist = new Map<number, number>([[src, 0]]);
    const prev = new Map<number, [number, Edge]>();
    const h = new Heap();
    h.push(src, 0);
    while (h.size) {
      const [d, n] = h.pop();
      if (d > (dist.get(n) ?? Infinity)) continue;
      for (const e of this.adj.get(n) ?? []) {
        const w = e.len * (e.gap ? GAP_COST : 1) * (directed && !e.legal ? WRONG_WAY : 1);
        const nd = d + w;
        if (nd < (dist.get(e.to) ?? Infinity)) {
          dist.set(e.to, nd);
          prev.set(e.to, [n, e]);
          h.push(e.to, nd);
        }
      }
    }
    return { dist, prev };
  }

  farthest(src: number): number {
    const { dist } = this.dijkstra(src, false);
    let best = src;
    dist.forEach((d, n) => {
      if (d > dist.get(best)!) best = n;
    });
    return best;
  }

  path(a: number, b: number): { pts: LL[]; gaps: number[] } {
    const { prev } = this.dijkstra(a, true);
    const nodes: number[] = [b];
    const gapEdge: boolean[] = [];
    let cur = b;
    while (cur !== a) {
      const p = prev.get(cur);
      if (!p) break;
      gapEdge.push(p[1].gap);
      cur = p[0];
      nodes.push(cur);
    }
    nodes.reverse();
    gapEdge.reverse();
    const gaps = gapEdge.flatMap((g, i) => (g ? [i] : []));
    return { pts: nodes.map((x) => this.pos.get(x)!), gaps };
  }
}

/** Douglas-Peucker. 끊긴 구간 양 끝은 남긴다 */
function simplify(pts: LL[], gaps: number[]): { pts: LL[]; gaps: number[] } {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  gaps.forEach((g) => {
    keep[g] = 1;
    keep[g + 1] = 1;
  });
  const lat0 = pts[0][0];
  const kx = 111.32 * Math.cos((lat0 * Math.PI) / 180);
  const xy = pts.map(([la, ln]) => [ln * kx, la * 110.57]);
  const fixed = [...keep.keys()].filter((i) => keep[i]);
  const stack: [number, number][] = [];
  for (let i = 0; i + 1 < fixed.length; i++) stack.push([fixed[i], fixed[i + 1]]);
  while (stack.length) {
    const [s, e] = stack.pop()!;
    if (e - s < 2) continue;
    const [x1, y1] = xy[s];
    const [x2, y2] = xy[e];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const L = dx * dx + dy * dy || 1e-12;
    let worst = -1;
    let wd = 0;
    for (let i = s + 1; i < e; i++) {
      const t = Math.max(0, Math.min(1, ((xy[i][0] - x1) * dx + (xy[i][1] - y1) * dy) / L));
      const d = Math.hypot(xy[i][0] - (x1 + t * dx), xy[i][1] - (y1 + t * dy));
      if (d > wd) {
        wd = d;
        worst = i;
      }
    }
    if (wd > SIMPLIFY_KM) {
      keep[worst] = 1;
      stack.push([s, worst], [worst, e]);
    }
  }
  const map = new Map<number, number>();
  const out: LL[] = [];
  pts.forEach((p, i) => {
    if (keep[i]) {
      map.set(i, out.length);
      out.push([+p[0].toFixed(5), +p[1].toFixed(5)]);
    }
  });
  return { pts: out, gaps: gaps.map((g) => map.get(g)!).filter((g) => g !== undefined) };
}

/** "국도 제1호선 (목포-평택)" → ["목포", "평택"] */
function sectionEnds(r: OsmRel): [string, string] | null {
  const t = r.tags ?? {};
  if (t.from && t.to) return [t.from, t.to];
  const m = (t.name ?? "").match(/\(([^()]+?)\s*[-–~→]\s*([^()]+?)\)/);
  return m ? [m[1].trim(), m[2].trim()] : null;
}

async function regionName(p: LL): Promise<string | null> {
  const key = process.env.KAKAO_REST_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(`https://dapi.kakao.com/v2/local/geo/coord2regioncode.json?x=${p[1]}&y=${p[0]}`, {
      headers: { Authorization: `KakaoAK ${key}` },
    });
    if (!res.ok) return null;
    const d = (await res.json()) as { documents: { region_type: string; region_2depth_name: string; region_1depth_name: string }[] };
    const doc = d.documents.find((x) => x.region_type === "H") ?? d.documents[0];
    if (!doc) return null;
    return (doc.region_2depth_name || doc.region_1depth_name).split(" ")[0] || null;
  } catch {
    return null;
  }
}

async function buildRoad(ref: string) {
  const els = await overpass<OsmWay | OsmRel>(
    `[out:json][timeout:240];relation["type"="route"]["network"="KR:national"]["ref"="${ref}"]->.r;.r out body;way(r.r);out body geom;`,
  );
  const rels = els.filter((e): e is OsmRel => e.type === "relation");
  const ways = els.filter((e): e is OsmWay => e.type === "way" && !!e.geometry?.length);
  if (!ways.length) return null;

  const g = new Graph();
  ways.forEach((w) => g.addWay(w));
  g.bridge();
  const comps = g.components().sort((a, b) => b.length - a.length);
  const main = new Set(comps[0]);
  const seed = comps[0][0];
  const A = g.farthest(seed);
  const B = g.farthest(A);
  if (!main.has(A) || !main.has(B)) return null;

  const pAB = g.path(A, B);
  const pBA = g.path(B, A);
  const ab = simplify(pAB.pts, pAB.gaps);
  const ba = simplify(pBA.pts, pBA.gaps);
  let total = 0;
  for (let i = 0; i + 1 < ab.pts.length; i++) total += km(ab.pts[i], ab.pts[i + 1]);

  const wayById = new Map(ways.map((w) => [w.id, w]));
  const labelled: { name: string; p: LL }[] = [];
  rels.forEach((r) => {
    const names = sectionEnds(r);
    const ms = r.members.filter((m) => m.type === "way" && wayById.has(m.ref));
    if (!names || !ms.length) return;
    const first = wayById.get(ms[0].ref)!.geometry[0];
    const lastWay = wayById.get(ms[ms.length - 1].ref)!.geometry;
    const last = lastWay[lastWay.length - 1];
    labelled.push({ name: names[0], p: [first.lat, first.lon] }, { name: names[1], p: [last.lat, last.lon] });
  });
  const nameNear = async (p: LL) => {
    const near = labelled.map((l) => ({ ...l, d: km(l.p, p) })).sort((x, y) => x.d - y.d)[0];
    if (near && near.d < 30) return near.name;
    return regionName(p);
  };
  const aPt = ab.pts[0];
  const bPt = ab.pts[ab.pts.length - 1];
  const [a, b] = await Promise.all([nameNear(aPt), nameNear(bPt)]);

  return {
    ref,
    name: `${ref}번 국도`,
    km: Math.round(total),
    a,
    b,
    aPt,
    bPt,
    ab: ab.pts.flat(),
    abGaps: ab.gaps,
    ba: ba.pts.flat(),
    baGaps: ba.gaps,
  };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  let refs = (process.env.ROADS ?? "").split(/[\s,]+/).filter(Boolean);
  if (!refs.length) {
    const rels = await overpass<OsmRel>(`[out:json][timeout:120];relation["type"="route"]["network"="KR:national"];out tags;`);
    refs = [...new Set(rels.map((r) => r.tags?.ref).filter((r): r is string => !!r && /^\d+$/.test(r)))].sort((x, y) => +x - +y);
  }
  console.log(`국도 ${refs.length}개: ${refs.join(", ")}`);

  const index: unknown[] = [];
  for (const ref of refs) {
    try {
      const road = await buildRoad(ref);
      if (!road || road.km < 1) {
        console.log(`  ${ref}번: 데이터 없음`);
        continue;
      }
      writeFileSync(resolve(OUT, `${ref}.json`), JSON.stringify(road));
      const { ab: _ab, ba: _ba, abGaps: _g1, baGaps: _g2, ...meta } = road;
      index.push(meta);
      console.log(`  ${ref}번: ${road.a ?? "?"} ↔ ${road.b ?? "?"} ${road.km}km, 점 ${road.ab.length / 2}개, 끊김 ${road.abGaps.length}곳`);
    } catch (e) {
      console.warn(`  ${ref}번 실패: ${(e as Error).message}`);
    }
    await sleep(2000);
  }
  writeFileSync(resolve(OUT, "index.json"), JSON.stringify({ updatedAt: new Date().toISOString(), roads: index }));
  console.log(`완료: ${index.length}개`);
}

main();
