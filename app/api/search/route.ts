import { NextResponse } from "next/server";
import { isDev } from "@/lib/dev";

/** 검수 화면용 카카오 장소 검색 프록시 (REST 키를 브라우저에 노출하지 않으려고 서버에서 호출) */
export async function GET(req: Request) {
  if (!isDev) return NextResponse.json({ error: "개발 모드에서만 사용 가능" }, { status: 404 });
  const q = new URL(req.url).searchParams.get("q")?.trim();
  if (!q) return NextResponse.json({ documents: [] });
  const key = process.env.KAKAO_REST_API_KEY;
  if (!key) return NextResponse.json({ error: "KAKAO_REST_API_KEY 없음" }, { status: 500 });

  const res = await fetch(`https://dapi.kakao.com/v2/local/search/keyword.json?${new URLSearchParams({ query: q, size: "10" })}`, {
    headers: { Authorization: `KakaoAK ${key}` },
  });
  if (!res.ok) return NextResponse.json({ error: await res.text() }, { status: res.status });
  return NextResponse.json(await res.json());
}
