import type { Metadata } from "next";
import { getPicks } from "@/lib/data";
import PicksView from "@/components/PicksView";

export const metadata: Metadata = {
  title: "억텐션 추천 장소 · 억텐민수",
  description: "억텐션이 영상에서 직접 추천하거나 높은 점수를 준 장소만 모았어요.",
};

export default function PicksPage() {
  const picks = getPicks();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

  return (
    <div className="wrap">
      <section className="hero" style={{ paddingTop: 48 }}>
        <div className="eyebrow">억텐션 추천 드라이브 장소</div>
        <h1>
          억텐션이 <em>좋다고 한</em> 곳만
        </h1>
        <p>영상에서 직접 추천했거나 5점 만점에 4점 이상 준 장소예요. 누르면 그 장면과 길안내로 바로 갈 수 있어요.</p>
      </section>
      {picks.length === 0 ? (
        <div className="empty" style={{ marginTop: 28 }}>
          아직 모인 추천 장소가 없어요. 영상 분석이 진행되면서 하나씩 채워져요.
        </div>
      ) : (
        <PicksView picks={picks} siteUrl={siteUrl} />
      )}
    </div>
  );
}
