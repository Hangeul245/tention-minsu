import type { Category } from "./category";

/** 일반 차량으로 갈 수 있는지 */
export type Access = "open" | "tour" | "restricted" | "unknown";

/**
 * place  : 장소 검색으로 정확히 찾은 좌표
 * area   : 장소를 못 찾아서 시/군/읍면 중심 좌표로 대신한 것 (대략적인 위치)
 * manual : 관리자가 검수 화면에서 직접 찍은 좌표
 * none   : 좌표 없음
 */
export type Precision = "place" | "area" | "manual" | "none";

/** auto: 자동 확정 / review: 검수 필요 / approved: 사람이 확인함 */
export type StopStatus = "auto" | "review" | "approved";

export interface Stop {
  /** 영상 속 시간 "MM:SS" 또는 "H:MM:SS" */
  t: string;
  sec: number;
  name: string;
  area?: string;
  /** 카카오 키워드 검색에 넣을 검색어 후보 (앞에 있을수록 우선) */
  q?: string[];
  lat?: number;
  lng?: number;
  placeName?: string;
  address?: string;
  placeUrl?: string;
  precision: Precision;
  status: StopStatus;
  access: Access;
  /** AI가 판단한 근거나 메모 */
  note?: string;
  confidence?: number;
  /** AI 자동 검수를 마친 시각 (있으면 다시 검수하지 않음) */
  aiChecked?: string;
  /** "김포", "충남 논산"처럼 지점 자체가 시·군 전체를 뜻함 (지역 중심 좌표가 정답) */
  areaLevel?: boolean;
  /** 억텐션이 매긴 점수를 5점 만점으로 환산 (0.5 단위) */
  rating?: number;
  /** 영상에서 말한 점수 표현 그대로 (예: "10점 만점에 9점", "별 네 개") */
  ratingText?: string;
  /** 억텐션이 직접 추천한 곳 */
  recommended?: boolean;
  /** 억텐션의 평가 한 줄 요약 (원문 인용이 아니라 요약) */
  comment?: string;
  /** 달려온 길 / 먹어온 길 / 숙소 / 들른 곳 (없으면 이름으로 추정) */
  category?: Category;
  /** 카카오 장소 분류 (예: "음식점 > 한식 > 국밥") */
  kakaoCategory?: string;
}

export interface Chapter {
  t: string;
  sec: number;
  title: string;
  region?: string;
}

export interface Route {
  id: string;
  title: string;
  date: string;
  tags: string[];
  thumbnail?: string;
  chapters?: Chapter[];
  stops: Stop[];
  source: "curated" | "ai";
  updatedAt: string;
  /** 좌표 찾기 로직 버전. 로직이 바뀌면 seed 가 자동으로 다시 계산한다 */
  geoVersion?: number;
  /** 사람이 정리한 루트를 AI가 영상을 보고 구체화한 시각 */
  enrichedAt?: string;
  /** 구체화 로직 버전 (평점 추출이 추가되면서 2) */
  enrichVersion?: number;
}
