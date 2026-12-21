export type PriorityTag = "commute" | "school" | "investment" | "liquidity";

export const PRIORITY_TAGS: { id: PriorityTag; label: string; description: string }[] = [
  { id: "commute", label: "직주근접", description: "직장 역까지 통근시간이 짧은 곳" },
  { id: "school", label: "학원가", description: "반경 3km 안에 입시·보습 학원이 많은 곳(학교 정보는 아직 없음)" },
  { id: "investment", label: "최근 가격흐름", description: "최근 6개월간 동네 실거래가가 오른 곳(과거 통계, 전망 아님)" },
  { id: "liquidity", label: "환금성", description: "거래가 활발해서 되팔기 쉬운 동네(거래량 기준)" },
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

export type IncomeType = "couple" | "singleIncome" | "solo";

export const INCOME_TYPE_LABEL: Record<IncomeType, string> = {
  couple: "부부합산",
  singleIncome: "외벌이",
  solo: "솔로",
};

/**
 * 평형(전용면적 구간). 방·화장실 개수는 공식 대량 데이터(실거래가·K-apt·건축물대장)에 없어
 * 묻지 않는다 — 사용자가 단지 평면도에서 직접 확인(사용자 결정 2026-12-20).
 */
export type AreaBand = "small" | "medium" | "large" | "any";

export const AREA_BAND_LABEL: Record<AreaBand, string> = {
  small: "전용 59㎡ 안팎 (20평대)",
  medium: "전용 84㎡ 안팎 (30평대)",
  large: "전용 85㎡ 초과 (40평대 이상)",
  any: "상관없음",
};

/** 전용면적(㎡) 구간. 실거래 전용면적에 그대로 있는 값이라 추정 오차 없음. 경계는 흔한 타입(49·59 / 74·84 / 101·114) 기준. */
export const AREA_BAND_RANGE: Record<AreaBand, [number, number]> = {
  small: [35, 65],
  medium: [66, 86],
  large: [87, 300],
  any: [20, 300],
};

/** 준공 몇 년 이내 — 점수가 아니라 거르는 조건(사용자 결정 2026-12-21). null = 상관없음 */
export const MAX_AGE_CHOICES: { years: number | null; label: string }[] = [
  { years: null, label: "상관없음" },
  { years: 30, label: "30년 이내" },
  { years: 15, label: "15년 이내" },
  { years: 5, label: "5년 이내" },
];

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
  areaBand: AreaBand;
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
  incomeType: "solo",
  cashWon: 0,
  annualGrossIncomeWon: 0,
  desiredPriceMinWon: 0,
  desiredPriceMaxWon: 0,
  housingStatus: "none",
  firstTimeBuyer: false,
  areaBand: "any",
  maxAgeYears: null,
};
