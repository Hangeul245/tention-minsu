import { env } from "./env";

const API = "https://www.googleapis.com/youtube/v3";

export interface VideoInfo {
  id: string;
  title: string;
  description: string;
  publishedAt: string;
  thumbnail?: string;
  durationSec: number;
}

async function api<T>(path: string, params: Record<string, string>): Promise<T> {
  const qs = new URLSearchParams({ ...params, key: env("YOUTUBE_API_KEY") });
  const res = await fetch(`${API}/${path}?${qs}`);
  if (!res.ok) throw new Error(`YouTube API ${path} ${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

/** ISO 8601 기간(PT16M40S) → 초 */
function parseDuration(iso: string): number {
  const m = iso.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  const [, d, h, mi, s] = m.map((x) => parseInt(x ?? "0", 10));
  return d * 86400 + h * 3600 + mi * 60 + s;
}

export async function getVideo(id: string): Promise<VideoInfo> {
  type Res = {
    items: {
      id: string;
      snippet: {
        title: string;
        description: string;
        publishedAt: string;
        thumbnails: Record<string, { url: string }>;
      };
      contentDetails: { duration: string };
    }[];
  };
  const data = await api<Res>("videos", { part: "snippet,contentDetails", id });
  const v = data.items[0];
  if (!v) throw new Error(`영상을 찾을 수 없어요: ${id}`);
  const th = v.snippet.thumbnails;
  return {
    id: v.id,
    title: v.snippet.title,
    description: v.snippet.description,
    publishedAt: v.snippet.publishedAt,
    thumbnail: (th.maxres ?? th.high ?? th.medium ?? th.default)?.url,
    durationSec: parseDuration(v.contentDetails.duration),
  };
}

/** @억텐션 같은 핸들 → 채널 ID (UC...) */
export async function resolveChannelId(): Promise<string> {
  const fixed = env("YOUTUBE_CHANNEL_ID", false);
  if (fixed) return fixed;
  const handle = env("YOUTUBE_CHANNEL_HANDLE");
  type Res = { items?: { id: string }[] };
  const data = await api<Res>("channels", { part: "id", forHandle: handle });
  const id = data.items?.[0]?.id;
  if (!id) throw new Error(`채널을 찾을 수 없어요: ${handle}`);
  console.log(`채널 ID: ${id}  (.env 의 YOUTUBE_CHANNEL_ID 에 넣어두면 매번 조회하지 않아요)`);
  return id;
}

/**
 * 채널 RSS 피드로 최신 영상 ID를 가져온다. (API 할당량을 쓰지 않음, 최근 15개)
 */
export async function latestVideoIds(channelId: string): Promise<string[]> {
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`);
  if (!res.ok) throw new Error(`RSS ${res.status}`);
  const xml = await res.text();
  return [...xml.matchAll(/<yt:videoId>([^<]+)<\/yt:videoId>/g)].map((m) => m[1]);
}

/**
 * 채널에 올라간 영상 전체 ID (최신순). 업로드 재생목록을 50개씩 넘겨가며 읽는다.
 * playlistItems 호출 1번에 할당량 1이라 수백 개여도 부담 없음.
 */
export async function allUploadIds(channelId: string, limit = 2000): Promise<string[]> {
  type Ch = { items?: { contentDetails: { relatedPlaylists: { uploads: string } } }[] };
  const ch = await api<Ch>("channels", { part: "contentDetails", id: channelId });
  const uploads = ch.items?.[0]?.contentDetails.relatedPlaylists.uploads;
  if (!uploads) throw new Error("업로드 재생목록을 찾을 수 없어요");

  type Page = { items: { contentDetails: { videoId: string } }[]; nextPageToken?: string };
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const params: Record<string, string> = { part: "contentDetails", playlistId: uploads, maxResults: "50" };
    if (pageToken) params.pageToken = pageToken;
    const page = await api<Page>("playlistItems", params);
    ids.push(...page.items.map((i) => i.contentDetails.videoId));
    pageToken = page.nextPageToken;
  } while (pageToken && ids.length < limit);
  return ids;
}
