import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { NextResponse } from "next/server";
import { getRoute } from "@/lib/data";
import { isDev } from "@/lib/dev";
import type { Stop } from "@/lib/types";

/** 검수 화면에서 고친 지점 목록을 data/routes/<id>.json 에 저장 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isDev) return NextResponse.json({ error: "개발 모드에서만 사용 가능" }, { status: 404 });
  const { id } = await params;
  const route = getRoute(id);
  if (!route) return NextResponse.json({ error: "없는 영상" }, { status: 404 });

  const body = (await req.json()) as { stops: Stop[] };
  if (!Array.isArray(body.stops)) return NextResponse.json({ error: "stops 가 없어요" }, { status: 400 });

  const updated = { ...route, stops: body.stops, updatedAt: new Date().toISOString() };
  writeFileSync(join(process.cwd(), "data", "routes", `${id}.json`), JSON.stringify(updated, null, 2) + "\n", "utf8");
  return NextResponse.json({ ok: true });
}
