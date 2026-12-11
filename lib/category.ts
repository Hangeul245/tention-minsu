/**
 * 지점 카테고리
 *  drive: 달려온 길 (도로, 고개, 다리, 휴게소, 거쳐 간 도시)
 *  food : 먹어온 길 (식당, 카페, 시장)
 *  stay : 숙소 (호텔, 펜션, 캠핑장, 차박지)
 *  spot : 들른 곳 (관광지, 마을, 그 외)
 */
export type Category = "drive" | "food" | "stay" | "spot";

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: "drive", label: "달려온 길" },
  { id: "food", label: "먹어온 길" },
  { id: "stay", label: "숙소" },
  { id: "spot", label: "들른 곳" },
];

export const categoryLabel = (c: Category) => CATEGORIES.find((x) => x.id === c)?.label ?? "들른 곳";

const FOOD = /(식당|맛집|국밥|갈비|고기|삼겹|치킨|피자|버거|맥도날드|롯데리아|버거킹|카페|커피|스타벅스|파스쿠찌|투썸|이디야|메가커피|빽다방|베이커리|빵집|제과|분식|짜장|짬뽕|중국집|반점|냉면|막국수|칼국수|국수|순대|횟집|회센터|해장국|찌개|백반|한정식|김밥|떡볶이|아이스크림|시장|포차|주점|술집|먹방|제육|청국장|정식|밥집|돈까스|돈가스|라멘|우동|초밥|스시|닭갈비|족발|보쌈|곱창|만두|식육|정육)/;
const STAY = /(호텔|모텔|펜션|리조트|게스트하우스|민박|숙소|캠핑|글램핑|차박|숙박|콘도|스테이)/;
const DRIVE = /(도로|국도|고속도로|지방도|고개|재$|령$|터널|대교|다리|교$|해안도로|해안로|휴게소|쉼터|IC|JC|톨게이트|나들목|종점|끝|길$|길의|도로의|드라이브|전망대|최북단|최남단|민통선|DMZ|남방한계선)/;

/** 카카오 장소 분류 "음식점 > 한식 > 국밥" 같은 문자열 */
function fromKakao(kakaoCategory?: string): Category | undefined {
  if (!kakaoCategory) return undefined;
  if (/^(음식점|카페)/.test(kakaoCategory)) return "food";
  if (/^숙박/.test(kakaoCategory)) return "stay";
  if (/^교통/.test(kakaoCategory) || /휴게소/.test(kakaoCategory)) return "drive";
  return undefined;
}

interface StopLike {
  name: string;
  placeName?: string;
  kakaoCategory?: string;
  category?: Category;
  areaLevel?: boolean;
}

/** 저장된 카테고리가 없을 때 이름·카카오 분류로 추정 */
export function inferCategory(s: StopLike): Category {
  const fromK = fromKakao(s.kakaoCategory);
  if (fromK) return fromK;
  const text = `${s.name} ${s.placeName ?? ""}`;
  if (STAY.test(text)) return "stay";
  if (FOOD.test(text)) return "food";
  if (s.areaLevel) return "drive"; // "김포", "충남 논산" 같은 거쳐 간 도시
  if (DRIVE.test(text)) return "drive";
  return "spot";
}

export const categoryOf = (s: StopLike): Category => s.category ?? inferCategory(s);
