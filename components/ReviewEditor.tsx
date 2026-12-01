"use client";

import { useMemo, useState } from "react";
import type { Access, Route, Stop } from "@/lib/types";
import KakaoMap, { type MapPoint } from "./KakaoMap";

interface Place {
  place_name: string;
  address_name: string;
  road_address_name: string;
  category_name: string;
  place_url: string;
  x: string;
  y: string;
}

const STATUS_LABEL = { auto: "자동", review: "검수 필요", approved: "승인" } as const;

export default function ReviewEditor({ route }: { route: Route }) {
  const [stops, setStops] = useState<Stop[]>(route.stops);
  const [active, setActive] = useState<number | null>(() => {
    const i = route.stops.findIndex((s) => s.status === "review");
    return i >= 0 ? i : route.stops.length ? 0 : null;
  });
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [dirty, setDirty] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const points: MapPoint[] = useMemo(
    () =>
      stops.flatMap((s, i) =>
        s.lat !== undefined && s.lng !== undefined
          ? [{ key: i, label: String(i + 1), lat: s.lat, lng: s.lng, approx: s.precision === "area", review: s.status === "review" }]
          : [],
      ),
    [stops],
  );

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 1800);
  }

  function update(i: number, patch: Partial<Stop>) {
    setStops((prev) => prev.map((s, j) => (j === i ? { ...s, ...patch } : s)));
    setDirty(true);
  }

  function open(i: number) {
    setActive(i);
    setResults([]);
    setQuery(stops[i].q?.[0] ?? stops[i].name);
  }

  async function search() {
    if (!query.trim()) return;
    const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
    const data = await res.json();
    if (!res.ok) return flash(`검색 실패: ${data.error ?? res.status}`);
    setResults(data.documents ?? []);
    if (!data.documents?.length) flash("검색 결과 없음 — 지도를 직접 클릭해서 찍어도 돼요");
  }

  function pick(p: Place) {
    if (active == null) return;
    update(active, {
      lat: +p.y,
      lng: +p.x,
      placeName: p.place_name,
      address: p.road_address_name || p.address_name,
      placeUrl: p.place_url,
      precision: "place",
      status: "approved",
    });
    setResults([]);
  }

  function clickMap(lat: number, lng: number) {
    if (active == null) return;
    update(active, {
      lat: +lat.toFixed(6),
      lng: +lng.toFixed(6),
      placeName: undefined,
      placeUrl: undefined,
      address: "지도에서 직접 지정",
      precision: "manual",
      status: "approved",
    });
    flash(`${active + 1}번 위치를 지도에서 찍었어요`);
  }

  function remove(i: number) {
    if (!confirm(`${i + 1}번 "${stops[i].name}" 지점을 루트에서 뺄까요?`)) return;
    setStops((prev) => prev.filter((_, j) => j !== i));
    setActive(null);
    setDirty(true);
  }

  function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= stops.length) return;
    setStops((prev) => {
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
    setActive(j);
    setDirty(true);
  }

  async function save() {
    const res = await fetch(`/api/review/${route.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stops }),
    });
    if (res.ok) {
      setDirty(false);
      flash("저장했어요");
    } else flash("저장 실패");
  }

  return (
    <>
      <div className="review-note">
        지점을 고른 뒤 ① 장소를 검색해서 고르거나 ② 지도를 클릭해서 위치를 찍으면 승인 처리돼요. 다 고치고 나서 <b>저장</b>을 눌러야 파일에 반영돼요.
      </div>
      <div className="layout">
        <div className="sticky">
          <div className="panel">
            <KakaoMap points={points} active={active} onSelect={open} onMapClick={clickMap} height={520} />
          </div>
          <button className="btn btn-kakao" onClick={save} aria-disabled={!dirty} style={{ flex: "none" }}>
            {dirty ? "저장" : "저장됨"}
          </button>
        </div>

        <div className="panel">
          <ul className="review-list">
            {stops.map((s, i) => (
              <li key={i} className={`review-item ${active === i ? "active" : ""}`}>
                <header onClick={() => open(i)}>
                  <span className={`num ${s.precision === "area" ? "area" : s.lat === undefined ? "none" : ""}`}>{i + 1}</span>
                  <div style={{ flex: 1 }}>
                    <div className="stop-name">{s.name}</div>
                    <div className="stop-sub">
                      {s.t} · {s.placeName ?? s.address ?? "좌표 없음"}
                    </div>
                  </div>
                  <span className={`status status-${s.status}`}>{STATUS_LABEL[s.status]}</span>
                </header>

                {active === i && (
                  <div>
                    {s.note && <div className="stop-sub" style={{ marginTop: 8 }}>AI 근거: {s.note}</div>}
                    <div className="review-actions">
                      <input className="small-input" value={s.name} onChange={(e) => update(i, { name: e.target.value })} title="표시 이름" />
                      <select
                        className="small-input"
                        style={{ flex: "0 0 150px" }}
                        value={s.access}
                        onChange={(e) => update(i, { access: e.target.value as Access })}
                      >
                        <option value="unknown">진입 여부 모름</option>
                        <option value="open">일반 차량 가능</option>
                        <option value="tour">투어·출입신청 필요</option>
                        <option value="restricted">출입 통제</option>
                      </select>
                    </div>
                    <div className="review-actions">
                      <input
                        className="small-input"
                        value={query}
                        placeholder="카카오맵 장소 검색"
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && search()}
                      />
                      <button className="btn btn-ghost" onClick={search}>
                        검색
                      </button>
                    </div>
                    {results.length > 0 && (
                      <ul className="results">
                        {results.map((p, k) => (
                          <li key={k} onClick={() => pick(p)}>
                            <b>{p.place_name}</b> <span className="stop-sub">{p.road_address_name || p.address_name}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="review-actions">
                      {s.lat !== undefined && s.status !== "approved" && (
                        <button className="btn btn-naver" onClick={() => update(i, { status: "approved" })}>
                          이 위치 맞음 (승인)
                        </button>
                      )}
                      <button className="btn btn-ghost" onClick={() => move(i, -1)}>
                        ↑
                      </button>
                      <button className="btn btn-ghost" onClick={() => move(i, 1)}>
                        ↓
                      </button>
                      <button className="btn btn-ghost" onClick={() => remove(i)} style={{ color: "var(--sign-red)" }}>
                        지점 빼기
                      </button>
                      {s.placeUrl && (
                        <a className="btn btn-ghost" href={s.placeUrl} target="_blank" rel="noreferrer">
                          카카오맵 상세
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {toast && <div className="toast">{toast}</div>}
    </>
  );
}
