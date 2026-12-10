/**
 * 채널 영상 중 아직 사이트에 없는 영상을 찾아서 처리한다.
 *  - 새 영상은 RSS 로 바로 잡고
 *  - 채널 전체 업로드 목록과 비교해서, 예전 영상 중 빠진 것도 최신순으로 채워 넣는다
 * GitHub Actions 가 실행한다 (.github/workflows/update.yml).
 *
 *   npm run check-new
 */
import "./env";
import { ingest } from "./ingest";
import { readSkipped, routeExists } from "./store";
import { allUploadIds, latestVideoIds, resolveChannelId } from "./youtube";

/** 한 번 실행에 처리할 최대 영상 수 (Gemini 무료 한도 보호) */
const MAX_PER_RUN = Number(process.env.CHECK_MAX || 6);

async function main() {
  const channelId = await resolveChannelId();

  // RSS(최근 15개)를 앞에 둬서 방금 올라온 영상이 항상 먼저 처리되게
  const recent = await latestVideoIds(channelId).catch(() => [] as string[]);
  let all: string[] = [];
  try {
    all = await allUploadIds(channelId);
    console.log(`채널 전체 영상 ${all.length}개`);
  } catch (e) {
    console.warn("전체 업로드 목록을 못 불러와서 최근 영상만 확인해요:", String(e).slice(0, 200));
  }
  const ids = [...new Set([...recent, ...all])];

  const skipped = readSkipped();
  const done = ids.filter((id) => routeExists(id)).length;
  const pending = ids.filter((id) => !routeExists(id) && !skipped[id]);
  console.log(`사이트에 있음 ${done}개 · 건너뜀(쇼츠 등) ${ids.filter((id) => skipped[id]).length}개 · 남음 ${pending.length}개`);

  if (!pending.length) {
    console.log("새로 처리할 영상 없음");
    return;
  }

  let failures = 0;
  let processed = 0; // Gemini 를 쓴 영상 수 (쇼츠는 Gemini 를 안 써서 세지 않음)
  let left = pending.length;
  for (const id of pending) {
    if (processed >= MAX_PER_RUN) break;
    left--;
    try {
      const r = await ingest(id);
      if (r !== "short") processed++;
    } catch (e) {
      failures++;
      processed++;
      console.error(`  ${id} 처리 실패 (다음 실행 때 다시 시도):`, String(e).slice(0, 500));
      if (String(e).includes(" 429:")) break; // 한도 다 썼으면 이번엔 여기까지
    }
  }
  if (left > 0) console.log(`나머지 ${left}개는 다음 실행 때 이어서 처리해요.`);
  if (failures && failures === processed) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
