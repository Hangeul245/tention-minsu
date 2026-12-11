import type { Metadata } from "next";
import { getPlaces } from "@/lib/data";
import PlacesView from "@/components/PlacesView";

export const metadata: Metadata = {
  title: "카테고리별 모아보기 · 억텐민수",
  description: "억텐션이 달려온 길, 먹어온 길, 묵은 숙소, 들른 곳을 영상 구분 없이 모아 봐요.",
};

export default function PlacesPage() {
  const places = getPlaces();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  return (
    <div className="wrap">
      <section className="hero" style={{ paddingTop: 48 }}>
        <div className="eyebrow">카테고리별 모아보기</div>
        <h1>
          달려온 길, <em>먹어온 길</em>, 묵은 곳
        </h1>
        <p>억텐션이 영상에서 지나간 곳을 영상 구분 없이 종류별로 모았어요. 누르면 그 장면과 길안내로 바로 갈 수 있어요.</p>
      </section>
      {places.length === 0 ? (
        <div className="empty" style={{ marginTop: 28 }}>아직 데이터가 없어요.</div>
      ) : (
        <PlacesView places={places} siteUrl={siteUrl} />
      )}
    </div>
  );
}
