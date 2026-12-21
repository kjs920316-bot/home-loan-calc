import { calculate } from "../src/lib/calc";
import { getLtvPercent, getRegion, getRegionCapWon, getStressDsrAddonPercent } from "../src/lib/regulations";
import { Answers } from "../src/lib/types";

const baseAnswers: Answers = {
  housingStatus: "none",
  firstTimeBuyer: false,
  mciMcgAvailable: false,
  regionCode: "seoul-gangnam",
  assetsWon: 300_000_000,
  annualGrossIncomeWon: 70_000_000,
  existingDebt: { hasExistingDebt: false, monthlyPaymentWon: 0 },
  interestRatePercent: 4.5,
  marriage: { married: true, registered: true, yearsSinceMarriage: 2 },
  children: { hasChildren: true, count: 1, hasChildUnder2: true },
  targetProperty: {
    hasTarget: false,
    transactionType: "purchase",
    priceWon: 0,
    isGapInvestment: false,
    expectedJeonseDepositWon: 0,
  },
};

type Case = { name: string; answers: Answers };

const cases: Case[] = [
  { name: "일반 케이스 (무주택, 서울, 기혼, 2세 이하 자녀)", answers: baseAnswers },
  {
    name: "생애최초 + 규제지역 (LTV 70%/6억원 캡, 취득세 감면 적용)",
    answers: {
      ...baseAnswers,
      firstTimeBuyer: true,
      regionCode: "seoul-gangnam",
      targetProperty: {
        hasTarget: true,
        transactionType: "purchase",
        priceWon: 900_000_000,
        isGapInvestment: false,
        expectedJeonseDepositWon: 0,
      },
    },
  },
  {
    name: "다주택자 + 규제지역 (LTV 0%, 주담대 불가)",
    answers: { ...baseAnswers, housingStatus: "multiple", regionCode: "seoul-gangnam" },
  },
  {
    name: "다주택자 + 비규제지역 (LTV 60%)",
    answers: { ...baseAnswers, housingStatus: "multiple", regionCode: "busan" },
  },
  {
    name: "기존 대출 있음 (월 100만원, DSR에 포함)",
    answers: {
      ...baseAnswers,
      existingDebt: { hasExistingDebt: true, monthlyPaymentWon: 1_000_000 },
    },
  },
  {
    name: "기존 대출 있음 (매도로 상환 예정 → DSR에서 제외, 일반 케이스와 한도 같아야 함)",
    answers: {
      ...baseAnswers,
      existingDebt: {
        hasExistingDebt: true,
        monthlyPaymentWon: 1_000_000,
        willBeSettledBySaleBeforeNewLoan: true,
      },
    },
  },
  {
    name: "소득 0원 (경계값)",
    answers: { ...baseAnswers, annualGrossIncomeWon: 0 },
  },
  {
    name: "자산 0원 (경계값)",
    answers: { ...baseAnswers, assetsWon: 0 },
  },
  {
    name: "금리 0% (경계값, division-by-zero 방어 확인)",
    answers: { ...baseAnswers, interestRatePercent: 0 },
  },
  {
    name: "기존 대출이 소득 대비 과도하게 큰 경우 (음수 방어 확인)",
    answers: {
      ...baseAnswers,
      annualGrossIncomeWon: 30_000_000,
      existingDebt: { hasExistingDebt: true, monthlyPaymentWon: 2_000_000 },
    },
  },
  {
    name: "미혼, 무자녀, 1주택, 비규제지역",
    answers: {
      ...baseAnswers,
      housingStatus: "one",
      regionCode: "gangwon",
      marriage: { married: false },
      children: { hasChildren: false },
    },
  },
  {
    name: "목표 매물 있음 (저렴해서 가능할 것)",
    answers: {
      ...baseAnswers,
      targetProperty: {
        hasTarget: true,
        transactionType: "purchase",
        priceWon: 400_000_000,
        isGapInvestment: false,
        expectedJeonseDepositWon: 0,
      },
    },
  },
  {
    name: "목표 매물 있음 (비싸서 불가할 것, 부족자본 나와야 함)",
    answers: {
      ...baseAnswers,
      targetProperty: {
        hasTarget: true,
        transactionType: "purchase",
        priceWon: 2_000_000_000,
        isGapInvestment: false,
        expectedJeonseDepositWon: 0,
      },
    },
  },
  {
    name: "목표 매물 있음 (갭투자, 전세보증금 활용)",
    answers: {
      ...baseAnswers,
      targetProperty: {
        hasTarget: true,
        transactionType: "purchase",
        priceWon: 500_000_000,
        isGapInvestment: true,
        expectedJeonseDepositWon: 350_000_000,
      },
    },
  },
  {
    name: "전세 희망 (무주택, 자산 충분 → 가능할 것)",
    answers: {
      ...baseAnswers,
      targetProperty: {
        hasTarget: true,
        transactionType: "jeonse",
        priceWon: 400_000_000,
        isGapInvestment: false,
        expectedJeonseDepositWon: 0,
      },
    },
  },
  {
    name: "전세 희망 (자산 적음 → 불가, 부족자본 나와야 함)",
    answers: {
      ...baseAnswers,
      assetsWon: 10_000_000,
      targetProperty: {
        hasTarget: true,
        transactionType: "jeonse",
        priceWon: 400_000_000,
        isGapInvestment: false,
        expectedJeonseDepositWon: 0,
      },
    },
  },
  {
    name: "전세 희망 (다주택자 → 자격 자체가 안 됨)",
    answers: {
      ...baseAnswers,
      housingStatus: "multiple",
      targetProperty: {
        hasTarget: true,
        transactionType: "jeonse",
        priceWon: 400_000_000,
        isGapInvestment: false,
        expectedJeonseDepositWon: 0,
      },
    },
  },
  {
    name: "전세 희망 (임차보증금 상한 초과 → 자격 자체가 안 됨)",
    answers: {
      ...baseAnswers,
      targetProperty: {
        hasTarget: true,
        transactionType: "jeonse",
        priceWon: 800_000_000, // 수도권 상한 7억 초과
        isGapInvestment: false,
        expectedJeonseDepositWon: 0,
      },
    },
  },
];

