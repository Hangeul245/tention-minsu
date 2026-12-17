"use client";

import { useEffect, useRef, useState } from "react";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    kakao: any;
  }
}

export interface MapPoint {
  key: number; // 지점 순서 (0부터)
  label: string; // 마커에 표시할 번호
  lat: number;
  lng: number;
  approx?: boolean; // 대략적인 위치
  review?: boolean; // 검수 필요
}

let loader: Promise<void> | null = null;

export function loadKakao(appKey: string): Promise<void> {
  if (typeof window === "undefined") return Promise.reject();
  if (window.kakao?.maps?.LatLng) return Promise.resolve();
  if (!loader) {
    loader = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${appKey}&autoload=false&libraries=services`;
      s.async = true;
      s.onload = () => window.kakao.maps.load(() => resolve());
      s.onerror = () => {
        loader = null;
        reject(new Error("카카오맵 SDK를 불러오지 못했어요"));
      };
      document.head.appendChild(s);
    });
  }
  return loader;
}

interface Props {
  points: MapPoint[];
  active?: number | null;
  onSelect?: (key: number) => void;
  /** 지도를 클릭했을 때 (검수 화면에서 좌표 찍기용) */
  onMapClick?: (lat: number, lng: number) => void;
  height?: number;
  /** 지점을 잇는 직선 대신 이 선을 그린다 (국도 경로 등) */
  path?: [number, number][];
}

export default function KakaoMap({ points, active, onSelect, onMapClick, height = 380, path: linePath }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const layers = useRef<any[]>([]);
  const clickHandler = useRef(onMapClick);
  const selectHandler = useRef(onSelect);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const appKey = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;

  clickHandler.current = onMapClick;
  selectHandler.current = onSelect;

  // 지도 생성
  useEffect(() => {
    if (!appKey) {
      setError("NEXT_PUBLIC_KAKAO_JS_KEY 가 설정되지 않아서 지도를 표시할 수 없어요.");
      return;
    }
    let cancelled = false;
    loadKakao(appKey)
      .then(() => {
        if (cancelled || !box.current) return;
        const { maps } = window.kakao;
        map.current = new maps.Map(box.current, { center: new maps.LatLng(37.9, 127.5), level: 10 });
        map.current.addControl(new maps.ZoomControl(), maps.ControlPosition.RIGHT);
        maps.event.addListener(map.current, "click", (e: any) => {
          clickHandler.current?.(e.latLng.getLat(), e.latLng.getLng());
        });
        setReady(true);
      })
      .catch(() =>
        setError("카카오맵을 불러오지 못했어요. JavaScript 키와 'JavaScript SDK 도메인'에 이 주소가 등록됐는지 확인하세요."),
      );
    return () => {
      cancelled = true;
    };
  }, [appKey]);

  // 마커 + 선 그리기
  useEffect(() => {
    if (!ready || !map.current) return;
    const { maps } = window.kakao;
    layers.current.forEach((l) => l.setMap(null));
    layers.current = [];
    if (!points.length && !linePath?.length) return;

    const path = points.map((p) => new maps.LatLng(p.lat, p.lng));
    const line = new maps.Polyline({
      path: linePath?.length ? linePath.map(([la, ln]) => new maps.LatLng(la, ln)) : path,
      strokeWeight: 4,
      strokeColor: "#e3262e",
      strokeOpacity: 0.7,
      strokeStyle: "solid",
    });
    line.setMap(map.current);
    layers.current.push(line);

    points.forEach((p, i) => {
      const el = document.createElement("div");
      el.className = ["pin", p.approx && "area", p.review && "review", p.key === active && "active"].filter(Boolean).join(" ");
      el.textContent = p.label;
      el.title = p.approx ? "대략적인 위치" : "";
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        selectHandler.current?.(p.key);
      });
      const overlay = new maps.CustomOverlay({ position: path[i], content: el, zIndex: p.key === active ? 10 : 1 });
      overlay.setMap(map.current);
      layers.current.push(overlay);
    });
  }, [ready, points, active, linePath]);

  // 처음/지점 목록이 바뀌면 전체가 보이게
  const signature = points.map((p) => `${p.lat},${p.lng}`).join("|") + `|${linePath?.length ?? 0}`;
  useEffect(() => {
    if (!ready || !map.current || (!points.length && !linePath?.length)) return;
    const { maps } = window.kakao;
    if (linePath?.length) {
      const bounds = new maps.LatLngBounds();
      linePath.forEach(([la, ln]) => bounds.extend(new maps.LatLng(la, ln)));
      map.current.setBounds(bounds, 40, 40, 40, 40);
      return;
    }
    if (points.length === 1) {
      map.current.setCenter(new maps.LatLng(points[0].lat, points[0].lng));
      map.current.setLevel(7);
      return;
    }
    const bounds = new maps.LatLngBounds();
    points.forEach((p) => bounds.extend(new maps.LatLng(p.lat, p.lng)));
    map.current.setBounds(bounds, 40, 40, 40, 40);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signature]);

  // 선택한 지점으로 이동
  useEffect(() => {
    if (!ready || !map.current || active == null) return;
    const p = points.find((x) => x.key === active);
    if (p) map.current.panTo(new window.kakao.maps.LatLng(p.lat, p.lng));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, active]);

  return (
    <div className="map" style={{ height }} ref={box}>
      {error && <div className="map-empty">{error}</div>}
    </div>
  );
}
