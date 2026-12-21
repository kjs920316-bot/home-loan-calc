import { calculate } from "../calc";
import { formatKoreanWon } from "../money";
import { MARKET_MORTGAGE_RATE, getBangongjeWon, getLtvPercent, getRegion } from "../regulations";
import { computeRepaymentSummary } from "../repayment";
import type { Answers, LimitBreakdown } from "../types";
import type { PremiumAnswers } from "./types";

/**
 * 특정 단지 가격에서의 자금 계산표 — 무료 계산기(calc.ts)와 같은 대출·취득세 로직을 그대로 쓴다
 * (두 화면 숫자가 어긋나지 않게). 사용자 결정(2026-12-20, A안): 매수가능액을 우리가 추정해서
 * 거르지 않고, 사용자가 입력한 희망 가격대로 거른 뒤 단지마다 "주담대 + 현금 + 부족분"을 보여준다.
 *
 * 신용대출은 아직 넣지 않는다 — 신용대출 한도·DSR 산정 기준을 공식 원문으로 확인하기 전이라
 * (확인 후 creditLoanRoomWon 같은 필드로 추가 예정).
 */
export const REPAYMENT_YEARS = 30;

/** 주담대 월 상환액(30년, 거치 없음, 시중 평균금리) */
export interface MonthlyRepayment {
  ratePercent: number;
  /** 예: "2026년 10월" */
  rateMonthLabel: string;
  years: number;
  /** 원리금균등: 매달 같은 금액 */
  equalPIWon: number;
  equalPITotalInterestWon: number;
  /** 원금균등: 첫 달이 가장 많고 매달 줄어든다 */
  equalPrincipalFirstWon: number;
  equalPrincipalLastWon: number;
  equalPrincipalTotalInterestWon: number;
}

export function computeMonthlyRepayment(loanWon: number): MonthlyRepayment | null {
  if (!(loanWon > 0)) return null;
  const base = { loanWon, annualRatePercent: MARKET_MORTGAGE_RATE.percent, years: REPAYMENT_YEARS, graceYears: 0 };
  const pi = computeRepaymentSummary({ ...base, method: "equalPI" });
  const ep = computeRepaymentSummary({ ...base, method: "equalPrincipal" });
  return {
    ratePercent: MARKET_MORTGAGE_RATE.percent,
    rateMonthLabel: MARKET_MORTGAGE_RATE.monthLabel,
    years: REPAYMENT_YEARS,
    equalPIWon: Math.round(pi.firstMonthPaymentWon),
    equalPITotalInterestWon: Math.round(pi.totalInterestWon),
    equalPrincipalFirstWon: Math.round(ep.firstMonthPaymentWon),
    equalPrincipalLastWon: Math.round(ep.lastMonthPaymentWon),
    equalPrincipalTotalInterestWon: Math.round(ep.totalInterestWon),
  };
}

export interface FundingAtPrice {
  priceWon: number;
  /** 취득세(지방교육세 포함) + 중개보수 + 이사비 + 기타 */
  extraCostsWon: number;
  /** 집값 + 부대비용 */
  totalNeededWon: number;
  /** LTV·DSR·가격구간 상한·생애최초 상한 중 가장 작은 값 */
  mortgageWon: number;
  bindingFactor: LimitBreakdown["bindingFactor"];
  /** 보유현금 중 이 집에 들어가는 돈(부족하면 보유현금 전부) */
  cashUsedWon: number;
  /** 보유현금 + 주담대로 못 채우는 돈 — 신용대출·퇴직금 등으로 메워야 함. 0이면 충분 */
  shortfallWon: number;
  /** 주담대가 0이면 null */
  repayment: MonthlyRepayment | null;
  /** 모기지보험(MCI·MCG)에 가입하지 못해 방공제를 뺄 때. 대출액이 그대로면 null */
  withoutInsurance: { mortgageWon: number; shortfallWon: number } | null;
}

type MoneyAnswers = Pick<PremiumAnswers, "cashWon" | "annualGrossIncomeWon" | "housingStatus" | "firstTimeBuyer">;

/**
 * 방공제는 먼저 빼지 않고 모기지보험(MCI·MCG)에 가입한 것으로 계산한 뒤, 가입하지 못했을 때 줄어드는 금액을
 * 같이 보여준다(사용자 결정 2026-12-21). 가입 가능 여부는 은행·시기마다 다르다.
 */
function toCalcAnswers(priceWon: number, answers: MoneyAnswers, regionCode: string, insured = true): Answers {
  return {
    housingStatus: answers.housingStatus,
    regionCode,
    assetsWon: answers.cashWon,
    annualGrossIncomeWon: answers.annualGrossIncomeWon,
    existingDebt: { hasExistingDebt: false, monthlyPaymentWon: 0, willBeSettledBySaleBeforeNewLoan: false },
    interestRatePercent: MARKET_MORTGAGE_RATE.percent,
    marriage: { married: false },
    children: { hasChildren: false },
    targetProperty: {
      hasTarget: true,
      transactionType: "purchase",
      priceWon,
      isGapInvestment: false,
      expectedJeonseDepositWon: 0,
    },
    firstTimeBuyer: answers.firstTimeBuyer,
    mciMcgAvailable: insured,
  };
}

