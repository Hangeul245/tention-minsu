"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

export interface VideoItem {
  id: string;
  title: string;
  date: string;
  tags: string[];
  thumbnail: string;
  stopCount: number;
  path: string;
}

export default function VideoGrid({ items }: { items: VideoItem[] }) {
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);

  const topTags = useMemo(() => {
    const count = new Map<string, number>();
    items.forEach((v) => v.tags.forEach((t) => count.set(t, (count.get(t) ?? 0) + 1)));
    return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t]) => t);
  }, [items]);

  const shown = items.filter((v) => {
    if (tag && !v.tags.includes(tag)) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (v.title + " " + v.path + " " + v.tags.join(" ")).toLowerCase().includes(q);
  });

  return (
    <>
      <div className="toolbar">
        <input
          className="search"
          placeholder="영상 제목이나 지명으로 찾기 (예: 철원, 통일대교)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="chip" aria-pressed={tag === null} onClick={() => setTag(null)}>
          전체
        </button>
        {topTags.map((t) => (
          <button key={t} className="chip" aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)}>
            #{t}
          </button>
        ))}
      </div>

      <div className="grid">
        {shown.map((v) => (
          <Link key={v.id} href={`/v/${v.id}`} className="card">
            <div className="thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={v.thumbnail} alt="" loading="lazy" />
              <span className="stop-count">{v.stopCount}곳</span>
            </div>
            <div className="card-body">
              <div className="card-title">{v.title}</div>
              <div className="route-line">{v.path}</div>
              <div className="card-meta">
                <span>{v.date.replaceAll("-", ".")}</span>
                {v.tags.slice(0, 3).map((t) => (
                  <span key={t} className="tag">
                    {t}
                  </span>
                ))}
              </div>
            </div>
          </Link>
        ))}
        {shown.length === 0 && <div className="empty">검색 결과가 없어요.</div>}
      </div>
    </>
  );
}
