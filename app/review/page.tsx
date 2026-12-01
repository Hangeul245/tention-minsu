import Link from "next/link";
import { notFound } from "next/navigation";
import { getAllRoutes } from "@/lib/data";
import { isDev } from "@/lib/dev";

export const dynamic = "force-dynamic";

export default function ReviewIndex() {
  if (!isDev) notFound();
  const routes = getAllRoutes()
    .map((r) => ({ ...r, pending: r.stops.filter((s) => s.status === "review").length }))
    .sort((a, b) => b.pending - a.pending);
  const total = routes.reduce((n, r) => n + r.pending, 0);

  return (
    <div className="wrap" style={{ paddingBottom: 60 }}>
      <section className="hero">
        <h1>검수 대기열</h1>
        <p>검수가 필요한 지점 {total}개. 이 화면은 내 컴퓨터에서 npm run dev 할 때만 보여요.</p>
      </section>
      <div className="panel">
        <ul className="review-list">
          {routes.map((r) => (
            <li key={r.id} className="review-item">
              <Link href={`/review/${r.id}`} style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <span className={`status ${r.pending ? "status-review" : "status-approved"}`}>
                  {r.pending ? `검수 ${r.pending}` : "완료"}
                </span>
                <span style={{ fontWeight: 600 }}>{r.title}</span>
                <span className="stop-sub" style={{ marginLeft: "auto" }}>
                  {r.date} · {r.source === "ai" ? "AI 추출" : "수동 정리"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
