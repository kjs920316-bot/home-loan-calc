/**
 * 가능한 여러 입력 조합(더미데이터)을 광범위하게 돌려보면서 NaN/Infinity/음수 같은
 * 이상값이 나오는지, 내부 숫자들이 서로 앞뒤가 맞는지 점검하는 스크립트입니다.
 * 실행: npx tsx scripts/exhaustive-test.ts
 */
import { calculate } from "../src/lib/calc";
import { Answers, CalcResultOk, HousingStatus } from "../src/lib/types";
import { REGIONS } from "../src/lib/regulations";

const HOUSING_STATUSES: HousingStatus[] = ["none", "one", "multiple"];
// 규제+수도권 / 규제+수도권(경기) / 비규제+수도권(경기 그외) / 비규제+수도권(인천) / 비규제+비수도권 / 규제+비수도권(세종) / 비규제+비수도권
const REGION_SAMPLE = ["seoul-gangnam", "gyeonggi-gwacheon", "gyeonggi-other", "incheon", "busan", "sejong", "jeju"];
const ASSET_SAMPLE = [0, 10_000_000, 100_000_000, 500_000_000, 3_000_000_000];
const INCOME_SAMPLE = [0, 20_000_000, 60_000_000, 150_000_000, 500_000_000];
const RATE_SAMPLE = [0, 2.5, 4.5, 10];
const EXISTING_DEBT_SAMPLE: Answers["existingDebt"][] = [
  { hasExistingDebt: false, monthlyPaymentWon: 0 },
  { hasExistingDebt: true, monthlyPaymentWon: 500_000, willBeSettledBySaleBeforeNewLoan: false },
  { hasExistingDebt: true, monthlyPaymentWon: 500_000, willBeSettledBySaleBeforeNewLoan: true },
  { hasExistingDebt: true, monthlyPaymentWon: 5_000_000, willBeSettledBySaleBeforeNewLoan: false }, // 소득 대비 과도한 경우
];
const TARGET_SAMPLE: Answers["targetProperty"][] = [
  { hasTarget: false, priceWon: 0, isGapInvestment: false, expectedJeonseDepositWon: 0 },
  { hasTarget: true, priceWon: 300_000_000, isGapInvestment: false, expectedJeonseDepositWon: 0 }, // 저가, 가능할 가능성 높음
  { hasTarget: true, priceWon: 1_000_000_000, isGapInvestment: false, expectedJeonseDepositWon: 0 }, // 중가
  { hasTarget: true, priceWon: 10_000_000_000, isGapInvestment: false, expectedJeonseDepositWon: 0 }, // 극단적 고가
  { hasTarget: true, priceWon: 500_000_000, isGapInvestment: true, expectedJeonseDepositWon: 400_000_000 }, // 갭투자, 자본으로 충분
  { hasTarget: true, priceWon: 500_000_000, isGapInvestment: true, expectedJeonseDepositWon: 0 }, // 갭투자인데 전세보증금 0 (입력 누락 가정)
  { hasTarget: true, priceWon: 500_000_000, isGapInvestment: true, expectedJeonseDepositWon: 490_000_000 }, // 전세가율 98% 극단치
  { hasTarget: true, priceWon: 100_000_000, isGapInvestment: true, expectedJeonseDepositWon: 200_000_000 }, // 전세보증금이 매매가보다 큰 비현실적 입력(방어 확인)
];
const MARRIAGE_SAMPLE: Answers["marriage"][] = [
  { married: false },
  { married: true, registered: true, yearsSinceMarriage: 1 },
  { married: true, registered: false, yearsSinceMarriage: 0 },
];
const CHILDREN_SAMPLE: Answers["children"][] = [
  { hasChildren: false },
  { hasChildren: true, count: 1, hasChildUnder2: true },
  { hasChildren: true, count: 3, hasChildUnder2: false },
];

function buildCombinations(): Answers[] {
  const combos: Answers[] = [];
  let i = 0;
  for (const housingStatus of HOUSING_STATUSES) {
    for (const regionCode of REGION_SAMPLE) {
      for (const assetsWon of ASSET_SAMPLE) {
        for (const annualGrossIncomeWon of INCOME_SAMPLE) {
          // 조합 폭발을 줄이기 위해 금리/기존대출/목표매물/결혼/자녀는 순환시켜서 섞습니다
          // (풀 카티전곱 대신, 각 축이 최소 한 번씩은 모든 값과 짝지어지도록).
          const rate = RATE_SAMPLE[i % RATE_SAMPLE.length];
          const existingDebt = EXISTING_DEBT_SAMPLE[i % EXISTING_DEBT_SAMPLE.length];
          const targetProperty = TARGET_SAMPLE[i % TARGET_SAMPLE.length];
          const marriage = MARRIAGE_SAMPLE[i % MARRIAGE_SAMPLE.length];
          const children = CHILDREN_SAMPLE[i % CHILDREN_SAMPLE.length];
          i++;

          combos.push({
            housingStatus,
            regionCode,
            assetsWon,
            annualGrossIncomeWon,
            existingDebt,
            interestRatePercent: rate,
            marriage,
            children,
            targetProperty,
          });
        }
      }
    }
  }
  return combos;
}

function isFiniteNonNegative(n: number): boolean {
  return Number.isFinite(n) && n >= -1e-6; // 부동소수점 오차 허용
}

