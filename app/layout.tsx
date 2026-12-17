import type { Metadata } from "next";
import Link from "next/link";
import { Analytics } from "@vercel/analytics/next";
import ThemeToggle from "@/components/ThemeToggle";
import "./globals.css";

/** 화면이 그려지기 전에 테마를 정해서 깜빡임을 막는다 (저장된 선택 → 없으면 시스템 설정) */
const themeScript = `(function(){try{var t=localStorage.getItem('theme');if(t!=='light'&&t!=='dark'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t}catch(e){}})()`;

const CHANNEL = "https://www.youtube.com/@%EC%96%B5%ED%85%90%EC%85%98";

export const metadata: Metadata = {
  title: "억텐민수 · 억텐션 루트 그대로 따라가기",
  description: "억텐션 영상 속 루트를 영상별로 모아보고, 카카오맵·네이버지도에 경유지 그대로 넣어 출발하세요.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <meta name="theme-color" content="#fafafa" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#0e0e10" media="(prefers-color-scheme: dark)" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body>
        <header className="site-header">
          <div className="wrap">
            <Link href="/" className="logo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="logo-img logo-for-light" src="/logo-light.png" alt="억텐민수" width={501} height={120} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="logo-img logo-for-dark" src="/logo-dark.png" alt="억텐민수" width={491} height={120} />
              <small>억텐션 루트 손민수</small>
            </Link>
            <nav className="header-nav">
              <Link href="/places" className="nav-link">
                모아보기
              </Link>
              <Link href="/picks" className="nav-link">
                추천
              </Link>
              <Link href="/national" className="nav-link">
                국도
              </Link>
            <a className="header-link" href={CHANNEL} target="_blank" rel="noreferrer">
              <svg className="icon-play" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="11" fill="currentColor" />
                <path d="M10 8.2v7.6l6-3.8z" fill="#fff" />
              </svg>
              <span className="header-link-text">억텐션 채널</span>
            </a>
            <ThemeToggle />
            </nav>
          </div>
        </header>
        <main>{children}</main>
        <footer className="site-footer">
          <div className="wrap">
            <p>
              이 사이트는 팬이 만든 비공식 루트 모음입니다. 영상과 루트의 원작자는{" "}
              <a href={CHANNEL} target="_blank" rel="noreferrer">
                억텐션
              </a>
              입니다. 지점 위치에 오차가 있을 수 있습니다.
            </p>
            <p className="footer-meta">
              <span>제작자: Hangeul245</span>
              <a href="https://github.com/Hangeul245/tention-minsu" target="_blank" rel="noreferrer">
                GitHub
              </a>
            </p>
          </div>
        </footer>
        <Analytics />
      </body>
    </html>
  );
}
