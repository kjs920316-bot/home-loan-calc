import { Answers, CalcResult, LimitBreakdown, LoanRecommendation, RateContext, TargetJeonseResult, TargetPropertyResult } from "./types";
import {
  ACQUISITION_TAX_SOURCE,
  DATA_AS_OF,
  DSR_RATE_BANK,
  ESTIMATED_MISC_COST_WON,
  ESTIMATED_MOVING_COST_WON,
  FIRST_TIME_BUYER_LOAN_CAP_WON,
  getAcquisitionTaxRate,
  getBangongjeWon,
  getBrokerageFeeWon,
  getFirstTimeBuyerTaxReliefWon,
  getJeonseGuaranteeLimitWon,
  getJeonseMaxDepositWon,
  getLocalEduTaxRate,
  getLtvPercent,
  getRegion,
  getRegionCapWon,
  getStressDsrAddonPercent,
  isLoanRestrictedArea,
} from "./regulations";

/**
 * 월 원리금(annuity) 상환액을 구하는 연금 계수.
 * rate=0일 때 0으로 나누지 않도록 분기 처리.
 */
function monthlyPaymentPerWon(annualRatePercent: number, years: number): number {
  const r = annualRatePercent / 100 / 12;
  const n = Math.max(1, Math.round(years * 12));
  if (r === 0) return 1 / n;
  const factor = Math.pow(1 + r, n);
  return (r * factor) / (factor - 1);
}

type LoanAtPrice = {
  loanWon: number;
  ltvLoanWon: number;
  regionCapWon: number | null;
  firstTimeBuyerCapWon: number | null;
  bindingFactor: LimitBreakdown["bindingFactor"];
};

/** 특정 가격에서 받을 수 있는 최대 대출금(LTV/DSR/지역상한/생애최초한도 중 가장 작은 값)을 구합니다. */
function computeLoanAtPrice(
  priceWon: number,
  ltvPercent: number,
  dsrLimitWon: number,
  regionCode: string,
  firstTimeBuyer: boolean,
  mciMcgAvailable: boolean
): LoanAtPrice {
  const bangongjeWon = mciMcgAvailable ? 0 : getBangongjeWon(regionCode);
  const ltvLoanWon = Math.max(0, priceWon * ltvPercent - bangongjeWon);
  const regionCapWon = getRegionCapWon(regionCode, priceWon);
  const firstTimeBuyerCapWon = firstTimeBuyer ? FIRST_TIME_BUYER_LOAN_CAP_WON : null;

  const candidates: { key: LimitBreakdown["bindingFactor"]; value: number }[] = [
    { key: "ltv", value: ltvLoanWon },
    { key: "dsr", value: Math.max(0, dsrLimitWon) },
  ];
  if (regionCapWon !== null) candidates.push({ key: "regionCap", value: regionCapWon });
  if (firstTimeBuyerCapWon !== null) candidates.push({ key: "firstTimeBuyerCap", value: firstTimeBuyerCapWon });

  const binding = candidates.reduce((min, c) => (c.value < min.value ? c : min));
  return { loanWon: Math.max(0, binding.value), ltvLoanWon, regionCapWon, firstTimeBuyerCapWon, bindingFactor: binding.key };
}

type PriceCosts = {
  acquisitionTaxWon: number;
  firstTimeBuyerTaxReliefWon: number;
  brokerageFeeWon: number;
  movingCostWon: number;
  miscCostWon: number;
  totalCashNeededWon: number;
};

/** 특정 가격을 기준으로 취득세/복비/이사비/기타비용을 더한 총 필요자금을 구합니다. */
function computeCostsAtPrice(
  priceWon: number,
  housingStatus: Answers["housingStatus"],
  regulated: boolean,
  firstTimeBuyer: boolean
): PriceCosts {
  const baseAcquisitionTaxWon = priceWon * getAcquisitionTaxRate(housingStatus, priceWon, regulated);
  const baseLocalEduTaxWon = priceWon * getLocalEduTaxRate(housingStatus, priceWon);
  const baseTaxReliefWon = firstTimeBuyer ? getFirstTimeBuyerTaxReliefWon(priceWon, baseAcquisitionTaxWon) : 0;
  // 지방세법 제151조: 취득세가 감면되면 지방교육세도 "같은 감면율"로 줄어듦 — 생애최초 감면이
  // 취득세 본세에서 차지하는 비율만큼 지방교육세도 비례해서 깎는다.
  const reliefRatio = baseAcquisitionTaxWon > 0 ? baseTaxReliefWon / baseAcquisitionTaxWon : 0;
  const localEduTaxReliefWon = baseLocalEduTaxWon * reliefRatio;
  const firstTimeBuyerTaxReliefWon = baseTaxReliefWon + localEduTaxReliefWon;
  const acquisitionTaxWon =
    Math.max(0, baseAcquisitionTaxWon - baseTaxReliefWon) + Math.max(0, baseLocalEduTaxWon - localEduTaxReliefWon);
  const brokerageFeeWon = getBrokerageFeeWon(priceWon);
  const movingCostWon = ESTIMATED_MOVING_COST_WON;
  const miscCostWon = ESTIMATED_MISC_COST_WON;
  return {
    acquisitionTaxWon,
    firstTimeBuyerTaxReliefWon,
    brokerageFeeWon,
    movingCostWon,
    miscCostWon,
    totalCashNeededWon: priceWon + acquisitionTaxWon + brokerageFeeWon + movingCostWon + miscCostWon,
  };
}

