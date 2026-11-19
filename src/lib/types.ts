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

export type TargetPropertyInfo = {
  hasTarget: boolean;
  priceWon: number; // 희망 매매가(실거래가 평균 기준)
  isGapInvestment: boolean; // 갭투자(전세 낀 매수) 여부 — 참이면 대출 대신 전세보증금으로 자금 충당
  expectedJeonseDepositWon: number; // 갭투자일 때 예상 전세보증금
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
};

export type LimitBreakdown = {
  ltvLimitWon: number;
  dsrLimitWon: number;
  regionCapWon: number | null;
  finalLimitWon: number;
  bindingFactor: "ltv" | "dsr" | "regionCap";
};

export type LoanRecommendation = {
  productName: string;
  reason: string;
  priority: number;
};

export type TargetCostBreakdown = {
  requiredEquityWon: number; // 이 매물을 사는 데 필요한 자기자본(대출/전세보증금 제외하고 직접 내야 하는 돈)
  loanWon: number; // 은행에서 빌릴 수 있는 최대 대출금 (갭투자면 0)
  jeonseDepositWon: number; // 갭투자일 때 세입자 전세보증금 (갭투자 아니면 0)
  acquisitionTaxWon: number;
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
};

export type CalcResultOk = {
  blocked: false;
  breakdown: LimitBreakdown;
  estimatedAffordableRangeWon: [number, number];
  recommendations: LoanRecommendation[];
  dataAsOf: string;
  taxRateSource: string;
  targetPropertyResult: TargetPropertyResult | null;
};

export type CalcResultBlocked = {
  blocked: true;
  reason: string;
  dataAsOf: string;
};

export type CalcResult = CalcResultOk | CalcResultBlocked;
