export type HousingStatus = "none" | "one" | "multiple";

export type ExistingDebtInfo = {
  hasExistingDebt: boolean;
  monthlyPaymentWon: number; // 기존 대출 월 원리금상환액 합계(원)
  // 새 집 매수(대출 심사) 전에 기존 집을 먼저 팔아서, 그 돈으로 기존 주담대를 상환할 예정인지.
  // true면 새 대출 심사 시점엔 이미 없어질 빚이라 DSR 계산에서 제외합니다.
  // false(또는 미입력)면 일시적 2주택 등으로 새 대출 심사 시점에도 남아있다고 보고 포함합니다.
  willBeSettledBySaleBeforeNewLoan?: boolean;
};

export type MarriageInfo = {
  married: boolean;
  registered?: boolean;
  yearsSinceMarriage?: number;
};

export type ChildrenInfo = {
  hasChildren: boolean;
  count?: number;
  hasChildUnder2?: boolean;
};

export type TransactionType = "purchase" | "jeonse";

export type TargetPropertyInfo = {
  hasTarget: boolean;
  transactionType: TransactionType;
  priceWon: number; // 거래유형에 따라 의미가 다름: 매매면 희망 매매가, 전세면 희망 전세금
  isGapInvestment: boolean; // 매매일 때만 의미 있음 — 갭투자(전세 낀 매수) 여부
  expectedJeonseDepositWon: number; // 매매+갭투자일 때만 의미 있음 — 세입자에게 받을 예상 전세보증금
};

export type Answers = {
  housingStatus: HousingStatus;
  regionCode: string;
  assetsWon: number;
  annualGrossIncomeWon: number; // 세전 연소득(원)
  existingDebt: ExistingDebtInfo;
  interestRatePercent: number; // 사용자 조절 가능, 기본 4.5
  marriage: MarriageInfo;
  children: ChildrenInfo;
  targetProperty: TargetPropertyInfo;
  // 생애최초 주택구입자 여부(본인+배우자 모두 과거 주택 소유 사실 없음). housingStatus가
  // "none"일 때만 의미가 있고, 그 외에는 calc.ts에서 무시함.
  firstTimeBuyer: boolean;
  // 모기지신용보험(MCI)·모기지신용보증(MCG) 가입 가능 여부. 가입 가능하면 방공제(소액임차인
  // 최우선변제금 차감)를 적용하지 않음. 기본값 false(방공제 적용)가 안전한 방향 — 가입 여부는
  // 은행·상품마다 달라서 모르면 "아니요"를 기본으로 둠.
  mciMcgAvailable: boolean;
};

export type LimitBreakdown = {
  ltvLimitWon: number;
  dsrLimitWon: number;
  regionCapWon: number | null;
  firstTimeBuyerCapWon: number | null;
  finalLimitWon: number;
  bindingFactor: "ltv" | "dsr" | "regionCap" | "firstTimeBuyerCap";
};

// "왜 이 한도인지"를 설명하는 데 필요한, 가격과 무관한 배경 수치들 (가격별로 달라지는
// LimitBreakdown과 달리 housingStatus/지역/금리로만 정해짐).
export type RateContext = {
  ltvPercent: number; // 예: 0.5 = 50%
  regionRegulated: boolean;
  /** 수도권 또는 규제지역 — 스트레스 금리·생애최초·다주택·가격별 상한 규제가 적용되는 곳 */
  loanRestricted: boolean;
  firstTimeBuyer: boolean;
  baseRatePercent: number;
  stressAddonPercent: number;
  stressRatePercent: number; // baseRatePercent + stressAddonPercent
};

// 러프한 참고용 태그 — 정밀한 요건 매칭이 아니라 "이런 정책대출도 있다" 정도의 힌트입니다.
export type LoanRecommendation = string;

export type TargetCostBreakdown = {
  requiredEquityWon: number; // 이 매물을 사는 데 필요한 자기자본(대출/전세보증금 제외하고 직접 내야 하는 돈)
  loanWon: number; // 은행에서 빌릴 수 있는 최대 대출금 (갭투자면 0)
  jeonseDepositWon: number; // 갭투자일 때 세입자 전세보증금 (갭투자 아니면 0)
  acquisitionTaxWon: number; // 생애최초 감면이 이미 반영된 실제 납부 예상액
  firstTimeBuyerTaxReliefWon: number; // 생애최초 취득세 감면액(0이면 미적용)
  brokerageFeeWon: number; // 중개수수료(복비)
  movingCostWon: number; // 이사비(추정)
  miscCostWon: number; // 기타비용(법무사/국민주택채권 등, 추정)
  totalCashNeededWon: number; // 매매가 + 취득세 + 복비 + 이사비 + 기타비용
};

export type TargetPropertyResult = {
  priceWon: number;
  isGapInvestment: boolean;
  feasible: boolean;
  shortfallWon: number; // 불가능하면 부족한 자기자본, 가능하면 0
  costBreakdown: TargetCostBreakdown;
  // 이 매물 가격 기준 LTV/DSR/지역상한 분해. 갭투자는 은행 대출 자체를 안 쓰므로 null.
  limitBreakdown: LimitBreakdown | null;
};

export type JeonseCostBreakdown = {
  guaranteeLoanWon: number; // 전세자금대출 보증 가능액(최대)
  requiredEquityWon: number; // 필요 자기자본 = 전세금 − 대출가능액
};

export type TargetJeonseResult = {
  depositWon: number;
  eligible: boolean; // 전세자금보증 자격 요건(1주택 이내, 임차보증금 상한 이내) 충족 여부
  ineligibleReason: string | null;
  feasible: boolean; // eligible && 자기자본으로 충당 가능
  shortfallWon: number;
  costBreakdown: JeonseCostBreakdown;
};

export type CalcResultOk = {
  blocked: false;
  breakdown: LimitBreakdown;
  rateContext: RateContext;
  estimatedAffordableRangeWon: [number, number];
  recommendations: LoanRecommendation[];
  dataAsOf: string;
  taxRateSource: string;
  targetPurchaseResult: TargetPropertyResult | null;
  targetJeonseResult: TargetJeonseResult | null;
};

export type CalcResultBlocked = {
  blocked: true;
  reason: string;
  dataAsOf: string;
};

export type CalcResult = CalcResultOk | CalcResultBlocked;
