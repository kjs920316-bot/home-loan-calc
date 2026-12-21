export type PriorityTag = "commute" | "school" | "investment" | "liquidity";

export const PRIORITY_TAGS: { id: PriorityTag; label: string; description: string }[] = [
  { id: "commute", label: "직주근접", description: "직장 역까지 통근시간이 짧은 곳" },
  { id: "school", label: "학군", description: "반경 3km 안에 입시·보습 학원이 많은 곳(학교 배정·진학 실적은 아직 반영하지 않아요)" },
  { id: "investment", label: "투자가치", description: "최근 6개월 실거래가가 그 전 6개월보다 많이 오른 동네(과거 기록 기준, 앞으로의 가격 예측이 아니에요)" },
  { id: "liquidity", label: "환금성", description: "세대수에 비해 거래가 활발해서, 나중에 팔 때 살 사람을 찾기 쉬운 단지" },
];

/**
 * src/lib/types.ts의 HousingStatus와 같은 값. Functions 빌드는 src/lib/premium만 복사해 가고
 * src/lib/types.ts는 안 가져가서, 여기서 직접 정의한다(값이 바뀌면 둘 다 고칠 것).
 */
export type HousingStatus = "none" | "one" | "multiple";

export interface WorkplaceStation {
  /** 예: "강남역 2호선" */
  name: string;
  lat: number;
  lng: number;
}

export const COMMUTE_LIMIT_CHOICES = [30, 45, 60, 75, 90];

export type BuyerIntent = "liveIn" | "gapInvestment";

export type IncomeType = "self" | "couple";

export const INCOME_TYPE_LABEL: Record<IncomeType, string> = {
  self: "본인 소득만",
  couple: "부부 합산",
};

/** 상한 없음 표시용 */
export const AREA_MAX_M2 = 9999;

/**
 * 평형 슬라이더(전용면적, 1㎡ 단위 — 사용자 결정 2026-12-21). 양 끝은 "이하/이상 전부".
 * 방·화장실 개수는 공식 대량 데이터(실거래가·K-apt·건축물대장)에 없어 묻지 않는다(2026-12-20).
 */
export const AREA_SLIDER = { min: 39, max: 135 };

/** 바로 고르는 버튼: [이름, 전용 최소, 전용 최대] */
export const AREA_PRESETS: [string, number, number][] = [
  ["전체", 0, AREA_MAX_M2],
  ["20평대", 45, 66],
  ["30평대", 67, 92],
  ["40평대 이상", 93, AREA_MAX_M2],
];

/** 흔히 부르는 평형(분양면적 기준) 어림값. 분양면적은 공식 자료에 없어 전용 × 1.33으로 추정한다 */
export function pyeongOf(exclusiveM2: number): number {
  return Math.round((exclusiveM2 * 1.33) / 3.3058);
}

/** 예: "85㎡(약 34평형)" */
export function areaText(exclusiveM2: number): string {
  return `${exclusiveM2}㎡(약 ${pyeongOf(exclusiveM2)}평형)`;
}

export function areaRangeLabel(minM2: number, maxM2: number): string {
  const noMin = minM2 <= AREA_SLIDER.min;
  const noMax = maxM2 >= AREA_SLIDER.max;
  if (noMin && noMax) return "평형 상관없음";
  if (noMin) return `전용 ${areaText(maxM2)} 이하`;
  if (noMax) return `전용 ${areaText(minM2)} 이상`;
  if (minM2 === maxM2) return `전용 ${areaText(minM2)}`;
  return `전용 ${areaText(minM2)} ~ ${areaText(maxM2)}`;
}

/** 준공 슬라이더(1년 단위). 끝 칸은 "그 이상 전부" */
export const AGE_SLIDER_MAX = 40;

/** 가격대 폭이 이 비율(가운데 값 대비)보다 좁으면 후보가 거의 없어서 같은 폭으로 넓혀 찾는다 */
const MIN_PRICE_SPREAD = 0.1;

/** 예: 9억~9억 → 8.55억~9.45억. 폭이 충분하면 그대로 */
export function searchPriceRange(minWon: number, maxWon: number): { minWon: number; maxWon: number; widened: boolean } {
  const mid = (minWon + maxWon) / 2;
  if (!(mid > 0) || maxWon - minWon >= mid * MIN_PRICE_SPREAD) return { minWon, maxWon, widened: false };
  return { minWon: Math.round(mid * (1 - MIN_PRICE_SPREAD / 2)), maxWon: Math.round(mid * (1 + MIN_PRICE_SPREAD / 2)), widened: true };
}