/** 이 가격의 집을 사는 데 최소한 필요한 자기자본(총 필요자금 − 최대 대출금)을 구합니다. */
function requiredEquityAtPrice(
  priceWon: number,
  housingStatus: Answers["housingStatus"],
  regulated: boolean,
  ltvPercent: number,
  dsrLimitWon: number,
  regionCode: string,
  firstTimeBuyer: boolean,
  mciMcgAvailable: boolean
): number {
  const costs = computeCostsAtPrice(priceWon, housingStatus, regulated, firstTimeBuyer);
  const { loanWon } = computeLoanAtPrice(priceWon, ltvPercent, dsrLimitWon, regionCode, firstTimeBuyer, mciMcgAvailable);
  return Math.max(0, costs.totalCashNeededWon - loanWon);
}

/**
 * 가진 자기자본으로 살 수 있는 최대 가격을 이분탐색으로 찾습니다. 가격이 오를수록
 * "필요 자기자본"(requiredEquityAtPrice)은 항상 같거나 커지므로(세율·중개수수료 구간이
 * 올라가는 방향으로만 바뀌고, LTV 대출도 가격의 일정 비율이라 가격 상승분을 다 못 따라가므로)
 * 이분탐색이 안전하게 수렴합니다. (생애최초 대출한도 6억원 캡도 가격과 무관한 고정값이라
 * 가격이 오를수록 캡이 차지하는 비중만 커지므로 단조성이 깨지지 않습니다.)
 */
function findMaxAffordablePrice(
  assetsWon: number,
  housingStatus: Answers["housingStatus"],
  regulated: boolean,
  ltvPercent: number,
  dsrLimitWon: number,
  regionCode: string,
  firstTimeBuyer: boolean,
  mciMcgAvailable: boolean
): number {
  if (assetsWon <= 0) return 0;

  let hi = 1_000_000_000; // 10억부터 시작해서 필요하면 두 배씩 넓힘
  while (
    requiredEquityAtPrice(hi, housingStatus, regulated, ltvPercent, dsrLimitWon, regionCode, firstTimeBuyer, mciMcgAvailable) <
      assetsWon &&
    hi < 100_000_000_000
  ) {
    hi *= 2;
  }

  let lo = 0;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (
      requiredEquityAtPrice(mid, housingStatus, regulated, ltvPercent, dsrLimitWon, regionCode, firstTimeBuyer, mciMcgAvailable) <=
      assetsWon
    ) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return lo;
}

