export type PriorityTag = "commute" | "school" | "investment" | "liquidity";

export const PRIORITY_TAGS: { id: PriorityTag; label: string; description: string }[] = [
  { id: "commute", label: "직주근접", description: "직장까지의 거리가 가까운 동네" },
  { id: "school", label: "학군", description: "교육 여건이 좋은 동네" },
  { id: "investment", label: "투자가치", description: "재개발·리모델링 등 향후 가치 상승 가능성" },
  { id: "liquidity", label: "환금성", description: "거래가 활발해서 되팔기 쉬운 동네(거래량 기준)" },
];

/**
 * src/lib/types.ts의 HousingStatus와 같은 값. Functions 빌드는 src/lib/premium만 복사해 가고
 * src/lib/types.ts는 안 가져가서, 여기서 직접 정의한다(값이 바뀌면 둘 다 고칠 것).
 */
export type HousingStatus = "none" | "one" | "multiple";

export type BuyerIntent = "liveIn" | "gapInvestment";

export type IncomeType = "couple" | "singleIncome" | "solo";

export const INCOME_TYPE_LABEL: Record<IncomeType, string> = {
  couple: "부부합산",
  singleIncome: "외벌이",
  solo: "솔로",
};

export type RoomStructure = "3bed2bath" | "3bed1bath" | "2bed1bath" | "any";

export const ROOM_STRUCTURE_LABEL: Record<RoomStructure, string> = {
  "3bed2bath": "방3 화장실2",
  "3bed1bath": "방3 화장실1",
  "2bed1bath": "방2 화장실1",
  any: "상관없음",
};

/** 유료 "부동산 매매진단 플러스" 기능의 입력값. 무료 계산기(Answers)와는 별개로, 기존 계산기 값을 캐리오버하지 않고 새로 입력받는다. */
export interface PremiumAnswers {
  /** 1~2순위, 순서가 우선순위. 최대 2개. */
  priorityTags: PriorityTag[];
  /** priorityTags에 "commute"가 있을 때만 의미 있음 */
  workplaceRegionCode: string | null;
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
  roomStructure: RoomStructure;
}

export const DEFAULT_PREMIUM_ANSWERS: PremiumAnswers = {
  priorityTags: [],
  workplaceRegionCode: null,
  intent: "liveIn",
  incomeType: "solo",
  cashWon: 0,
  annualGrossIncomeWon: 0,
  desiredPriceMinWon: 0,
  desiredPriceMaxWon: 0,
  housingStatus: "none",
  firstTimeBuyer: false,
  roomStructure: "any",
};
