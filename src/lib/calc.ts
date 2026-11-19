import { Answers, CalcResult, LimitBreakdown, LoanRecommendation, TargetPropertyResult } from "./types";
import {
  ACQUISITION_TAX_SOURCE,
  DATA_AS_OF,
  DSR_RATE_BANK,
  ESTIMATED_MISC_COST_WON,
  ESTIMATED_MOVING_COST_WON,
  getAcquisitionTaxRate,
  getBrokerageFeeWon,
  getLtvPercent,
  getRegion,
  getRegionCapWon,
  getStressDsrAddonPercent,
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

/**
 * 담보가치(집값) 추정 없이, "자기자본 + 대출한도"로 매수 가능가를 역산하는
 * 단순화된 로직입니다. LTV는 집값 대비 비율이라 순환 참조가 생기므로,
 * 스켈레톤에서는 자기자본을 기준으로 역산하는 근사식을 사용합니다.
 * TODO: 실제로는 반복 계산(iteration) 또는 방정식 풀이로 더 정확하게 구해야 함.
 */
export function calculate(answers: Answers, loanYears: number = 30): CalcResult {
  const region = getRegion(answers.regionCode);

  const assetsWon = Math.max(0, answers.assetsWon || 0);
  const annualIncome = Math.max(0, answers.annualGrossIncomeWon || 0);
  const rate = Number.isFinite(answers.interestRatePercent) && answers.interestRatePercent > 0
    ? answers.interestRatePercent
    : 4.5;

  const ltvPercent = getLtvPercent(answers.housingStatus, region.regulated);

  // --- LTV 기준 한도 ---
  const impliedPropertyValueByLtv = ltvPercent < 1 ? assetsWon / (1 - ltvPercent) : assetsWon;
  const ltvLimitWon = Math.max(0, impliedPropertyValueByLtv - assetsWon);

  // --- DSR 기준 한도 (스트레스 금리 적용) ---
  const stressRate = rate + getStressDsrAddonPercent(region.regulated);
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

  // 가격 구간별 지역 한도(regionCap)는 매수가 기준인데 매수가 자체를 구하는 중이라 순환참조가
  // 생깁니다. LTV/DSR만으로 추정한 매수가(regionCap 적용 전)를 구간 판정용 근사치로 씁니다.
  const preCapEstimatedPrice = assetsWon + Math.max(0, Math.min(ltvLimitWon, dsrLimitWon));
  const regionCapWon = getRegionCapWon(answers.regionCode, preCapEstimatedPrice);

  const candidates: { key: LimitBreakdown["bindingFactor"]; value: number }[] = [
    { key: "ltv", value: ltvLimitWon },
    { key: "dsr", value: dsrLimitWon },
  ];
  if (regionCapWon !== null) candidates.push({ key: "regionCap", value: regionCapWon });

  const binding = candidates.reduce((min, c) => (c.value < min.value ? c : min));

  const breakdown: LimitBreakdown = {
    ltvLimitWon,
    dsrLimitWon,
    regionCapWon,
    finalLimitWon: Math.max(0, binding.value),
    bindingFactor: binding.key,
  };

  // 보유 자금(자기자본+대출한도) = 매수가 + 매수가 x 취득세율 이므로 매수가 = 자금 / (1+세율).
  // 세율 자체가 매수가 구간(6억/9억)에 따라 달라져 순환참조가 생기는데, 구간이 성긴 계단식이라
  // 2회 반복(iteration)이면 충분히 수렴합니다.
  const grossAffordable = assetsWon + breakdown.finalLimitWon;
  let estimatedPrice = grossAffordable;
  for (let i = 0; i < 2; i++) {
    const taxRate = getAcquisitionTaxRate(answers.housingStatus, estimatedPrice, region.regulated);
    estimatedPrice = grossAffordable / (1 + taxRate);
  }
  const estimatedAffordableRangeWon: [number, number] = [
    Math.max(0, estimatedPrice * 0.95),
    Math.max(0, estimatedPrice),
  ];

  const recommendations = buildRecommendations(answers, annualIncome);

  const targetPropertyResult = evaluateTargetProperty(answers, region, ltvPercent, dsrLimitWon, assetsWon);

  return {
    blocked: false,
    breakdown,
    estimatedAffordableRangeWon,
    recommendations,
    dataAsOf: DATA_AS_OF,
    taxRateSource: ACQUISITION_TAX_SOURCE,
    targetPropertyResult,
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
  assetsWon: number
): TargetPropertyResult | null {
  const target = answers.targetProperty;
  if (!target || !target.hasTarget || !(target.priceWon > 0)) return null;

  const priceWon = target.priceWon;
  const taxRate = getAcquisitionTaxRate(answers.housingStatus, priceWon, region.regulated);
  const acquisitionTaxWon = priceWon * taxRate;
  const brokerageFeeWon = getBrokerageFeeWon(priceWon);
  const movingCostWon = ESTIMATED_MOVING_COST_WON;
  const miscCostWon = ESTIMATED_MISC_COST_WON;
  const totalCashNeededWon = priceWon + acquisitionTaxWon + brokerageFeeWon + movingCostWon + miscCostWon;

  let loanWon = 0;
  let jeonseDepositWon = 0;

  if (target.isGapInvestment) {
    // 갭투자: 은행 대출 없이 세입자의 전세보증금으로 자금을 충당합니다.
    jeonseDepositWon = Math.max(0, target.expectedJeonseDepositWon || 0);
  } else {
    const ltvLoanForPrice = priceWon * ltvPercent;
    const regionCapForPrice = getRegionCapWon(answers.regionCode, priceWon);
    const candidates = [ltvLoanForPrice, dsrLimitWon];
    if (regionCapForPrice !== null) candidates.push(regionCapForPrice);
    loanWon = Math.max(0, Math.min(...candidates));
  }

  const requiredEquityWon = Math.max(0, totalCashNeededWon - loanWon - jeonseDepositWon);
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
      acquisitionTaxWon,
      brokerageFeeWon,
      movingCostWon,
      miscCostWon,
      totalCashNeededWon,
    },
  };
}

function buildRecommendations(answers: Answers, annualIncome: number): LoanRecommendation[] {
  const recs: LoanRecommendation[] = [];

  // TODO: 실제 디딤돌/신생아특례 소득·자산 요건으로 교체 필요 (플레이스홀더 기준)
  if (answers.housingStatus === "none" && annualIncome <= 85_000_000 && answers.marriage.married) {
    recs.push({
      productName: "신혼부부 디딤돌대출 (TODO: 요건 검증 필요)",
      reason: "무주택 + 혼인 상태 + 소득 구간 추정 기준 충족 가능성",
      priority: 1,
    });
  }

  if (answers.children.hasChildren && answers.children.hasChildUnder2) {
    recs.push({
      productName: "신생아특례대출 (TODO: 요건 검증 필요)",
      reason: "2세 이하 자녀 보유 — 신생아특례 대상 가능성",
      priority: 1,
    });
  }

  if (answers.housingStatus === "none" && recs.length === 0) {
    recs.push({
      productName: "디딤돌대출 (TODO: 요건 검증 필요)",
      reason: "무주택 세대주 기준 일반 디딤돌 대상 가능성",
      priority: 2,
    });
  }

  recs.push({
    productName: "일반 주택담보대출",
    reason: "정책대출 요건 미충족 시 기본 옵션",
    priority: 3,
  });

  return recs.sort((a, b) => a.priority - b.priority);
}
