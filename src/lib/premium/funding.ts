import { calculate } from "../calc";
import { formatKoreanWon } from "../money";
import { getBangongjeWon, getLtvPercent, getRegion } from "../regulations";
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
}

/**
 * MCI/MCG(방공제 면제) 가입 여부는 은행·상품마다 달라서 묻지 않고, 무료 계산기 기본값과 같이
 * "방공제 적용"(보수적)으로 계산한다.
 */
export function computeFundingAtPrice(
  priceWon: number,
  answers: Pick<PremiumAnswers, "cashWon" | "annualGrossIncomeWon" | "housingStatus" | "firstTimeBuyer">,
  regionCode: string
): FundingAtPrice {
  const calcAnswers: Answers = {
    housingStatus: answers.housingStatus,
    regionCode,
    assetsWon: answers.cashWon,
    annualGrossIncomeWon: answers.annualGrossIncomeWon,
    existingDebt: { hasExistingDebt: false, monthlyPaymentWon: 0, willBeSettledBySaleBeforeNewLoan: false },
    interestRatePercent: 4.5,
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
    mciMcgAvailable: false,
  };

  const calcResult = calculate(calcAnswers);
  if (calcResult.blocked) {
    throw new Error(`자금 계산 불가: ${calcResult.reason}`);
  }
  const result = calcResult.targetPurchaseResult;
  if (!result || !result.limitBreakdown) {
    throw new Error("자금 계산 결과가 없습니다(매매·실입주 조건으로 호출해야 함).");
  }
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
  const ltv = Math.round(getLtvPercent(answers.housingStatus, region.regulated, firstTime) * 100);
  const bangongje = getBangongjeWon(regionCode);
  const areaLabel = region.regulated ? "규제지역" : "비규제지역";
  switch (f.bindingFactor) {
    case "ltv":
      return `${areaLabel} LTV ${ltv}%(집값의 ${ltv}%) − 방공제 ${formatKoreanWon(bangongje)}까지만 대출돼요.`;
    case "dsr":
      return `집값 기준(LTV ${ltv}%)으론 더 나오지만, 소득 기준(DSR 40%, 스트레스 금리 반영) 한도에 먼저 걸려요.`;
    case "regionCap":
      return "수도권 규제지역 가격구간별 주담대 상한(15억 이하 6억 등)에 걸려요.";
    case "firstTimeBuyerCap":
      return "생애최초 주담대 상한 6억에 걸려요.";
  }
}
