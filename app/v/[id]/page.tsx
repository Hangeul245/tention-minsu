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
      <RouteView route={route} siteUrl={siteUrl} />
    </div>
  );
}
