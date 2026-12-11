import type { Metadata } from "next";
import { getPlaces } from "@/lib/data";
import PlacesView from "@/components/PlacesView";

export const metadata: Metadata = {
  title: "억텐션 추천 장소 · 억텐민수",
  description: "억텐션이 영상에서 직접 추천하거나 높은 점수를 준 장소만 모았어요. 맛집, 드라이브 코스, 숙소별로 볼 수 있어요.",
};

export default function PicksPage() {
  const places = getPlaces();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  return (
    <div className="wrap">
      <section className="hero" style={{ paddingTop: 48 }}>
        <div className="eyebrow">억텐션 추천 장소</div>
        <h1>
          억텐션이 <em>좋다고 한</em> 곳만
        </h1>
        <p>영상에서 직접 추천했거나 5점 만점에 4점 이상 준 장소예요. 맛집, 드라이브 코스, 숙소별로 골라 볼 수 있어요.</p>
      </section>
      <PlacesView places={places} siteUrl={siteUrl} initialPicksOnly />
    </div>
  );
}
