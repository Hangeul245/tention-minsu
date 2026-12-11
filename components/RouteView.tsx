"use client";

import { useEffect, useMemo, useState } from "react";
import type { Route, Stop } from "@/lib/types";
import { kakaoToUrl, naverToUrl, segments, tmapToUrl } from "@/lib/links";
import { CATEGORIES, categoryLabel, categoryOf, type Category } from "@/lib/category";
import KakaoMap, { type MapPoint } from "./KakaoMap";

function AccessBadge({ stop }: { stop: Stop }) {
  if (stop.access === "tour") return <span className="badge badge-tour">투어·출입신청 필요</span>;
  if (stop.access === "restricted") return <span className="badge badge-restricted">출입 통제</span>;
  return null;
}

export default function RouteView({ route, siteUrl }: { route: Route; siteUrl: string }) {
  const [active, setActive] = useState<number | null>(null);
  const [start, setStart] = useState<{ sec: number; n: number } | null>(null);
  const [isMobile, setIsMobile] = useState(false);
  const [cat, setCat] = useState<Category | "all">("all");

  useEffect(() => {
    setIsMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
  }, []);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    route.stops.forEach((s) => (c[categoryOf(s)] = (c[categoryOf(s)] ?? 0) + 1));
    return c;
  }, [route.stops]);

  // 카테고리로 거른 지점 (번호는 원래 순서 유지)
  const visible = useMemo(
    () => route.stops.map((s, i) => ({ s, i })).filter(({ s }) => cat === "all" || categoryOf(s) === cat),
    [route.stops, cat],
  );

  const points: MapPoint[] = useMemo(
    () =>
      visible.flatMap(({ s, i }) =>
        s.lat !== undefined && s.lng !== undefined
          ? [{ key: i, label: String(i + 1), lat: s.lat, lng: s.lng, approx: s.precision === "area" && !s.areaLevel }]
          : [],
      ),
    [visible],
  );

  const segs = useMemo(
    () => segments(visible.map((v) => v.s), siteUrl, visible.map((v) => v.i + 1)),
    [visible, siteUrl],
  );
  const restricted = route.stops.some((s) => s.access === "tour" || s.access === "restricted");
  const approx = route.stops.some((s) => s.precision === "area" && !s.areaLevel);

  const playerSrc = start
    ? `https://www.youtube-nocookie.com/embed/${route.id}?start=${start.sec}&autoplay=1&rel=0#${start.n}`
    : `https://www.youtube-nocookie.com/embed/${route.id}?rel=0`;

  function select(i: number, play = false) {
    setActive(i);
    if (play) setStart((prev) => ({ sec: route.stops[i].sec, n: (prev?.n ?? 0) + 1 }));
  }

  return (
    <div className="layout">
      <div className="sticky">
        <div className="panel">
          <iframe
            key={start?.n ?? 0}
            className="player"
            src={playerSrc}
            title={route.title}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        </div>
        <div className="panel">
          <KakaoMap points={points} active={active} onSelect={(k) => select(k)} />
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {Object.keys(counts).length > 1 && (
          <div className="cat-tabs">
            <button className="chip" aria-pressed={cat === "all"} onClick={() => setCat("all")}>
              전체 이동경로 {route.stops.length}
            </button>
            {CATEGORIES.filter((c) => counts[c.id]).map((c) => (
              <button key={c.id} className="chip" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>
                {c.label} {counts[c.id]}
              </button>
            ))}
          </div>
        )}
        <div className="panel nav-box">
          <h2>{cat === "all" ? "이 루트 그대로 출발" : `${categoryLabel(cat)}만 따라가기`}</h2>
          {segs.length === 0 && <p className="nav-hint">아직 좌표가 확정된 지점이 없어요.</p>}
          {segs.map((s, i) => (
            <div className="seg" key={i}>
              <span className="seg-label">{segs.length > 1 ? `${i + 1}구간` : "전체"} {s.from}→{s.to}</span>
              <a className="btn btn-kakao" href={s.kakao} target="_blank" rel="noreferrer">
                카카오맵
              </a>
              <a
                className="btn btn-naver"
                href={s.naver}
                aria-disabled={!isMobile}
                title={isMobile ? "" : "네이버지도 앱이 깔린 휴대폰에서 눌러주세요"}
              >
                네이버지도
              </a>
              <a
                className="btn btn-tmap"
                href={s.tmap}
                aria-disabled={!isMobile}
                title={isMobile ? "" : "티맵 앱이 깔린 휴대폰에서 눌러주세요"}
              >
                티맵
              </a>
            </div>
          ))}
          {segs.length > 1 && (
            <p className="nav-hint">길찾기 한 번에 경유지를 5개까지만 넣을 수 있어서 구간을 나눴어요. 한 구간이 끝나면 다음 구간을 눌러주세요.</p>
          )}
          {!isMobile && segs.length > 0 && <p className="nav-hint">네이버지도와 티맵 버튼은 휴대폰에서 열어야 눌려요.</p>}
          {restricted && (
            <p className="nav-hint warn">투어나 출입 신청이 필요한 지점이 있어요. 내비가 안내해도 일반 차량은 들어갈 수 없는 구간이 있으니 확인하고 출발하세요.</p>
          )}
          {isMobile && segs.length > 0 && (
            <p className="nav-hint">티맵은 경유지를 받지 못해서 구간 도착지로 바로 안내해요. 중간에 들를 곳은 아래 지점마다 있는 &quot;티맵&quot; 버튼으로 하나씩 보내주세요.</p>
          )}
          {approx && <p className="nav-hint">점선 원 지점은 정확한 장소를 못 찾아서 그 지역 중심으로 찍은 대략적인 위치예요.</p>}
        </div>

        <div className="panel">
          <ol className="stops">
            {visible.map(({ s, i }) => {
              const located = s.lat !== undefined && s.lng !== undefined;
              const target = located ? { name: s.placeName ?? s.name, lat: s.lat!, lng: s.lng! } : null;
              return (
                <li key={i} className={`stop ${active === i ? "active" : ""}`} onClick={() => select(i)}>
                  <span className={`num ${s.precision === "area" && !s.areaLevel ? "area" : !located ? "none" : ""}`}>{i + 1}</span>
                  <div>
                    <div className="stop-name">
                      {s.name}
                      {s.recommended && <span className="badge badge-pick">억텐션 추천</span>}
                      {s.rating !== undefined && (
                        <span className="badge badge-rating" title={s.ratingText}>
                          ★ {s.rating}
                        </span>
                      )}
                    </div>
                    {(s.placeName || s.address) && (
                      <div className="stop-sub">
                        {s.placeName && s.placeName !== s.name ? `${s.placeName} · ` : ""}
                        {s.address}
                      </div>
                    )}
                    {s.comment && <div className="stop-comment">억텐션 한줄평 · {s.comment}</div>}
                    <div className="stop-row">
                      <button
                        className="time"
                        style={{ border: 0, cursor: "pointer" }}
                        onClick={(e) => {
                          e.stopPropagation();
                          select(i, true);
                        }}
                        title="이 장면부터 영상 재생"
                      >
                        ▶ {s.t}
                      </button>
                      {cat === "all" && <span className="badge badge-cat">{categoryLabel(categoryOf(s))}</span>}
                      <AccessBadge stop={s} />
                      {s.precision === "area" && <span className="badge badge-approx">{s.areaLevel ? "지역 전체" : "대략적인 위치"}</span>}
                      {target && (
                        <>
                          <a className="mini-link" href={kakaoToUrl(target)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                            {isMobile ? "카카오" : "여기로 카카오 길안내"}
                          </a>
                          {isMobile && (
                            <>
                              <a className="mini-link" href={naverToUrl(target, siteUrl)} onClick={(e) => e.stopPropagation()}>
                                네이버
                              </a>
                              <a className="mini-link" href={tmapToUrl(target)} onClick={(e) => e.stopPropagation()}>
                                티맵
                              </a>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}
