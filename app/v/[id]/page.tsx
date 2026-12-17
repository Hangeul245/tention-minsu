import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllRoutes, getRoute } from "@/lib/data";
import RouteView from "@/components/RouteView";

export function generateStaticParams() {
  return getAllRoutes().map((r) => ({ id: r.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const route = getRoute(id);
  if (!route) return {};
  return {
    title: `${route.title} · 억텐민수`,
    description: route.stops.map((s) => s.name).join(" → "),
    openGraph: { images: route.thumbnail ? [route.thumbnail] : [] },
  };
}

export default async function RoutePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const route = getRoute(id);
  if (!route) notFound();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const text = `${route.title} ${route.tags.join(" ")}`;
  const roadRefs = [...text.matchAll(/(\d+)\s*번\s*국도|국도\s*(?:제\s*)?(\d+)\s*호선/g)].map((m) => m[1] ?? m[2]);
  const aboutRoads = roadRefs.length > 0 || /국도/.test(text);

  return (
    <div className="wrap">
      <div className="route-head">
        <Link href="/" className="back">
          ← 전체 영상
        </Link>
        <h1>{route.title}</h1>
        <div className="card-meta">
          <span>{route.date.replaceAll("-", ".")}</span>
          {route.tags.map((t) => (
            <span key={t} className="tag">
              {t}
            </span>
          ))}
          <a className="mini-link" href={`https://www.youtube.com/watch?v=${route.id}`} target="_blank" rel="noreferrer">
            유튜브에서 보기
          </a>
        </div>
      </div>
      {aboutRoads && (
        <div className="panel nat-promo" style={{ marginBottom: 18 }}>
          <div>
            <b>이 영상처럼 국도로만 달려보기</b>
            <span>탈 국도 번호를 순서대로 고르면 그 국도만 따라가는 길안내를 만들어요.</span>
          </div>
          <Link className="btn btn-red" href={roadRefs.length ? `/national?roads=${[...new Set(roadRefs)].join(",")}` : "/national"}>
            국도 경로 만들기
          </Link>
        </div>
      )}
      <RouteView route={route} siteUrl={siteUrl} />
    </div>
  );
}
