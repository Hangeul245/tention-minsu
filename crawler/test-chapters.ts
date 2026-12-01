import { parseChapters } from "./chapters";

// 3nClvwspDX4 설명란을 그대로 붙여넣은 예시 (마크다운 링크 형태)
const sample = `[00:00](https://www.youtube.com/watch?v=3nClvwspDX4) 로드뷰가 모자이크 처리되는 '미스테리의 길'을 찾아서
[00:41](https://www.youtube.com/watch?v=3nClvwspDX4&t=41s) [철원] 국도 3호선의 끝
[01:30](https://www.youtube.com/watch?v=3nClvwspDX4&t=90s) 민통선 진입 준비
[02:02](https://www.youtube.com/watch?v=3nClvwspDX4&t=122s) 열차 타고 들어가는 민통선 내부의 낯선 풍경
[03:08](https://www.youtube.com/watch?v=3nClvwspDX4&t=188s) 난생처음 마주한 '남방한계선'
[03:59](https://www.youtube.com/watch?v=3nClvwspDX4&t=239s) 국도 43호선 타고 비무장지대(DMZ) 속으로
[05:05](https://www.youtube.com/watch?v=3nClvwspDX4&t=305s) 로드뷰가 끝나는 지점
[05:50](https://www.youtube.com/watch?v=3nClvwspDX4&t=350s) 70년간 인간의 발길이 닿지 않은 '용양보 습지'
[07:01](https://www.youtube.com/watch?v=3nClvwspDX4&t=421s) 대한민국 최고의 풍경
[07:32](https://www.youtube.com/watch?v=3nClvwspDX4&t=452s) 귀인과의 우연한 만남
[08:05](https://www.youtube.com/watch?v=3nClvwspDX4&t=485s) [양구] 지도에도 없는 최북단 도로의 끝은 어디일까?
[10:13](https://www.youtube.com/watch?v=3nClvwspDX4&t=613s) 험난한 고지대 투어
[11:32](https://www.youtube.com/watch?v=3nClvwspDX4&t=692s) [파주] 국도 1호선, 통일대교를 건너
[12:56](https://www.youtube.com/watch?v=3nClvwspDX4&t=776s) 내비게이션도 길을 잃는 미스테리 구역
[13:48](https://www.youtube.com/watch?v=3nClvwspDX4&t=828s) 민통선 안 식당에서 제육볶음 & 청국장 먹방
[15:10](https://www.youtube.com/watch?v=3nClvwspDX4&t=910s) 내비게이션 4종 비교 테스트 (민통선 도로 안내되는 내비)
[16:16](https://www.youtube.com/watch?v=3nClvwspDX4&t=976s) 북진 한 달을 마무리하며.. 우리가 누리는 자유의 소중함`;

// 실제 API 설명란은 링크 없이 이런 형태
const plain = `오늘은 철원에 다녀왔습니다
0:00 인트로
0:41 [철원] 국도 3호선의 끝
1:02:03 - 마무리
#억텐션`;

let failed = 0;
function check(label: string, ok: boolean) {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) failed++;
}

const a = parseChapters(sample);
check("17개 챕터", a.length === 17);
check("첫 챕터는 지역 없음", a[0].region === undefined);
check("[철원] 태그 분리", a[1].region === "철원" && a[1].title === "국도 3호선의 끝");
check("지역 이어받기", a[7].region === "철원" && a[7].sec === 350);
check("[양구] 전환", a[10].region === "양구");
check("[파주] 전환 + 이어받기", a[12].region === "파주" && a[16].region === "파주");

const b = parseChapters(plain);
check("링크 없는 형식 3개", b.length === 3);
check("한 자리 분 → 00:41", b[1].t === "00:41" && b[1].sec === 41);
check("시:분:초", b[2].sec === 3723 && b[2].title === "마무리");

check("타임라인 없으면 빈 배열", parseChapters("그냥 설명\n12:30에 만나요").length === 0);

console.log(failed ? `\n${failed}개 실패` : "\n모두 통과");
process.exit(failed ? 1 : 0);
