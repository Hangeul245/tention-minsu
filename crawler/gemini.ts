import type { Chapter } from "../lib/types";
import { env } from "./env";
import type { DraftStop } from "./geocode";
import type { VideoInfo } from "./youtube";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
/** 무료 한도는 모델마다 따로라서, 한 모델이 막히면 다음 모델로 넘어간다 */
const FALLBACK_MODELS = ["gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.5-flash"];

const schema = {
  type: "OBJECT",
  properties: {
    stops: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          t: { type: "STRING", description: "이 장소가 나오는 영상 시간 MM:SS (가능하면 챕터 시작 시간)" },
          name: { type: "STRING", description: "사람이 읽을 짧은 장소 이름. 예: '철원 국도 3호선 종점'" },
          area: { type: "STRING", description: "시/군/구 또는 읍/면 이름 하나. 예: '철원군', '김화읍', '파주시'" },
          queries: {
            type: "ARRAY",
            items: { type: "STRING" },
            description: "카카오맵 장소 검색에 그대로 넣을 검색어, 정확한 것부터. 예: ['통일대교'], ['용양보']",
          },
          access: {
            type: "STRING",
            enum: ["open", "tour", "restricted", "unknown"],
            description: "open=일반 차량 진입 가능, tour=투어·출입 신청 필요(민통선 안 등), restricted=출입 통제, unknown=모름",
          },
          confidence: { type: "NUMBER", description: "위치를 얼마나 확신하는지 0~1" },
          evidence: { type: "STRING", description: "근거: 자막에서 들은 말, 화면 속 표지판·이정표·내비 화면 등" },
          category: {
            type: "STRING",
            enum: ["drive", "food", "stay", "spot"],
            description:
              "drive=달려온 길(도로·고개·다리·해안도로·휴게소·그냥 지나간 도시), food=먹어온 길(식당·카페·시장에서 먹은 곳), stay=숙소(호텔·펜션·캠핑장·차박지), spot=들른 곳(관광지·마을·그 외)",
          },
          ratingScore: { type: "NUMBER", nullable: true, description: "억텐션이 이 장소에 직접 매긴 점수. 매기지 않았으면 null" },
          ratingScale: { type: "NUMBER", nullable: true, description: "그 점수의 만점 (5, 10, 100 등). 점수가 없으면 null" },
          ratingText: { type: "STRING", nullable: true, description: "점수를 말한 표현 그대로 짧게. 예: '10점 만점에 9점'. 없으면 null" },
          recommended: { type: "BOOLEAN", nullable: true, description: "억텐션이 이 장소를 직접 추천하거나 꼭 가보라고 했으면 true. 아니면 null" },
          comment: {
            type: "STRING",
            nullable: true,
            description: "억텐션의 평가를 25자 안팎으로 요약 (말을 그대로 옮기지 말고 요약). 평가가 없으면 null",
          },
        },
        required: ["t", "name", "area", "queries", "access", "confidence", "evidence", "category"],
      },
    },
  },
  required: ["stops"],
};

