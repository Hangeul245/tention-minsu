import Link from "next/link";
import { getAllRoutes, getPicks, getPlaces } from "@/lib/data";
import { CATEGORIES } from "@/lib/category";
import VideoGrid from "@/components/VideoGrid";

export default function Home() {
  const routes = getAllRoutes().filter((r) => r.stops.length > 0);
  const pickCount = getPicks().length;
  const places = getPlaces();
  const catCount = (id: string) => places.filter((p) => p.category === id).length;
  const items = routes.map((r) => ({
    id: r.id,
    title: r.title,
    date: r.date,
    tags: r.tags,
    thumbnail: r.thumbnail ?? `https://i.ytimg.com/vi/${r.id}/hqdefault.jpg`,
    stopCount: r.stops.length,
    path: r.stops.map((s) => s.name).join(" → "),
  }));

  return (
    <div className="wrap">
      <section className="hero">
        <div className="eyebrow">새 영상은 매주 자동으로 추가돼요</div>
        <h1>
          억텐션이 달린 길,
          <br />
          <em>그대로</em> 달려보기
        </h1>
        <p>영상을 고르면 지나간 지점이 지도에 찍히고, 버튼 한 번에 카카오맵·네이버지도·티맵 길안내로 넘어가요.</p>
        <div className="stats">
          <span>
            <b>{items.length}</b>영상
          </span>
          <span>
            <b>{items.reduce((n, v) => n + v.stopCount, 0)}</b>지점
          </span>
          <span>
            <b>{new Set(items.flatMap((v) => v.tags)).size}</b>테마
          </span>
        </div>
      </section>
      {places.length > 0 && (
        <nav className="shortcuts" aria-label="종류별로 모아보기">
          {pickCount > 0 && (
            <Link href="/picks" className="shortcut shortcut-pick">
              <span>억텐션 추천</span>
              <b>{pickCount}곳</b>
            </Link>
          )}
          <Link href="/national" className="shortcut">
            <span>국도 골라 달리기</span>
            <b>1 → 3 → 5</b>
          </Link>
          {CATEGORIES.filter((c) => catCount(c.id) > 0).map((c) => (
            <Link key={c.id} href={`/places?cat=${c.id}`} className="shortcut">
              <span>{c.label}</span>
              <b>{catCount(c.id)}곳</b>
            </Link>
          ))}
        </nav>
      )}
      {items.length === 0 ? (
        <div className="empty">
          아직 루트 데이터가 없어요. 터미널에서 <code>npm run seed</code> 를 먼저 실행해 주세요.
        </div>
      ) : (
        <VideoGrid items={items} />
      )}
    </div>
  );
}
