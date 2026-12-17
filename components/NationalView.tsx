"use client";

import { useEffect, useMemo, useState } from "react";
import KakaoMap, { loadKakao, type MapPoint } from "./KakaoMap";
import { dirLabel, parseRefs, plan as makePlan, toGpx, type Dir, type Plan, type PlanError, type RoadData, type RoadMeta } from "@/lib/national";

type Mode = "auto" | "manual" | "start";
interface Start {
  name: string;
  lat: number;
  lng: number;
}

const SPACING = [
  { km: 4, label: "촘촘하게", hint: "국도에서 덜 벗어나요" },
  { km: 8, label: "보통", hint: "" },
  { km: 15, label: "덜 끊기게", hint: "구간 수가 줄어요" },
];

function errorText(e: PlanError): string {
  if (e.kind === "missing") return `${e.ref}번 국도 데이터가 없어요.`;
  if (e.kind === "noMeet") return `${e.from}번과 ${e.to}번 국도는 만나는 곳이 없어요. 둘을 잇는 국도를 사이에 넣어주세요.`;
  return `${e.from}번 국도를 ${e.toward}으로 가면 ${e.to}번 국도를 만나지 않아요. 방향을 바꿔보세요.`;
}

export default function NationalView({ roads, siteUrl }: { roads: RoadMeta[]; siteUrl: string }) {
  const byRef = useMemo(() => Object.fromEntries(roads.map((r) => [r.ref, r])), [roads]);
  const [text, setText] = useState("");
  const [mode, setMode] = useState<Mode>("auto");
  const [dirs, setDirs] = useState<Record<string, Dir | null>>({});
  const [start, setStart] = useState<Start | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Start[]>([]);
  const [spacing, setSpacing] = useState(8);
  const [data, setData] = useState<Record<string, RoadData>>({});
  const [result, setResult] = useState<Plan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [places, setPlaces] = useState<string[]>([]);
  const [isMobile, setIsMobile] = useState(false);
  const [autoRun, setAutoRun] = useState(false);

  const refs = useMemo(() => parseRefs(text), [text]);
  const unknown = refs.filter((r) => !byRef[r]);
  const valid = refs.filter((r) => byRef[r]);

  useEffect(() => {
    setIsMobile(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
    const q = new URLSearchParams(window.location.search).get("roads");
    if (q) {
      setText(parseRefs(q).join(", "));
      setAutoRun(true);
    }
  }, []);

  const add = (ref: string) => setText([...refs, ref].join(", "));
  const removeAt = (i: number) => setText(refs.filter((_, j) => j !== i).join(", "));

  async function run() {
    if (!valid.length || unknown.length) return;
    if (mode === "start" && !start) {
      setError("출발지를 먼저 정해주세요.");
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    setPlaces([]);
    try {
      const need = valid.filter((r) => !data[r]);
      const loaded = await Promise.all(
        need.map(async (r) => {
          const res = await fetch(`/national/${r}.json`);
          if (!res.ok) throw new Error(`${r}번 국도 데이터를 못 불러왔어요.`);
          return (await res.json()) as RoadData;
        }),
      );
      const all = { ...data, ...Object.fromEntries(loaded.map((d) => [d.ref, d])) };
      setData(all);
      const out = makePlan({
        refs: valid,
        roads: all,
        mode,
        dirs: valid.map((r, i) => (mode === "manual" ? dirs[`${i}:${r}`] ?? 1 : i === valid.length - 1 ? dirs[`${i}:${r}`] ?? null : null)),
        start: mode === "start" ? start ?? undefined : undefined,
        spacingKm: spacing,
        appname: siteUrl,
      });
      if ("kind" in out) setError(errorText(out));
      else {
        setResult(out);
        if (window.innerWidth <= 900) setTimeout(() => document.querySelector(".nat-result")?.scrollIntoView({ behavior: "smooth" }), 50);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (autoRun && valid.length) {
      setAutoRun(false);
      run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, valid.length]);

  // 갈아타는 곳 동네 이름
  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
    if (!result || !key) return;
    const switches = result.legs.filter((l) => l.switchAt);
    if (!switches.length) return;
    let cancelled = false;
    loadKakao(key)
      .then(() => {
        const geocoder = new window.kakao.maps.services.Geocoder();
        return Promise.all(
          switches.map(
            (l) =>
              new Promise<string>((resolve) =>
                geocoder.coord2RegionCode(l.switchAt![1], l.switchAt![0], (res: { region_type: string; region_2depth_name: string; region_3depth_name: string }[], status: string) => {
                  const d = status === "OK" ? res.find((x) => x.region_type === "H") ?? res[0] : null;
                  resolve(d ? `${d.region_2depth_name} ${d.region_3depth_name}`.trim() : "");
                }),
              ),
          ),
        );
      })
      .then((names) => !cancelled && setPlaces(names))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [result]);

  function search() {
    const key = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
    if (!key || !query.trim()) return;
    loadKakao(key).then(() => {
      new window.kakao.maps.services.Places().keywordSearch(query, (res: { place_name: string; x: string; y: string }[], status: string) => {
        setResults(status === "OK" ? res.slice(0, 5).map((p) => ({ name: p.place_name, lat: +p.y, lng: +p.x })) : []);
      });
    });
  }

  function here() {
    navigator.geolocation?.getCurrentPosition(
      (pos) => setStart({ name: "내 위치", lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setError("위치를 가져오지 못했어요. 브라우저 위치 권한을 확인해주세요."),
    );
  }

  function downloadGpx() {
    if (!result) return;
    const blob = new Blob([toGpx(result)], { type: "application/gpx+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `국도-${valid.join("-")}.gpx`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const path = useMemo(() => {
    if (!result) return undefined;
    const all = result.legs.flatMap((l) => l.pts);
    const step = Math.max(1, Math.ceil(all.length / 4000));
    return all.filter((_, i) => i % step === 0 || i === all.length - 1);
  }, [result]);

  const pins: MapPoint[] = useMemo(() => {
    if (!result) return [];
    const first = result.start ? [result.start.lat, result.start.lng] : result.legs[0].pts[0];
    const lastLeg = result.legs[result.legs.length - 1];
    const end = lastLeg.pts[lastLeg.pts.length - 1];
    const sw = result.legs.filter((l) => l.switchAt).map((l, i) => ({ key: i + 1, label: String(i + 1), lat: l.switchAt![0], lng: l.switchAt![1] }));
    return [{ key: 0, label: "출", lat: first[0], lng: first[1] }, ...sw, { key: 99, label: "끝", lat: end[0], lng: end[1] }];
  }, [result]);

  const dirPicker = (ref: string, i: number) => {
    const r = byRef[ref];
    const k = `${i}:${ref}`;
    return (
      <div className="nat-dir" key={k}>
        <span className="nat-dir-ref">{ref}번</span>
        <button className="chip" aria-pressed={!dirs[k] && mode !== "manual"} hidden={mode === "manual"} onClick={() => setDirs({ ...dirs, [k]: null })}>
          알아서
        </button>
        {([1, -1] as Dir[]).map((d) => (
          <button key={d} className="chip" aria-pressed={dirs[k] === d || (mode === "manual" && !dirs[k] && d === 1)} onClick={() => setDirs({ ...dirs, [k]: d })}>
            {dirLabel(r, d)}
          </button>
        ))}
      </div>
    );
  };

  if (!roads.length) return <div className="empty">국도 데이터를 아직 받지 못했어요.</div>;

  return (
    <div className="picks-layout nat">
      <div className="nat-form">
        <section className="panel">
          <h2>1. 탈 국도를 순서대로</h2>
          <input
            className="search nat-input"
            inputMode="numeric"
            placeholder="예: 1, 3, 5, 7, 9"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {refs.length > 0 && (
            <div className="nat-seq">
              {refs.map((r, i) => (
                <span key={`${i}:${r}`} className={`nat-seq-item ${byRef[r] ? "" : "bad"}`}>
                  {i > 0 && <i>→</i>}
                  <button onClick={() => removeAt(i)} title="빼기">
                    {r}번 <small>×</small>
                  </button>
                </span>
              ))}
            </div>
          )}
          {unknown.length > 0 && <p className="nav-hint warn">{unknown.join(", ")}번은 국도 목록에 없어요.</p>}
          <details className="nat-all">
            <summary>국도 목록에서 고르기 ({roads.length}개)</summary>
            <div className="nat-roads">
              {roads.map((r) => (
                <button key={r.ref} className="nat-road" onClick={() => add(r.ref)}>
                  <b>{r.ref}번</b>
                  <span>
                    {r.a && r.b ? `${r.a}–${r.b}` : ""} {r.km}km
                  </span>
                </button>
              ))}
            </div>
          </details>
        </section>

        <section className="panel">
          <h2>2. 출발과 방향</h2>
          <div className="seg-toggle">
            {(
              [
                ["auto", "알아서"],
                ["manual", "국도마다 방향"],
                ["start", "출발지 정하기"],
              ] as [Mode, string][]
            ).map(([m, label]) => (
              <button key={m} className={mode === m ? "on" : ""} onClick={() => setMode(m)}>
                {label}
              </button>
            ))}
          </div>
          {mode === "auto" && <p className="nav-hint">첫 국도는 다음 국도에서 먼 쪽 끝에서 출발해요. 갈아탈 때는 다음 국도와 가까운 쪽으로 가요.</p>}
          {mode === "manual" && <p className="nav-hint">국도마다 어느 쪽으로 달릴지 골라요. 그 방향으로 가다가 다음 국도를 처음 만나는 곳에서 갈아타요.</p>}
          {mode === "start" && (
            <div className="nat-start">
              <div className="nat-start-row">
                <button className="btn btn-ghost" onClick={here}>
                  내 위치에서
                </button>
                <input className="search" placeholder="출발지 검색 (예: 목포역)" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} />
                <button className="btn btn-ghost" onClick={search}>
                  찾기
                </button>
              </div>
              {results.length > 0 && (
                <ul className="nat-results">
                  {results.map((r) => (
                    <li key={`${r.lat},${r.lng}`}>
                      <button
                        onClick={() => {
                          setStart(r);
                          setResults([]);
                        }}
                      >
                        {r.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {start && <p className="nav-hint">출발지: <b>{start.name}</b>. 여기서 첫 국도의 가장 가까운 곳으로 들어가요.</p>}
            </div>
          )}
          {valid.length > 0 && (
            <div className="nat-dirs">
              {mode === "manual" ? valid.map((r, i) => dirPicker(r, i)) : dirPicker(valid[valid.length - 1], valid.length - 1)}
              {mode !== "manual" && <p className="nav-hint">마지막 국도는 어느 쪽 끝까지 갈지 고를 수 있어요.</p>}
            </div>
          )}
        </section>

        <section className="panel">
          <h2>3. 경유지 간격</h2>
          <div className="seg-toggle">
            {SPACING.map((s) => (
              <button key={s.km} className={spacing === s.km ? "on" : ""} onClick={() => setSpacing(s.km)}>
                {s.label} <small>{s.km}km</small>
              </button>
            ))}
          </div>
          <p className="nav-hint">국도 위에 이 간격으로 경유지를 찍어요. 촘촘할수록 내비가 국도를 덜 벗어나지만, 길찾기 한 번에 경유지가 5개까지라 구간이 늘어나요.</p>
        </section>

        <button className="btn btn-red nat-go" disabled={!valid.length || unknown.length > 0 || busy} onClick={run}>
          {busy ? "경로 만드는 중…" : "국도 경로 만들기"}
        </button>
        {error && <p className="nav-hint warn">{error}</p>}
      </div>

      <div className="nat-result">
        <KakaoMap points={pins} path={path} height={isMobile ? 320 : 460} />
        {result && (
          <>
            <div className="panel nat-summary">
              <h2>
                {result.legs.map((l) => `${l.ref}번`).join(" → ")} · 약 {Math.round(result.km)}km
              </h2>
              <ol className="nat-steps">
                {result.legs.map((l, i) => (
                  <li key={i}>
                    <b>{l.ref}번 국도</b> {dirLabel(byRef[l.ref], l.dir)} · {Math.round(l.km)}km
                    {l.switchAt && (
                      <span className="nat-switch">
                        → {places[i] ? `${places[i]}에서 ` : ""}
                        {result.legs[i + 1].ref}번 국도로 갈아타기 ({i + 1})
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </div>
            <div className="panel nav-box">
              <h2>내비로 보내기</h2>
              {result.segments.map((s, i) => (
                <div className="seg" key={i}>
                  <span className="seg-label">
                    {result.segments.length > 1 ? `${i + 1}구간` : "전체"} {s.from}→{s.to}
                  </span>
                  <a className="btn btn-kakao" href={s.kakao} target="_blank" rel="noreferrer">
                    카카오맵
                  </a>
                  <a className="btn btn-naver" href={s.naver} aria-disabled={!isMobile} title={isMobile ? "" : "네이버지도 앱이 깔린 휴대폰에서 눌러주세요"}>
                    네이버지도
                  </a>
                </div>
              ))}
              <p className="nav-hint">
                경유지 {result.waypoints.length}개를 {result.segments.length}구간으로 나눴어요. 한 구간이 끝나면 다음 구간을 눌러주세요.
              </p>
              <button className="btn btn-ghost nat-gpx" onClick={downloadGpx}>
                GPX 파일 받기
              </button>
              <p className="nav-hint">GPX는 경유지 개수 제한 없이 국도 선을 그대로 담은 파일이에요. OsmAnd처럼 경로 파일을 따라가는 앱에 넣어 쓰면 돼요.</p>
              <p className="nav-hint">국도가 시내 한가운데를 지나는 곳은 시내를 통과해요. 내비는 경유지 사이 길을 스스로 찾아서 가끔 국도를 벗어날 수 있어요. 티맵은 경유지를 받지 못해서 여기선 빠져 있어요.</p>
            </div>
          </>
        )}
        <p className="nat-credit">
          국도 선 데이터 ©{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            OpenStreetMap 기여자
          </a>
        </p>
      </div>
    </div>
  );
}
