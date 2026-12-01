import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "억텐민수 · 억텐션 루트 그대로 따라가기",
  description: "억텐션 영상 속 루트를 영상별로 모아보고, 카카오맵·네이버지도에 경유지 그대로 넣어 출발하세요.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body>
        <header className="site-header">
          <div className="wrap">
            <Link href="/" className="logo">
              <span className="logo-shield">억</span>
              억텐민수
              <small>억텐션 루트 손민수</small>
            </Link>
            <a className="header-link" href="https://www.youtube.com/@%EC%96%B5%ED%85%90%EC%85%98" target="_blank" rel="noreferrer">
              억텐션 채널
            </a>
          </div>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          <div className="wrap">
            영상과 루트의 원작자는{" "}
            <a href="https://www.youtube.com/@%EC%96%B5%ED%85%90%EC%85%98" target="_blank" rel="noreferrer">
              억텐션
            </a>
            입니다. 이 사이트는 팬이 만든 비공식 루트 모음이에요. 지점 위치는 AI가 정리해서 틀릴 수 있어요.
          </div>
        </footer>
      </body>
    </html>
  );
}
