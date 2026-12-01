/**
 * 채널에 새 영상이 올라왔는지 확인하고, 아직 처리하지 않은 영상을 자동으로 처리한다.
 * GitHub Actions 가 몇 시간마다 이걸 실행한다 (.github/workflows/update.yml).
 *
 *   npm run check-new
 */
import "./env";
import { ingest } from "./ingest";
import { readSkipped, routeExists } from "./store";
import { latestVideoIds, resolveChannelId } from "./youtube";

/** 한 번 실행에 처리할 최대 영상 수 (무료 한도 보호) */
const MAX_PER_RUN = 3;

async function main() {
  const channelId = await resolveChannelId();
  const ids = await latestVideoIds(channelId);
  const skipped = readSkipped();
  const pending = ids.filter((id) => !routeExists(id) && !skipped[id]);

  if (!pending.length) {
    console.log("새 영상 없음");
    return;
  }
  console.log(`새 영상 ${pending.length}개: ${pending.join(", ")}`);

  let failures = 0;
  for (const id of pending.slice(0, MAX_PER_RUN)) {
    try {
      await ingest(id);
    } catch (e) {
      failures++;
      console.error(`  ${id} 처리 실패 (다음 실행 때 다시 시도):`, String(e).slice(0, 500));
    }
  }
  if (pending.length > MAX_PER_RUN) console.log(`나머지 ${pending.length - MAX_PER_RUN}개는 다음 실행 때 처리해요.`);
  if (failures) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