function describe(a: Answers): string {
  const region = REGIONS.find((r) => r.code === a.regionCode);
  return (
    `housing=${a.housingStatus} region=${a.regionCode}(${region?.regulated ? "규제" : "비규제"}` +
    `${region?.metro ? "/수도권" : ""}) assets=${a.assetsWon} income=${a.annualGrossIncomeWon} ` +
    `rate=${a.interestRatePercent} existingDebt=${JSON.stringify(a.existingDebt)} ` +
    `target=${JSON.stringify(a.targetProperty)}`
  );
}

function checkResult(a: Answers, result: ReturnType<typeof calculate>): string[] {
  const errors: string[] = [];
  if (result.blocked) {
    // 현재 로직상 blocked 케이스가 나올 조건이 없어야 합니다 (isBlocked 제거됨).
    errors.push("blocked=true가 반환됨 (현재 로직엔 블록 조건이 없어야 함)");
    return errors;
  }

  const ok = result as CalcResultOk;
  const { breakdown, estimatedAffordableRangeWon, recommendations, targetPropertyResult } = ok;

  if (!isFiniteNonNegative(breakdown.ltvLimitWon)) errors.push(`ltvLimitWon 이상값: ${breakdown.ltvLimitWon}`);
  if (!isFiniteNonNegative(breakdown.dsrLimitWon)) errors.push(`dsrLimitWon 이상값: ${breakdown.dsrLimitWon}`);
  if (breakdown.regionCapWon !== null && !isFiniteNonNegative(breakdown.regionCapWon))
    errors.push(`regionCapWon 이상값: ${breakdown.regionCapWon}`);
  if (!isFiniteNonNegative(breakdown.finalLimitWon)) errors.push(`finalLimitWon 이상값: ${breakdown.finalLimitWon}`);

  const expectedMin = Math.min(
    breakdown.ltvLimitWon,
    breakdown.dsrLimitWon,
    breakdown.regionCapWon ?? Infinity
  );
  if (Math.abs(breakdown.finalLimitWon - Math.max(0, expectedMin)) > 1) {
    errors.push(
      `finalLimitWon(${breakdown.finalLimitWon})이 min(ltv,dsr,regionCap)(${expectedMin})과 안 맞음`
    );
  }

  if (!isFiniteNonNegative(estimatedAffordableRangeWon[0]) || !isFiniteNonNegative(estimatedAffordableRangeWon[1])) {
    errors.push(`estimatedAffordableRangeWon 이상값: ${estimatedAffordableRangeWon}`);
  }
  if (estimatedAffordableRangeWon[0] > estimatedAffordableRangeWon[1] + 1) {
    errors.push(`range[0]이 range[1]보다 큼: ${estimatedAffordableRangeWon}`);
  }

  if (recommendations.length === 0) errors.push("recommendations 비어있음");

  if (targetPropertyResult) {
    const cb = targetPropertyResult.costBreakdown;
    const fields: [string, number][] = [
      ["requiredEquityWon", cb.requiredEquityWon],
      ["loanWon", cb.loanWon],
      ["jeonseDepositWon", cb.jeonseDepositWon],
      ["acquisitionTaxWon", cb.acquisitionTaxWon],
      ["brokerageFeeWon", cb.brokerageFeeWon],
      ["movingCostWon", cb.movingCostWon],
      ["miscCostWon", cb.miscCostWon],
      ["totalCashNeededWon", cb.totalCashNeededWon],
      ["shortfallWon", targetPropertyResult.shortfallWon],
    ];
    for (const [name, value] of fields) {
      if (!isFiniteNonNegative(value)) errors.push(`targetPropertyResult.${name} 이상값: ${value}`);
    }

    const recomputedTotal =
      targetPropertyResult.priceWon + cb.acquisitionTaxWon + cb.brokerageFeeWon + cb.movingCostWon + cb.miscCostWon;
    if (Math.abs(recomputedTotal - cb.totalCashNeededWon) > 1) {
      errors.push(`totalCashNeededWon 불일치: 재계산=${recomputedTotal}, 실제=${cb.totalCashNeededWon}`);
    }

    if (targetPropertyResult.feasible && targetPropertyResult.shortfallWon !== 0) {
      errors.push("feasible=true인데 shortfallWon!=0");
    }
    if (!targetPropertyResult.feasible && targetPropertyResult.shortfallWon <= 0) {
      errors.push("feasible=false인데 shortfallWon<=0");
    }

    if (targetPropertyResult.isGapInvestment && cb.loanWon !== 0) {
      errors.push("갭투자인데 loanWon이 0이 아님");
    }
    if (!targetPropertyResult.isGapInvestment && cb.jeonseDepositWon !== 0) {
      errors.push("갭투자가 아닌데 jeonseDepositWon이 0이 아님");
    }
  } else if (a.targetProperty.hasTarget && a.targetProperty.priceWon > 0) {
    errors.push("목표매물을 입력했는데 targetPropertyResult가 null");
  }

  return errors;
}

const combos = buildCombinations();
let failCount = 0;
let checkedCount = 0;

for (const a of combos) {
  checkedCount++;
  let result: ReturnType<typeof calculate>;
  try {
    result = calculate(a);
  } catch (err) {
    failCount++;
    console.error(`[FAIL] 예외 발생 -> ${describe(a)}\n  ${err}`);
    continue;
  }
  const errors = checkResult(a, result);
  if (errors.length > 0) {
    failCount++;
    console.error(`[FAIL] ${describe(a)}`);
    for (const e of errors) console.error(`  - ${e}`);
  }
}

console.log(`\n총 ${checkedCount}개 조합 중 실패 ${failCount}개`);
if (failCount > 0) {
  process.exit(1);
} else {
  console.log("모든 조합에서 이상값 없음 확인.");
}
