import { env } from "./env";

const LOCAL = "https://dapi.kakao.com/v2/local/search";

export interface KakaoPlace {
  place_name: string;
  address_name: string;
  road_address_name: string;
  category_name: string;
  place_url: string;
  x: string; // 경도
  y: string; // 위도
}

interface KakaoAddress {
  address_name: string;
  x: string;
  y: string;
}

async function call<T>(path: string, params: Record<string, string>): Promise<T> {
  const qs = new URLSearchParams(params);
  const res = await fetch(`${LOCAL}/${path}?${qs}`, {
    headers: { Authorization: `KakaoAK ${env("KAKAO_REST_API_KEY")}` },
  });
  if (res.status === 403) {
    throw new Error(
      "카카오 API 403: 앱 설정에서 '카카오맵' 사용 설정을 켰는지, REST API 키가 맞는지 확인하세요.\n" +
        (await res.text()),
    );
  }
  if (!res.ok) throw new Error(`카카오 API ${path} ${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

/** near 를 주면 그 좌표 반경(최대 20km) 안에서만 찾는다 */
export async function searchKeyword(
  query: string,
  near?: { lat: number; lng: number; radiusM?: number },
): Promise<KakaoPlace[]> {
  const params: Record<string, string> = { query, size: "15" };
  if (near) {
    params.x = String(near.lng);
    params.y = String(near.lat);
    params.radius = String(Math.min(near.radiusM ?? 20000, 20000));
  }
  const data = await call<{ documents: KakaoPlace[] }>("keyword.json", params);
  return data.documents;
}

export async function searchAddress(query: string): Promise<KakaoAddress[]> {
  const data = await call<{ documents: KakaoAddress[] }>("address.json", { query, size: "10" });
  return data.documents;
}

/**
 * area 예: "철원군", "고성군 강원", "토성면" → 공백으로 나눈 모든 토큰이 주소에 들어있어야 통과.
 * (강원 → "강원특별자치도" 처럼 앞부분만 맞아도 됨)
 */
export function inArea(address: string, area?: string): boolean {
  if (!area) return true;
  return area
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => address.includes(token));
}
