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

export type Answers = {
  housingStatus: HousingStatus;
  regionCode: string;
  assetsWon: number;
  annualGrossIncomeWon: number; // 세전 연소득(원)
  existingDebt: ExistingDebtInfo;
  interestRatePercent: number; // 사용자 조절 가능, 기본 4.5
  marriage: MarriageInfo;
  children: ChildrenInfo;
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

export type CalcResultOk = {
  blocked: false;
  breakdown: LimitBreakdown;
  estimatedAffordableRangeWon: [number, number];
  recommendations: LoanRecommendation[];
  dataAsOf: string;
  taxRateSource: string;
};

export type CalcResultBlocked = {
  blocked: true;
  reason: string;
  dataAsOf: string;
};

export type CalcResult = CalcResultOk | CalcResultBlocked;
