/** 검수 화면과 그 API는 내 컴퓨터에서 `npm run dev` 할 때만 동작한다 (배포된 사이트에서는 막힘) */
export const isDev = process.env.NODE_ENV === "development";