/** 준공 조건 이름. 조건이 없으면 null */
export function ageRangeLabel(minAgeYears: number, maxAgeYears: number | null): string | null {
  if (minAgeYears <= 0) return maxAgeYears === null ? null : `${maxAgeYears}년 이내`;
  return maxAgeYears === null ? `${minAgeYears}년 이상` : `${minAgeYears}~${maxAgeYears}년`;
}

/** 희망 동네. sggNm이 null이면 시도 전체, umdNm이 null이면 시군구 전체 */
export interface PreferredArea {
  /** 예: "서울 노원구 상계동" */
  label: string;
  /** 시도 코드(11 서울, 28 인천, 41 경기) */
  sido: string;
  sggNm: string | null;
  umdNm: string | null;
}

export const MAX_PREFERRED_AREAS = 3;

/** 유료 "부동산 매매진단 플러스" 기능의 입력값. 무료 계산기(Answers)와는 별개로, 기존 계산기 값을 캐리오버하지 않고 새로 입력받는다. */
export interface PremiumAnswers {
  /** 1~2순위, 순서가 우선순위. 최대 2개. */
  priorityTags: PriorityTag[];
  /**
   * 회사에서 가장 가까운 역(사용자 결정 2026-12-20). 카카오 장소검색(지하철역)으로 고른 좌표 —
   * 저장하지 않고 이번 리포트 요청에만 쓴다. 모든 사용자에게 받는다(2026-12-20).
   */
  workplaceStation: WorkplaceStation | null;
  /** 재택 등 출퇴근 조건 없음 — true면 workplaceStation 없이 통근 필터를 건너뛴다 */
  commuteNotNeeded: boolean;
  /** 통근 허용 시간(분) — 이 시간 안에 닿는 단지만 남긴다 */
  commuteLimitMinutes: number;
  /** 희망 동네(최대 3곳). 비어 있으면 조건만으로 찾는다. 거르지는 않고 먼저 보여준다 */
  preferredAreas: PreferredArea[];
  intent: BuyerIntent;
  incomeType: IncomeType;
  /** 월 실수령액을 넣어 세전 연소득을 추정한 경우 — 리포트에 "추정"으로 표시 */
  incomeEstimated: boolean;
  /**
   * 가격 관련 필수 입력 3개(사용자 결정 2026-12-20). 보유현금+대출만으로 매수가능액을 잡으면
   * 신용대출·퇴직금 같은 실제 영끌 자금이 빠져 터무니없이 낮게 나와서, 사용자가 생각하는
   * 매수 희망 가격대를 직접 받고 그 가격에서의 자금 계산표(주담대·부족분)를 근거로 보여준다.
   */
  /** 보유현금(예금·주식 등 바로 쓸 수 있는 돈) */
  cashWon: number;
  /** 세전 연소득 — DSR은 세전 기준이라 실수령액이 아니라 세전으로 받는다 */
  annualGrossIncomeWon: number;
  /** 매수 희망 가격대 하한 */
  desiredPriceMinWon: number;
  /** 매수 희망 가격대 상한 */
  desiredPriceMaxWon: number;
  /** 주택 보유 상태 — LTV가 크게 달라져서 자금 계산표에 필요 */
  housingStatus: HousingStatus;
  /** 생애최초 여부(무주택일 때만 의미) — 서울 LTV 40% → 70% */
  firstTimeBuyer: boolean;
  /** 전용면적(㎡) 범위. 0과 AREA_MAX_M2는 제한 없음 */
  areaMinM2: number;
  areaMaxM2: number;
  /** 준공 N년 이상만(오래된 단지를 찾는 경우). 0이면 거르지 않음 */
  minAgeYears: number;
  /** 준공 N년 이내만(연 단위: 올해 − 준공연도 ≤ N). null이면 거르지 않음 */
  maxAgeYears: number | null;
}

export const DEFAULT_PREMIUM_ANSWERS: PremiumAnswers = {
  priorityTags: [],
  workplaceStation: null,
  commuteNotNeeded: false,
  commuteLimitMinutes: 60,
  preferredAreas: [],
  intent: "liveIn",
  incomeType: "self",
  incomeEstimated: false,
  cashWon: 0,
  annualGrossIncomeWon: 0,
  desiredPriceMinWon: 0,
  desiredPriceMaxWon: 0,
  housingStatus: "none",
  firstTimeBuyer: false,
  areaMinM2: 0,
  areaMaxM2: AREA_MAX_M2,
  minAgeYears: 0,
  maxAgeYears: null,
};
