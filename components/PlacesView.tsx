"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Place } from "@/lib/data";
import { CATEGORIES, categoryLabel, type Category } from "@/lib/category";
import { kakaoToUrl, naverToUrl, tmapToUrl } from "@/lib/links";
import KakaoMap, { type MapPoint } from "./KakaoMap";

/** "강원특별자치도 철원군 ..." → "강원", "서울 마포구 ..." → "서울" */
function regionOf(p: Place): string {
  const first = (p.address ?? "").split(/\s+/)[0] ?? "";
  return first.replace(/(특별자치도|특별자치시|특별시|광역시|도)$/, "").slice(0, 2) || "기타";
}

const PAGE = 40;

interface Props {
  places: Place[];
  siteUrl: string;
  /** 처음에 "추천·4점 이상만" 필터를 켤지 */
  initialPicksOnly?: boolean;
  initialCategory?: Category | "all";
}

export default function PlacesView({ places, siteUrl, initialPicksOnly = false, initialCategory = "all" }: Props) {
  const [cat, setCat] = useState<Category | "all">(initialCategory);
  const [region, setRegion] = useState<string | null>(null);
  const [picksOnly, setPicksOnly] = useState(initialPicksOnly);
  const [active, setActive] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    setIsMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
    const q = new URLSearchParams(window.location.search).get("cat");
    if (q && CATEGORIES.some((c) => c.id === q)) setCat(q as Category);
  }, []);

  const reset = () => {
    setActive(null);
    setLimit(PAGE);
  };

  const byCat = useMemo(
    () => places.filter((p) => (!picksOnly || p.pick) && (cat === "all" || p.category === cat)),
    [places, picksOnly, cat],
  );

  const catCounts = useMemo(() => {
    const c: Record<string, number> = {};
    places.filter((p) => !picksOnly || p.pick).forEach((p) => (c[p.category] = (c[p.category] ?? 0) + 1));
    return c;
  }, [places, picksOnly]);

  const regions = useMemo(() => {
    const count = new Map<string, number>();
    byCat.forEach((p) => count.set(regionOf(p), (count.get(regionOf(p)) ?? 0) + 1));
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([r]) => r);
  }, [byCat]);

  const shown = byCat.filter((p) => !region || regionOf(p) === region);
  const listed = shown.slice(0, limit);

  const points: MapPoint[] = shown.map((p, i) => ({ key: i, label: String(i + 1), lat: p.lat, lng: p.lng, approx: p.approx }));

  return (
    <>
      <div className="toolbar" style={{ marginTop: 28, marginBottom: 10 }}>
        <button className="chip" aria-pressed={cat === "all"} onClick={() => { setCat("all"); setRegion(null); reset(); }}>
          전체
        </button>
        {CATEGORIES.filter((c) => catCounts[c.id]).map((c) => (
          <button key={c.id} className="chip" aria-pressed={cat === c.id} onClick={() => { setCat(c.id); setRegion(null); reset(); }}>
            {c.id === "food" && picksOnly ? "맛집" : c.label} {catCounts[c.id]}
          </button>
        ))}
        <button
          className="chip"
          aria-pressed={picksOnly}
          onClick={() => { setPicksOnly(!picksOnly); setRegion(null); reset(); }}
          style={{ marginLeft: "auto" }}
        >
          억텐션 추천·4점 이상만
        </button>
      </div>
      {regions.length > 1 && (
        <div className="toolbar" style={{ marginTop: 0 }}>
          <button className="chip" aria-pressed={region === null} onClick={() => { setRegion(null); reset(); }}>
            전국
          </button>
          {regions.map((r) => (
            <button key={r} className="chip" aria-pressed={region === r} onClick={() => { setRegion(region === r ? null : r); reset(); }}>
              {r}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <div className="empty">
          {picksOnly ? "이 조건에 맞는 추천 장소가 아직 없어요. 영상 분석이 진행되면서 채워져요." : "이 조건에 맞는 장소가 없어요."}
        </div>
      ) : (
        <div className="picks-layout">
          <div className="sticky">
            <div className="panel">
              <KakaoMap points={points} active={active} onSelect={(k) => { setActive(k); if (k >= limit) setLimit(k + PAGE); }} height={520} />
            </div>
          </div>

          <div>
            <p className="note-ai">
              {shown.length}곳 · 분류와 점수, 한줄평은 AI가 영상에서 정리한 거라 실제와 조금 다를 수 있어요.
              {!isMobile && " 네이버지도·티맵 버튼은 휴대폰에서 열면 나와요."}
            </p>
            <div className="pick-list">
              {listed.map((p, i) => {
                const target = { name: p.placeName ?? p.name, lat: p.lat, lng: p.lng };
                return (
                  <div key={`${p.routeId}-${p.index}`} className={`pick-card ${active === i ? "active" : ""}`} onClick={() => setActive(i)}>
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
                      {cat === "all" && <span className="badge badge-cat" style={{ marginLeft: 6 }}>{categoryLabel(p.category)}</span>}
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
                        ▶ {p.t}
                      </a>
                      <a className="btn btn-kakao" href={kakaoToUrl(target)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                        카카오
                      </a>
                      {isMobile && (
                        <>
                          <a className="btn btn-naver" href={naverToUrl(target, siteUrl)} onClick={(e) => e.stopPropagation()}>
                            네이버
                          </a>
                          <a className="btn btn-tmap" href={tmapToUrl(target)} onClick={(e) => e.stopPropagation()}>
                            티맵
                          </a>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {shown.length > limit && (
                <button className="more-btn" onClick={() => setLimit(limit + PAGE)}>
                  더 보기 ({shown.length - limit}곳 남음)
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