export function calculate(answers: Answers, loanYears: number = 30): CalcResult {
  const region = getRegion(answers.regionCode);

  const assetsWon = Math.max(0, answers.assetsWon || 0);
  const annualIncome = Math.max(0, answers.annualGrossIncomeWon || 0);
  const rate = Number.isFinite(answers.interestRatePercent) && answers.interestRatePercent > 0
    ? answers.interestRatePercent
    : 4.5;

  const firstTimeBuyer = answers.housingStatus === "none" && !!answers.firstTimeBuyer;
  const ltvPercent = getLtvPercent(answers.housingStatus, region, firstTimeBuyer);

  // --- DSR 기준 한도 (스트레스 금리 적용, 가격과 무관하게 소득/기존부채로만 결정) ---
  const stressRate = rate + getStressDsrAddonPercent(region);
  // 새 대출 심사 시점에 이미 매도·상환되어 없어질 기존 대출이라면 DSR에 넣지 않습니다.
  // (공식적으로 이름 붙은 "DSR 제외 사유"는 아니고, 그 시점에 실제로 남아있는 빚인지의 문제입니다.
  // 일시적 2주택처럼 매도 전에 새 대출을 먼저 받는 경우는 그 기간 동안 두 대출이 동시에
  // 잡히므로 포함해야 합니다.)
  const existingMonthly =
    answers.existingDebt.hasExistingDebt && !answers.existingDebt.willBeSettledBySaleBeforeNewLoan
      ? Math.max(0, answers.existingDebt.monthlyPaymentWon || 0)
      : 0;
  const maxAnnualDebtService = annualIncome * DSR_RATE_BANK;
  const maxMonthlyDebtService = Math.max(0, maxAnnualDebtService / 12 - existingMonthly);
  const paymentPerWon = monthlyPaymentPerWon(stressRate, loanYears);
  const dsrLimitWon = paymentPerWon > 0 ? maxMonthlyDebtService / paymentPerWon : 0;

  // 매수 가능 가격대(범위)와 목표 매물 체크, 둘 다 "이 가격에서 필요한 자기자본"이라는
  // 같은 함수를 공유합니다 — 이전에는 서로 다른 공식을 써서 숫자가 어긋나는 문제가 있었습니다.
  const maxAffordablePrice = findMaxAffordablePrice(
    assetsWon,
    answers.housingStatus,
    region.regulated,
    ltvPercent,
    dsrLimitWon,
    answers.regionCode,
    firstTimeBuyer,
    answers.mciMcgAvailable
  );
  const loanAtMaxPrice = computeLoanAtPrice(
    maxAffordablePrice,
    ltvPercent,
    dsrLimitWon,
    answers.regionCode,
    firstTimeBuyer,
    answers.mciMcgAvailable
  );

  const breakdown: LimitBreakdown = {
    ltvLimitWon: loanAtMaxPrice.ltvLoanWon,
    dsrLimitWon,
    regionCapWon: loanAtMaxPrice.regionCapWon,
    firstTimeBuyerCapWon: loanAtMaxPrice.firstTimeBuyerCapWon,
    finalLimitWon: loanAtMaxPrice.loanWon,
    bindingFactor: loanAtMaxPrice.bindingFactor,
  };

  const rateContext: RateContext = {
    ltvPercent,
    regionRegulated: region.regulated,
    loanRestricted: isLoanRestrictedArea(region),
    firstTimeBuyer,
    baseRatePercent: rate,
    stressAddonPercent: getStressDsrAddonPercent(region),
    stressRatePercent: stressRate,
  };

  const estimatedAffordableRangeWon: [number, number] = [
    Math.max(0, maxAffordablePrice * 0.95),
    Math.max(0, maxAffordablePrice),
  ];

  const recommendations = buildRecommendations(answers, annualIncome);

  const isJeonse = answers.targetProperty?.transactionType === "jeonse";
  const targetPurchaseResult = isJeonse
    ? null
    : evaluateTargetProperty(answers, region, ltvPercent, dsrLimitWon, assetsWon, firstTimeBuyer, answers.mciMcgAvailable);
  const targetJeonseResult = isJeonse ? evaluateTargetJeonse(answers, region, assetsWon) : null;

  return {
    blocked: false,
    breakdown,
    rateContext,
    estimatedAffordableRangeWon,
    recommendations,
    dataAsOf: DATA_AS_OF,
    taxRateSource: ACQUISITION_TAX_SOURCE,
    targetPurchaseResult,
    targetJeonseResult,
  };
}

/**
 * 특정 목표 매물의 가격을 입력받았을 때 "이 가격 그대로 살 수 있는지"를 판정합니다.
 * 자기자본 + (갭투자가 아니면)대출 또는 (갭투자면)전세보증금 으로 총 필요자금(매매가+취득세+
 * 복비+이사비+기타비용)을 충당할 수 있는지를 봅니다. 대출은 "은행이 빌려줄 수 있는 최대치"를
 * 가정하므로, 이보다 적게 빌려도 되지만 이보다 많이 빌릴 수는 없다는 전제입니다.
 */
