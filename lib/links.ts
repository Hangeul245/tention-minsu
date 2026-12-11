import type { Stop } from "./types";

export interface Point {
  name: string;
  lat: number;
  lng: number;
  index: number; // 루트 안에서 몇 번째 지점인지 (1부터)
}

export interface Segment {
  from: number;
  to: number;
  kakao: string;
  naver: string;
  tmap: string;
}

/** 카카오맵 길찾기 링크는 경유지 최대 5개 → 출발+경유5+도착 = 7지점 */
const MAX_POINTS = 7;

/** numbers: 화면에 보이는 지점 번호 (카테고리로 걸러도 원래 번호를 유지하려고) */
export function toPoints(stops: Stop[], numbers?: number[]): Point[] {
  return stops
    .map((s, i) => ({ s, n: numbers?.[i] ?? i + 1 }))
    .filter(({ s }) => s.lat !== undefined && s.lng !== undefined)
    .map(({ s, n }) => ({ name: s.placeName ?? s.name, lat: s.lat!, lng: s.lng!, index: n }));
}

/** URLSearchParams 는 공백을 + 로 바꿔서 앱에서 그대로 보일 수 있으므로 %20 으로 직접 인코딩 */
function query(params: [string, string | number][]): string {
  return params.map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join("&");
}

/** 링크 안에서 구분자로 쓰이는 , / 를 이름에서 제거 */
const clean = (name: string) => name.replace(/[,/]/g, " ").replace(/\s+/g, " ").trim();

/** 지점이 많으면 7개씩 나누되, 앞 구간의 도착지가 다음 구간의 출발지가 되도록 겹친다 */
export function chunk(points: Point[]): Point[][] {
  if (points.length <= MAX_POINTS) return [points];
  const out: Point[][] = [];
  for (let i = 0; i < points.length - 1; i += MAX_POINTS - 1) {
    out.push(points.slice(i, i + MAX_POINTS));
  }
  return out;
}

/** https://map.kakao.com/link/by/car/이름,위도,경도/이름,위도,경도/... (PC·모바일 모두 동작) */
export function kakaoRouteUrl(points: Point[]): string {
  if (points.length === 1) return kakaoToUrl(points[0]);
  const path = points.map((p) => `${encodeURIComponent(clean(p.name))},${p.lat},${p.lng}`).join("/");
  return `https://map.kakao.com/link/by/car/${path}`;
}

/** 현재 위치에서 한 지점까지 */
export function kakaoToUrl(p: Pick<Point, "name" | "lat" | "lng">): string {
  return `https://map.kakao.com/link/to/${encodeURIComponent(clean(p.name))},${p.lat},${p.lng}`;
}

/**
 * 네이버지도 앱 URL Scheme. 앱이 깔린 휴대폰에서만 동작한다.
 * nmap://route/car?slat=..&slng=..&sname=..&v1lat=..&v1lng=..&v1name=..&dlat=..&dlng=..&dname=..&appname=..
 */
export function naverRouteUrl(points: Point[], appname: string): string {
  if (points.length === 1) return naverToUrl(points[0], appname);
  const [start, ...rest] = points;
  const end = rest.pop()!;
  const params: [string, string | number][] = [
    ["slat", start.lat],
    ["slng", start.lng],
    ["sname", clean(start.name)],
  ];
  rest.forEach((p, i) => {
    params.push([`v${i + 1}lat`, p.lat], [`v${i + 1}lng`, p.lng], [`v${i + 1}name`, clean(p.name)]);
  });
  params.push(["dlat", end.lat], ["dlng", end.lng], ["dname", clean(end.name)], ["appname", appname]);
  return `nmap://route/car?${query(params)}`;
}

export function naverToUrl(p: Pick<Point, "name" | "lat" | "lng">, appname: string): string {
  return `nmap://route/car?${query([
    ["dlat", p.lat],
    ["dlng", p.lng],
    ["dname", clean(p.name)],
    ["appname", appname],
  ])}`;
}

export function segments(stops: Stop[], appname: string, numbers?: number[]): Segment[] {
  return chunk(toPoints(stops, numbers)).map((pts) => ({
    from: pts[0].index,
    to: pts[pts.length - 1].index,
    kakao: kakaoRouteUrl(pts),
    naver: naverRouteUrl(pts, appname),
    tmap: tmapToUrl(pts[pts.length - 1]),
  }));
}

/**
 * 티맵 앱 길안내 (목적지 하나). 공식 문서는 없지만 iOS·안드로이드 모두 열리는 형식.
 * 웹에서 경유지를 넘기는 방법은 보장되지 않아서 지점마다 하나씩 보낸다.
 */
export function tmapToUrl(p: Pick<Point, "name" | "lat" | "lng">): string {
  return `tmap://route?${query([
    ["goalname", clean(p.name)],
    ["goalx", p.lng],
    ["goaly", p.lat],
  ])}`;
}
