# 억텐민수

억텐션 영상 속 루트를 영상별로 모아 보고, 버튼 한 번에 카카오맵·네이버지도로 경유지까지 넘기는 서비스.
새 영상이 올라오면 AI(Gemini)가 영상을 보고 지점을 뽑아 자동으로 추가한다.

## 구조

```
data/curated.json      사람이 정리한 영상별 지점 (초기 데이터 28개 영상)
data/routes/<id>.json  좌표까지 붙은 최종 루트 (사이트가 이걸 읽음)
data/skipped.json      쇼츠 등 루트가 없어서 건너뛴 영상
crawler/               자동화 파이프라인
  chapters.ts            설명란 타임라인 파싱 ([철원] 같은 지역 태그 포함)
  youtube.ts             영상 정보 / 새 영상 확인 (RSS)
  gemini.ts              영상을 보고 방문 장소 추출
  geocode.ts, kakao.ts   카카오 장소 검색으로 좌표 붙이기 + 검수 필요 판정
  seed.ts / ingest.ts / check-new.ts   실행 스크립트
app/                   웹사이트 (Next.js)
  /                      영상 목록
  /v/<id>                루트 상세: 영상, 지도, 카카오맵·네이버지도 버튼
  /review                검수 화면 (내 컴퓨터에서 npm run dev 할 때만 열림)
.github/workflows/update.yml   3시간마다 새 영상 자동 처리
```

## 처음 실행하기 (Windows)

1. **Node.js 설치**: https://nodejs.org 에서 LTS 버전 설치 (20 이상)
2. 압축을 푼 폴더를 VS Code로 열고, 터미널(Ctrl + `)에서
   ```
   npm install
   ```
3. `.env.example` 을 복사해서 이름을 `.env` 로 바꾸고 키를 채운다.
4. 카카오 디벨로퍼스 앱 설정 확인
   - JavaScript SDK 도메인에 `http://localhost:3000` 등록
   - 카카오맵 사용 설정 ON (안 켜면 403 에러)
5. 초기 데이터에 좌표 붙이기 (카카오 키만 있으면 됨)
   ```
   npm run seed
   ```
   `✓` 자동 확정, `?` 확신 낮음, `~` 대략적인 위치(지역 중심), `✗` 못 찾음
6. 사이트 띄우기
   ```
   npm run dev
   ```
   - http://localhost:3000 → 사이트
   - http://localhost:3000/review → 검수 대기열. 장소를 검색해서 고르거나 지도를 클릭해서 위치를 찍고 **저장**

## AI 파이프라인 써보기

```
npm run ingest -- https://www.youtube.com/watch?v=영상ID     # 영상 하나
npm run ingest -- 3nClvwspDX4 --force                          # 이미 있는 영상 다시 (승인한 지점이 있으면 보호됨)
npm run check-new                                              # 채널 최신 영상 중 안 한 것 전부 (한 번에 최대 3개)
```

Gemini 무료 등급 한도에 걸리면 40초 기다렸다 한 번 더 시도하고, 그래도 안 되면 다음 실행 때 다시 한다.
모델이 막히면 `.env` 의 `GEMINI_MODEL` 을 `gemini-3.6-flash` 나 `gemini-3.5-flash-lite` 로 바꿔본다.

## 자동화 + 배포 (전부 무료 플랜)

1. GitHub에 저장소를 만들고 이 폴더를 올린다 (`.env` 는 자동으로 빠짐).
2. 저장소 Settings → Secrets and variables → Actions 에 등록:
   `GEMINI_API_KEY`, `YOUTUBE_API_KEY`, `KAKAO_REST_API_KEY` (선택: `YOUTUBE_CHANNEL_ID`)
3. Actions 탭에서 "새 영상 자동 업데이트" → Run workflow 로 한 번 돌려본다.
   이후로는 3시간마다 알아서 돈다. 새 루트가 생기면 `data/` 에 커밋된다.
4. https://vercel.com 에서 GitHub 저장소를 Import.
   환경변수 `NEXT_PUBLIC_KAKAO_JS_KEY`, `NEXT_PUBLIC_SITE_URL`(배포 주소) 입력.
   커밋이 생길 때마다 자동으로 다시 배포된다.
5. 카카오 JavaScript SDK 도메인에 Vercel 주소(https://….vercel.app)도 추가.

AI가 넣은 지점 중 검수가 필요한 것은 공개 사이트에도 "대략적인 위치"로 표시된다.
가끔 내 컴퓨터에서 `git pull` → `npm run dev` → `/review` 에서 고치고 → 커밋·푸시하면 된다.

## 길안내 링크 규칙

- 카카오맵: `https://map.kakao.com/link/by/car/이름,위도,경도/...` — 경유지 최대 5개라서 7지점씩 구간을 나눔.
  앞 구간의 도착지가 다음 구간의 출발지. PC·휴대폰 모두 동작.
- 네이버지도: `nmap://route/car?...` — 휴대폰에 앱이 있어야 열림.
- 카카오내비는 URL로 여는 방법을 공식 지원하지 않아서 넣지 않았다. 카카오맵에서 길찾기 후 "내비 시작"으로 이어진다.
