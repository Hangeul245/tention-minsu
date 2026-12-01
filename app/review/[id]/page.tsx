import Link from "next/link";
import { notFound } from "next/navigation";
import { getRoute } from "@/lib/data";
import { isDev } from "@/lib/dev";
import ReviewEditor from "@/components/ReviewEditor";

export const dynamic = "force-dynamic";

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  if (!isDev) notFound();
  const { id } = await params;
  const route = getRoute(id);
  if (!route) notFound();

  return (
    <div className="wrap" style={{ paddingBottom: 60 }}>
      <div className="route-head">
        <Link href="/review" className="back">
          ← 검수 대기열
        </Link>
        <h1>{route.title}</h1>
        <div className="card-meta">
          <Link className="mini-link" href={`/v/${route.id}`}>
            공개 페이지 보기
          </Link>
          <a className="mini-link" href={`https://www.youtube.com/watch?v=${route.id}`} target="_blank" rel="noreferrer">
            유튜브 ↗
          </a>
        </div>
      </div>
      <ReviewEditor route={route} />
    </div>
  );
}
