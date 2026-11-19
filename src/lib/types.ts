export type HousingStatus = "none" | "one" | "multiple";

export type ExistingDebtInfo = {
  hasExistingDebt: boolean;
  monthlyPaymentWon: number; // 기존 대출 월 원리금상환액 합계(원)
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