let failures = 0;

for (const c of cases) {
  try {
    const result = calculate(c.answers);
    if (result.blocked) {
      console.log(`[OK] ${c.name} -> BLOCKED: ${result.reason}`);
      continue;
    }
    const { breakdown, estimatedAffordableRangeWon, recommendations, targetPurchaseResult, targetJeonseResult } =
      result;

    if (!Number.isFinite(breakdown.finalLimitWon) || breakdown.finalLimitWon < 0) {
      throw new Error(`finalLimitWon 비정상 값: ${breakdown.finalLimitWon}`);
    }
    if (
      !Number.isFinite(estimatedAffordableRangeWon[0]) ||
      !Number.isFinite(estimatedAffordableRangeWon[1]) ||
      estimatedAffordableRangeWon[0] < 0
    ) {
      throw new Error(`estimatedAffordableRangeWon 비정상 값: ${estimatedAffordableRangeWon}`);
    }
    if (recommendations.length === 0) {
      throw new Error("recommendations가 비어있음");
    }

    let targetInfo = "";
    if (targetPurchaseResult) {
      const cb = targetPurchaseResult.costBreakdown;
      const allFinite = [
        cb.requiredEquityWon,
        cb.loanWon,
        cb.jeonseDepositWon,
        cb.acquisitionTaxWon,
        cb.brokerageFeeWon,
        cb.movingCostWon,
        cb.miscCostWon,
        cb.totalCashNeededWon,
        targetPurchaseResult.shortfallWon,
      ].every((n) => Number.isFinite(n) && n >= 0);
      if (!allFinite) {
        throw new Error(`targetPurchaseResult 비정상 값: ${JSON.stringify(targetPurchaseResult)}`);
      }
      if (targetPurchaseResult.feasible && targetPurchaseResult.shortfallWon !== 0) {
        throw new Error("feasible=true인데 shortfallWon이 0이 아님");
      }
      if (!targetPurchaseResult.feasible && targetPurchaseResult.shortfallWon <= 0) {
        throw new Error("feasible=false인데 shortfallWon이 0 이하");
      }
      targetInfo =
        `, 목표매물=${targetPurchaseResult.feasible ? "가능" : "불가"}` +
        (targetPurchaseResult.feasible ? "" : `(부족 ${Math.round(targetPurchaseResult.shortfallWon / 10000)}만원)`);
    }

    if (targetJeonseResult) {
      const cb = targetJeonseResult.costBreakdown;
      if (!targetJeonseResult.eligible) {
        if (!targetJeonseResult.ineligibleReason) {
          throw new Error("eligible=false인데 ineligibleReason이 없음");
        }
        targetInfo = `, 전세=자격없음(${targetJeonseResult.ineligibleReason})`;
      } else {
        const allFinite = [cb.guaranteeLoanWon, cb.requiredEquityWon, targetJeonseResult.shortfallWon].every(
          (n) => Number.isFinite(n) && n >= 0
        );
        if (!allFinite) {
          throw new Error(`targetJeonseResult 비정상 값: ${JSON.stringify(targetJeonseResult)}`);
        }
        if (targetJeonseResult.feasible && targetJeonseResult.shortfallWon !== 0) {
          throw new Error("전세 feasible=true인데 shortfallWon이 0이 아님");
        }
        if (!targetJeonseResult.feasible && targetJeonseResult.shortfallWon <= 0) {
          throw new Error("전세 feasible=false인데 shortfallWon이 0 이하");
        }
        targetInfo =
          `, 전세=${targetJeonseResult.feasible ? "가능" : "불가"}` +
          (targetJeonseResult.feasible ? "" : `(부족 ${Math.round(targetJeonseResult.shortfallWon / 10000)}만원)`);
      }
    }

    console.log(
      `[OK] ${c.name} -> 최종한도=${Math.round(breakdown.finalLimitWon / 10000)}만원, ` +
        `매수가능가=${Math.round(estimatedAffordableRangeWon[0] / 10000)}~${Math.round(
          estimatedAffordableRangeWon[1] / 10000
        )}만원, 묶는요인=${breakdown.bindingFactor}, 추천상품수=${recommendations.length}${targetInfo}`
    );
  } catch (err) {
    failures += 1;
    console.error(`[FAIL] ${c.name} ->`, err);
  }
}

