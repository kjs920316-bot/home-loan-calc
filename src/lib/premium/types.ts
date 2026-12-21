export type PriorityTag = "commute" | "school" | "investment" | "liquidity";

export const PRIORITY_TAGS: { id: PriorityTag; label: string; description: string }[] = [
  { id: "commute", label: "직주근접", description: "직장 역까지 통근시간이 짧은 곳" },
  { id: "school", label: "학원가", description: "반경 3km 안에 입시·보습 학원이 많은 곳(학교 정보는 아직 없음)" },
  { id: "investment", label: "투자가치(상승여력)", description: "최근 6개월 실거래가가 그 전 6개월보다 많이 오른 동네(과거 기록 기준, 앞으로의 가격 예측이 아니에요)" },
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

/**
 * 평형(전용면적 구간). 방·화장실 개수는 공식 대량 데이터(실거래가·K-apt·건축물대장)에 없어
 * 묻지 않는다 — 사용자가 단지 평면도에서 직접 확인(사용자 결정 2026-12-20).
 */
export interface AreaStop {
  label: string;
  /** 흔히 부르는 평형(공급면적 기준) */
  pyeong: string;
  minM2: number;
  maxM2: number;
}

/** 상한 없음 표시용 */
export const AREA_MAX_M2 = 9999;

/** 슬라이더 칸. 흔한 전용면적 타입을 이름으로 쓰고, 그 사이 면적은 가까운 칸에 들어간다(빈 구간 없음). */
export const AREA_STOPS: AreaStop[] = [
  { label: "39㎡ 이하", pyeong: "10평대", minM2: 0, maxM2: 44 },
  { label: "49㎡", pyeong: "20평 안팎", minM2: 45, maxM2: 54 },
  { label: "59㎡", pyeong: "20평대", minM2: 55, maxM2: 66 },
  { label: "74㎡", pyeong: "30평 안팎", minM2: 67, maxM2: 79 },
  { label: "84㎡", pyeong: "30평대", minM2: 80, maxM2: 92 },
  { label: "101㎡", pyeong: "40평 안팎", minM2: 93, maxM2: 107 },
  { label: "114㎡", pyeong: "40평대", minM2: 108, maxM2: 124 },
  { label: "135㎡ 이상", pyeong: "50평대 이상", minM2: 125, maxM2: AREA_MAX_M2 },
];

/** 바로 고르는 버튼: [이름, 시작 칸, 끝 칸] */
export const AREA_PRESETS: [string, number, number][] = [
  ["전체", 0, AREA_STOPS.length - 1],
  ["20평대", 1, 2],
  ["30평대", 3, 4],
  ["40평대 이상", 5, AREA_STOPS.length - 1],
];

export function areaStopIndexes(minM2: number, maxM2: number): [number, number] {
  const lo = AREA_STOPS.findIndex((s) => minM2 <= s.maxM2);
  const hi = AREA_STOPS.findIndex((s) => maxM2 <= s.maxM2);
  return [Math.max(0, lo), hi < 0 ? AREA_STOPS.length - 1 : hi];
}

export function areaRangeLabel(minM2: number, maxM2: number): string {
  const [lo, hi] = areaStopIndexes(minM2, maxM2);
  if (lo === 0 && hi === AREA_STOPS.length - 1) return "평형 상관없음";
  const a = AREA_STOPS[lo];
  const b = AREA_STOPS[hi];
  if (lo === hi) return `전용 ${a.label} (${a.pyeong})`;
  return `전용 ${a.label} ~ ${b.label} (${a.pyeong} ~ ${b.pyeong})`;
}

/** 준공 슬라이더: 5년 간격, 마지막 칸(40년)은 "그 이상 전부" */
export const AGE_STEP_YEARS = 5;
export const AGE_STOPS = 8;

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
  /** 전용면적(㎡) 범위. AREA_STOPS 칸의 경계값 */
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