function buildPrompt(video: VideoInfo, chapters: Chapter[], withVideo: boolean, hints?: DraftStop[]): string {
  const hintText = hints?.length
    ? `\n[사람이 미리 정리한 대략적인 경로]\n${hints.map((h) => `${h.t} ${h.name}${h.area ? ` (${h.area})` : ""}`).join("\n")}\n` +
      "이건 뼈대일 뿐이야. 이 지점들은 유지하되, 영상에서 실제로 들른 구체적인 장소를 사이사이에 더 넣어줘.\n" +
      "예: '교도소 근처 아파트' 영상이면 교도소뿐 아니라 실제로 찾아간 아파트 단지 이름까지.\n" +
      "아파트·식당·가게는 화면 속 간판이나 단지 표지판, 말한 이름을 근거로 정확한 상호/단지명을 써.\n"
    : "";
  const chapterText = chapters.length
    ? chapters.map((c) => `${c.t} ${c.region ? `[${c.region}] ` : ""}${c.title}`).join("\n")
    : "(타임라인 없음)";
  return `너는 한국 드라이브·여행 유튜버 '억텐션'의 영상에서 실제로 방문한 장소를 뽑아 지도 루트를 만드는 도우미야.
${withVideo ? "첨부한 영상의 말(자막)과 화면(도로 표지판, 이정표, 간판, 내비게이션 화면)을 근거로 삼아." : "영상은 볼 수 없으니 제목, 설명란, 타임라인만 보고 판단해. 확실하지 않으면 confidence를 낮게 줘."}

[제목]
${video.title}

[타임라인]
${chapterText}

[설명란]
${video.description.slice(0, 3000)}
${hintText}
규칙:
- 영상 순서대로, 실제로 차를 타고 들른 지점만 넣어. 인트로·마무리·잡담 챕터처럼 장소가 아닌 것은 빼.
- 한 챕터에 장소가 여러 곳이면 나눠도 되고, 같은 장소가 이어지면 하나로 합쳐.
- [철원] 같은 대괄호는 지역 구분이야. 다음 대괄호가 나오기 전까지 같은 지역으로 봐.
- queries 에는 카카오맵에서 검색했을 때 바로 그 장소가 나올 만한 공식 이름을 넣어 (다리, 댐, 습지, 휴게소, 식당 상호, 해변 이름 등).
  도로 끝이나 이름 없는 지점처럼 검색어가 없으면 빈 배열로 두고 area 를 최대한 좁게 써.
- 민통선·DMZ 안쪽처럼 일반인이 마음대로 못 들어가는 곳은 access 를 tour 나 restricted 로 표시해.
- 지어내지 마. 근거가 약하면 confidence 를 0.5 아래로 줘.
- 점수(ratingScore)와 추천(recommended)은 억텐션이 영상에서 직접 점수를 매기거나 "추천", "꼭 가보세요", "여기 진짜 좋다"처럼
  분명하게 말한 경우에만 채워. 분위기로 짐작해서 넣지 말고, 아니면 null 로 둬.
- category 는 그 지점에서 실제로 한 일 기준이야. 휴게소에서 밥을 먹었으면 food, 그냥 쉬었으면 drive. 잠을 잔 곳은 stay.
- comment 는 억텐션의 평가를 짧게 요약한 것이어야 해. 말을 길게 그대로 옮기지 마.`;
}

interface GeminiStop {
  t: string;
  name: string;
  area: string;
  queries: string[];
  access: DraftStop["access"];
  confidence: number;
  evidence: string;
  category?: "drive" | "food" | "stay" | "spot";
  ratingScore?: number | null;
  ratingScale?: number | null;
  ratingText?: string | null;
  recommended?: boolean | null;
  comment?: string | null;
}

/** 9/10 → 4.5, 4/5 → 4 (5점 만점, 0.5 단위) */
export function toFive(score?: number | null, scale?: number | null): number | undefined {
  if (typeof score !== "number" || !isFinite(score)) return undefined;
  const sc = typeof scale === "number" && scale > 0 ? scale : score <= 5 ? 5 : score <= 10 ? 10 : 100;
  const v = Math.round((score / sc) * 5 * 2) / 2;
  return v >= 0 && v <= 5 ? v : undefined;
}