function evaluateTargetProperty(
  answers: Answers,
  region: ReturnType<typeof getRegion>,
  ltvPercent: number,
  dsrLimitWon: number,
  assetsWon: number,
  firstTimeBuyer: boolean,
  mciMcgAvailable: boolean
): TargetPropertyResult | null {
  const target = answers.targetProperty;
  if (!target || !target.hasTarget || !(target.priceWon > 0)) return null;

  const priceWon = target.priceWon;
  const costs = computeCostsAtPrice(priceWon, answers.housingStatus, region.regulated, firstTimeBuyer);

  let loanWon = 0;
  let jeonseDepositWon = 0;
  let limitBreakdown: LimitBreakdown | null = null;

  if (target.isGapInvestment) {
    // 갭투자: 은행 대출 없이 세입자의 전세보증금으로 자금을 충당합니다.
    jeonseDepositWon = Math.max(0, target.expectedJeonseDepositWon || 0);
  } else {
    const loanAtPrice = computeLoanAtPrice(priceWon, ltvPercent, dsrLimitWon, answers.regionCode, firstTimeBuyer, mciMcgAvailable);
    loanWon = loanAtPrice.loanWon;
    limitBreakdown = {
      ltvLimitWon: loanAtPrice.ltvLoanWon,
      dsrLimitWon,
      regionCapWon: loanAtPrice.regionCapWon,
      firstTimeBuyerCapWon: loanAtPrice.firstTimeBuyerCapWon,
      finalLimitWon: loanAtPrice.loanWon,
      bindingFactor: loanAtPrice.bindingFactor,
    };
  }

  const requiredEquityWon = Math.max(0, costs.totalCashNeededWon - loanWon - jeonseDepositWon);
  const feasible = assetsWon >= requiredEquityWon;
  const shortfallWon = feasible ? 0 : requiredEquityWon - assetsWon;

  return {
    priceWon,
    isGapInvestment: target.isGapInvestment,
    feasible,
    shortfallWon,
    costBreakdown: {
      requiredEquityWon,
      loanWon,
      jeonseDepositWon,
      acquisitionTaxWon: costs.acquisitionTaxWon,
      firstTimeBuyerTaxReliefWon: costs.firstTimeBuyerTaxReliefWon,
      brokerageFeeWon: costs.brokerageFeeWon,
      movingCostWon: costs.movingCostWon,
      miscCostWon: costs.miscCostWon,
      totalCashNeededWon: costs.totalCashNeededWon,
    },
    limitBreakdown,
  };
}

/**
 * 전세 거래유형일 때: 희망 전세금과 자기자본으로 실제 전세 계약이 가능한지 판정합니다.
 * HF 일반전세자금보증 기준(자세한 수치 출처는 regulations.ts 참고)으로 보증 가능액을 구하고,
 * 전세금에서 그 보증액을 뺀 만큼을 자기자본으로 충당할 수 있는지를 봅니다.
 */
function evaluateTargetJeonse(
  answers: Answers,
  region: ReturnType<typeof getRegion>,
  assetsWon: number
): TargetJeonseResult | null {
  const target = answers.targetProperty;
  if (!target || !target.hasTarget || !(target.priceWon > 0)) return null;

  const depositWon = target.priceWon;
  const maxDepositWon = getJeonseMaxDepositWon(region.metro);

  if (answers.housingStatus === "multiple") {
    return {
      depositWon,
      eligible: false,
      ineligibleReason: "전세자금보증은 본인(+배우자 합산) 주택보유수가 1주택 이내인 경우만 가능해요. 다주택자는 대상이 아니에요.",
      feasible: false,
      shortfallWon: 0,
      costBreakdown: { guaranteeLoanWon: 0, requiredEquityWon: depositWon },
    };
  }

  if (depositWon > maxDepositWon) {
    return {
      depositWon,
      eligible: false,
      ineligibleReason: `이 보증상품은 임차보증금이 ${region.metro ? "수도권 7억원" : "5억원"}을 넘으면 대상이 아니에요.`,
      feasible: false,
      shortfallWon: 0,
      costBreakdown: { guaranteeLoanWon: 0, requiredEquityWon: depositWon },
    };
  }

  const guaranteeLoanWon = getJeonseGuaranteeLimitWon(answers.housingStatus, region.regulated, depositWon) ?? 0;
  const requiredEquityWon = Math.max(0, depositWon - guaranteeLoanWon);
  const feasible = assetsWon >= requiredEquityWon;
  const shortfallWon = feasible ? 0 : requiredEquityWon - assetsWon;

  return {
    depositWon,
    eligible: true,
    ineligibleReason: null,
    feasible,
    shortfallWon,
    costBreakdown: { guaranteeLoanWon, requiredEquityWon },
  };
}

/**
 * 이 앱의 목적은 "어떤 대출상품을 쓸지" 정밀하게 매칭하는 게 아니라 "전체 자금흐름으로
 * 매수가 가능한지"를 보는 것이라, 정책대출 추천은 소득·자산 요건까지 따지지 않고
 * 러프하게 "이런 것도 있다" 정도의 참고 태그만 보여줍니다.
 */
function buildRecommendations(answers: Answers, annualIncome: number): LoanRecommendation[] {
  const recs: LoanRecommendation[] = [];

  if (answers.housingStatus === "none" && answers.firstTimeBuyer) {
    recs.push("생애최초 LTV·취득세 특례");
  }

  if (answers.housingStatus === "none" && annualIncome <= 85_000_000 && answers.marriage.married) {
    recs.push("신혼부부 디딤돌대출");
  } else if (answers.housingStatus === "none") {
    recs.push("디딤돌대출");
  }

  if (answers.children.hasChildren && answers.children.hasChildUnder2) {
    recs.push("신생아특례대출");
  }

  recs.push("일반 주택담보대출");

  return recs;
}
