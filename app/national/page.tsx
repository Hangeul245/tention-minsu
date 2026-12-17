import type { Metadata } from "next";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import NationalView from "@/components/NationalView";
import type { RoadMeta } from "@/lib/national";

export const metadata: Metadata = {
  title: "국도 따라가기 · 억텐민수",
  description: "탈 국도 번호를 순서대로 고르면 그 국도만 따라가는 길안내를 카카오맵·네이버지도로 넘겨요.",
};

function loadRoads(): RoadMeta[] {
  const file = resolve(process.cwd(), "public/national/index.json");
  if (!existsSync(file)) return [];
  return (JSON.parse(readFileSync(file, "utf8")) as { roads: RoadMeta[] }).roads;
}

export default function NationalPage() {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  return (
    <div className="wrap">
      <section className="hero" style={{ paddingTop: 48, paddingBottom: 24 }}>
        <div className="eyebrow">국도 따라가기</div>
        <h1>
          고른 국도만 타고, <em>순서대로</em>
        </h1>
        <p>국도 번호를 순서대로 넣으면 국도끼리 만나는 곳에서 갈아타는 경로를 만들어서 카카오맵·네이버지도로 넘겨요.</p>
      </section>
      <NationalView roads={loadRoads()} siteUrl={siteUrl} />
    </div>
  );
}