async function callModel(model: string, body: unknown): Promise<Response> {
  return fetch(`${BASE}/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env("GEMINI_API_KEY") },
    body: JSON.stringify(body),
  });
}

/** Gemini 에 JSON 응답을 요청하는 공통 함수 (무료 한도 재시도, 모델 자동 대체 포함) */
export async function generateJson<T>(parts: unknown[], responseSchema: unknown, lowRes = false): Promise<T> {
  const models = [env("GEMINI_MODEL", false) || "gemini-flash-latest", ...FALLBACK_MODELS];
  const body = {
    contents: [{ role: "user", parts }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: "application/json",
      responseSchema,
      ...(lowRes ? { mediaResolution: "MEDIA_RESOLUTION_LOW" } : {}),
    },
  };

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const errors: string[] = [];
  for (const model of [...new Set(models)]) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await callModel(model, body);
      if (res.ok) {
        const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
        if (errors.length) console.log(`  (${model} 로 성공)`);
        return JSON.parse(text) as T;
      }
      const err = `${model} ${res.status}: ${(await res.text()).slice(0, 400)}`;
      // 503/500: 일시적인 과부하 → 잠깐 쉬고 같은 모델로 다시
      if ((res.status === 503 || res.status === 500) && attempt < 2) {
        const wait = attempt === 0 ? 8_000 : 20_000;
        console.log(`  ${model} 사용량 몰림(${res.status}) → ${wait / 1000}초 후 다시 시도`);
        await sleep(wait);
        continue;
      }
      errors.push(err);
      break;
    }
    const last = errors[errors.length - 1] ?? "";
    // 429(한도 초과)·404(모델 없음)·503(계속 몰림)은 모델마다 따로라서 다음 모델로 넘어감
    if (/ (429|404|503|500):/.test(last)) {
      console.log(`  ${model} 사용 불가 → 다음 모델로`);
      continue;
    }
    throw new Error(last); // 그 외(키 오류 등)는 바로 실패
  }
  // 전부 막힘: 429 가 섞여 있으면 " 429:" 를 포함시켜서 호출한 쪽이 이번 실행을 멈추게 함
  const all = errors.join(" | ");
  throw new Error(errors.some((e) => / 429:/.test(e)) ? `모든 모델 한도 초과 429: ${all}` : all);
}

async function generate(parts: unknown[], lowRes: boolean): Promise<GeminiStop[]> {
  const parsed = await generateJson<{ stops: GeminiStop[] }>(parts, schema, lowRes);
  return parsed.stops ?? [];
}

/**
 * 영상을 Gemini 에 보여주고 방문 장소를 뽑는다.
 * 영상 분석이 실패하면(길이 제한, 할당량 등) 제목·설명란만으로 다시 시도한다.
 */
export async function extractStops(video: VideoInfo, chapters: Chapter[], hints?: DraftStop[]): Promise<DraftStop[]> {
  const url = `https://www.youtube.com/watch?v=${video.id}`;
  let stops: GeminiStop[];
  let withVideo = true;
  try {
    try {
      stops = await generate([{ fileData: { fileUri: url } }, { text: buildPrompt(video, chapters, true, hints) }], true);
    } catch (e) {
      // 일부 모델은 mediaResolution 을 지원하지 않음
      if (String(e).includes("400") && String(e).toLowerCase().includes("resolution")) {
        stops = await generate([{ fileData: { fileUri: url } }, { text: buildPrompt(video, chapters, true, hints) }], false);
      } else throw e;
    }
  } catch (e) {
    console.warn(`  영상 분석 실패 → 설명란만으로 다시 시도합니다.\n  ${String(e).slice(0, 300)}`);
    withVideo = false;
    stops = await generate([{ text: buildPrompt(video, chapters, false, hints) }], false);
  }

  return stops.map((s) => ({
    t: s.t,
    name: s.name,
    area: s.area || undefined,
    q: s.queries?.filter(Boolean) ?? [],
    access: s.access,
    // 영상을 못 보고 추측한 결과는 확신도를 깎아서 검수로 보내지게
    confidence: withVideo ? s.confidence : Math.min(s.confidence, 0.5),
    note: s.evidence,
    category: s.category,
    // 영상을 못 본 경우엔 평점·추천을 믿을 수 없으니 버림
    rating: withVideo ? toFive(s.ratingScore, s.ratingScale) : undefined,
    ratingText: withVideo ? s.ratingText || undefined : undefined,
    recommended: withVideo && s.recommended === true ? true : undefined,
    comment: withVideo ? s.comment || undefined : undefined,
  }));
}