// 매도로 상환될 기존 대출은 DSR에서 완전히 빠져서, 기존 대출이 아예 없는 케이스와
// 한도가 정확히 같아야 합니다.
const baseline = calculate(baseAnswers);
const excluded = calculate({
  ...baseAnswers,
  existingDebt: { hasExistingDebt: true, monthlyPaymentWon: 1_000_000, willBeSettledBySaleBeforeNewLoan: true },
});
if (baseline.blocked || excluded.blocked) {
  failures += 1;
  console.error("[FAIL] 매도상환 제외 비교 -> 둘 중 하나가 blocked 상태");
} else if (baseline.breakdown.finalLimitWon !== excluded.breakdown.finalLimitWon) {
  failures += 1;
  console.error(
    `[FAIL] 매도상환 제외 비교 -> baseline=${baseline.breakdown.finalLimitWon}, excluded=${excluded.breakdown.finalLimitWon} (같아야 함)`
  );
} else {
  console.log("[OK] 매도상환 제외 비교 -> 기존 대출 없는 케이스와 한도 일치 확인");
}

// 비규제 수도권(인천·경기 일부)도 "수도권·규제지역" 대출 규제를 받는다(금융위 cnId=2914, no010101/84824·87222)
const rule = (name: string, ok: boolean) => {
  console.log(`${ok ? "[OK]" : "[FAIL]"} ${name}`);
  if (!ok) failures += 1;
};
for (const [code, stress, first, multi, general, cap12] of [
  ["incheon", 3, 0.7, 0, 0.7, 6e8],
  ["gyeonggi-other", 3, 0.7, 0, 0.7, 6e8],
  ["seoul-gangnam", 3, 0.7, 0, 0.4, 6e8],
  ["busan", 1.5, 0.8, 0.6, 0.7, null],
  ["sejong", 1.5, 0.8, 0.6, 0.7, null],
] as const) {
  const r = getRegion(code);
  rule(
    `${r.name}: 스트레스 ${stress} / 생애최초 ${first} / 다주택 ${multi} / 일반 ${general} / 12억 상한 ${cap12}`,
    getStressDsrAddonPercent(r) === stress &&
      getLtvPercent("none", r, true) === first &&
      getLtvPercent("multiple", r) === multi &&
      getLtvPercent("none", r) === general &&
      getRegionCapWon(code, 12e8) === cap12
  );
}
rule("인천 16억 → 상한 4억, 26억 → 2억", getRegionCapWon("incheon", 16e8) === 4e8 && getRegionCapWon("incheon", 26e8) === 2e8);

console.log(`\n총 ${cases.length}개 케이스 중 실패 ${failures}개`);
if (failures > 0) {
  process.exit(1);
}