function purchaseAt(priceWon: number, answers: MoneyAnswers, regionCode: string, insured: boolean) {
  const calcResult = calculate(toCalcAnswers(priceWon, answers, regionCode, insured));
  if (calcResult.blocked) {
    throw new Error(`자금 계산 불가: ${calcResult.reason}`);
  }
  const result = calcResult.targetPurchaseResult;
  if (!result || !result.limitBreakdown) {
    throw new Error("자금 계산 결과가 없습니다(매매·실입주 조건으로 호출해야 함).");
  }
  return { ...result, limitBreakdown: result.limitBreakdown };
}

export function computeFundingAtPrice(priceWon: number, answers: MoneyAnswers, regionCode: string): FundingAtPrice {
  const result = purchaseAt(priceWon, answers, regionCode, true);
  const bare = purchaseAt(priceWon, answers, regionCode, false);
  const c = result.costBreakdown;
  const totalNeededWon = c.totalCashNeededWon;
  const mortgageWon = c.loanWon;
  return {
    priceWon,
    extraCostsWon: totalNeededWon - priceWon,
    totalNeededWon,
    mortgageWon,
    bindingFactor: result.limitBreakdown.bindingFactor,
    cashUsedWon: Math.min(answers.cashWon, Math.max(0, totalNeededWon - mortgageWon)),
    shortfallWon: result.shortfallWon,
    repayment: computeMonthlyRepayment(mortgageWon),
    withoutInsurance:
      bare.costBreakdown.loanWon < mortgageWon ? { mortgageWon: bare.costBreakdown.loanWon, shortfallWon: bare.shortfallWon } : null,
  };
}

/** 가격대를 모르는 사람에게 채워줄 범위: 살 수 있는 최대 금액의 ±15%(사용자 결정 2026-12-19) */
const SUGGEST_MARGIN = 0.15;

export interface SuggestedPriceRange {
  /** 현금+주담대로 살 수 있는 최대 집값(부대비용까지 감안) */
  regulatedMaxWon: number;
  otherMaxWon: number;
  minWon: number;
  maxWon: number;
}

/** 현금·소득·주택 보유로 살 수 있는 최대 집값을 규제/비규제 지역별로 구해 희망 가격대를 제안한다(신용대출은 빼고 계산). */
export function suggestPriceRange(answers: MoneyAnswers): SuggestedPriceRange | null {
  if (!(answers.cashWon > 0)) return null;
  const maxAt = (code: string) => {
    const r = calculate(toCalcAnswers(0, answers, code));
    return r.blocked ? 0 : r.estimatedAffordableRangeWon[1];
  };
  const regulatedMaxWon = maxAt("seoul-nowon");
  const otherMaxWon = maxAt("gyeonggi-other");
  const round = (v: number) => Math.round(v / 10_000_000) * 10_000_000;
  return {
    regulatedMaxWon,
    otherMaxWon,
    minWon: round(Math.min(regulatedMaxWon, otherMaxWon) * (1 - SUGGEST_MARGIN)),
    maxWon: round(Math.max(regulatedMaxWon, otherMaxWon) * (1 + SUGGEST_MARGIN)),
  };
}

/** 대출 한도를 정한 이유를 초보자가 읽을 수 있는 한 줄로 풀어 쓴다(카드 하단 설명용). */
export function explainMortgageLimit(
  f: FundingAtPrice,
  answers: Pick<PremiumAnswers, "housingStatus" | "firstTimeBuyer">,
  regionCode: string
): string {
  const region = getRegion(regionCode);
  const firstTime = answers.housingStatus === "none" && answers.firstTimeBuyer;
  const ltv = Math.round(getLtvPercent(answers.housingStatus, region, firstTime) * 100);
  const bangongje = getBangongjeWon(regionCode);
  const areaLabel = region.regulated ? "규제지역" : "비규제지역";
  if (ltv === 0) return "수도권·규제지역에서는 2주택 이상이면 집을 살 때 주담대를 받을 수 없어요(LTV 0%).";
  switch (f.bindingFactor) {
    case "ltv":
      return `${areaLabel} LTV ${ltv}%(집값의 ${ltv}%)까지 대출돼요. 모기지보험에 가입하지 못하면 여기서 방공제 ${formatKoreanWon(bangongje)}을 빼요.`;
    case "dsr":
      return `집값 기준(LTV ${ltv}%)으론 더 나오지만, 소득 기준(DSR 40%, 스트레스 금리 반영) 한도에 먼저 걸려요.`;
    case "regionCap":
      return "수도권·규제지역의 집값별 주담대 상한(15억 이하 6억, 25억 이하 4억, 초과 2억)에 걸려요.";
    case "firstTimeBuyerCap":
      return "생애최초 주담대 상한 6억에 걸려요.";
  }
}
