"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Pick } from "@/lib/data";
import { kakaoToUrl, naverToUrl } from "@/lib/links";
import KakaoMap, { type MapPoint } from "./KakaoMap";

/** "강원특별자치도 철원군 ..." → "강원", "서울 마포구 ..." → "서울" */
function regionOf(p: Pick): string {
  const first = (p.address ?? "").split(/\s+/)[0] ?? "";
  return first.replace(/(특별자치도|특별자치시|특별시|광역시|도)$/, "").slice(0, 2) || "기타";
}

export default function PicksView({ picks, siteUrl }: { picks: Pick[]; siteUrl: string }) {
  const [region, setRegion] = useState<string | null>(null);
  const [onlyRecommended, setOnlyRecommended] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    setIsMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
  }, []);

  const regions = useMemo(() => {
    const count = new Map<string, number>();
    picks.forEach((p) => count.set(regionOf(p), (count.get(regionOf(p)) ?? 0) + 1));
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([r]) => r);
  }, [picks]);

  const shown = picks.filter((p) => (!region || regionOf(p) === region) && (!onlyRecommended || p.recommended));

  const points: MapPoint[] = shown.map((p, i) => ({
    key: i,
    label: String(i + 1),
    lat: p.lat,
    lng: p.lng,
    approx: p.approx,
  }));

  return (
    <>
      <div className="toolbar" style={{ marginTop: 28 }}>
        <button className="chip" aria-pressed={region === null} onClick={() => { setRegion(null); setActive(null); }}>
          전체 {picks.length}
        </button>
        {regions.map((r) => (
          <button key={r} className="chip" aria-pressed={region === r} onClick={() => { setRegion(region === r ? null : r); setActive(null); }}>
            {r}
          </button>
        ))}
        <button className="chip" aria-pressed={onlyRecommended} onClick={() => { setOnlyRecommended(!onlyRecommended); setActive(null); }}>
          추천만
        </button>
      </div>

      <div className="picks-layout">
        <div className="sticky">
          <div className="panel">
            <KakaoMap points={points} active={active} onSelect={setActive} height={520} />
          </div>
        </div>

        <div>
          <p className="note-ai">점수와 한줄평은 AI가 영상에서 정리한 거라 실제 발언과 조금 다를 수 있어요.</p>
          <div className="pick-list">
            {shown.map((p, i) => (
              <div
                key={`${p.routeId}-${p.index}`}
                className={`pick-card ${active === i ? "active" : ""}`}
                onClick={() => setActive(i)}
              >
                <div className="pick-head">
                  <span className="num" style={{ marginRight: 8, flex: "none" }}>
                    {i + 1}
                  </span>
                  <span className="pick-name">{p.name}</span>
                  {p.recommended && <span className="badge badge-pick">억텐션 추천</span>}
                  {p.rating !== undefined && (
                    <span className="badge badge-rating" title={p.ratingText}>
                      ★ {p.rating}
                    </span>
                  )}
                </div>
                {(p.placeName || p.address) && (
                  <div className="stop-sub" style={{ marginTop: 4 }}>
                    {p.placeName && p.placeName !== p.name ? `${p.placeName} · ` : ""}
                    {p.address}
                  </div>
                )}
                {p.comment && <div className="stop-comment">억텐션 한줄평 · {p.comment}</div>}
                <div className="pick-from">
                  <Link href={`/v/${p.routeId}`} onClick={(e) => e.stopPropagation()}>
                    {p.routeTitle}
                  </Link>{" "}
                  · {p.index}번 지점
                </div>
                <div className="pick-actions">
                  <a
                    className="btn btn-ghost"
                    href={`https://www.youtube.com/watch?v=${p.routeId}&t=${p.sec}s`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    ▶ {p.t} 장면
                  </a>
                  <a
                    className="btn btn-kakao"
                    href={kakaoToUrl({ name: p.placeName ?? p.name, lat: p.lat, lng: p.lng })}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    카카오 길안내
                  </a>
                  {isMobile && (
                    <a
                      className="btn btn-naver"
                      href={naverToUrl({ name: p.placeName ?? p.name, lat: p.lat, lng: p.lng }, siteUrl)}
                      onClick={(e) => e.stopPropagation()}
                    >
                      네이버
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
