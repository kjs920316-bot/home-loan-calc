import { buildReportPrompt } from "../src/lib/premium/report";
import { DEFAULT_PREMIUM_ANSWERS } from "../src/lib/premium/types";
import { RankedComplex } from "../src/lib/premium/score";
import { ComplexSummary } from "../src/lib/rtms/aggregate";

let failures = 0;

function check(label: string, actual: boolean) {
  console.log(`[${actual ? "OK" : "FAIL"}] ${label}`);
  if (!actual) failures++;
}

function makeSummary(overrides: Partial<ComplexSummary>): ComplexSummary {
  return {
    key: "key",
    aptNm: "래미안강남",
    umdNm: "대치동",
    jibun: "1",
    dealCount: 5,
    latestDealDate: "2026-11-20",
    latestDealAmountWon: 1_500_000_000,
    avgPricePerPyeongWon: 50_000_000,
    buildYear: 2015,
    ...overrides,
  };
}

const rankedWithDistance: RankedComplex = {
  summary: makeSummary({}),
  distanceMeters: 3200,
  score: 0.8,
};
const rankedNoDistance: RankedComplex = {
  summary: makeSummary({ aptNm: "구축빌라", dealCount: 1 }),
  distanceMeters: null,
  score: null,
};

// 1. 기본 케이스: 우선순위 2개 모두 데이터 있음 -> excludedTags 안내 없음
{
  const prompt = buildReportPrompt({
    answers: { ...DEFAULT_PREMIUM_ANSWERS, priorityTags: ["commute", "liquidity"], desiredPriceMinWon: 700_000_000, desiredPriceMaxWon: 900_000_000 },
    ranked: [rankedWithDistance, rankedNoDistance],
    excludedTags: [],
    dataAsOfLabel: "2026년 11월 기준",
  });

  check("출처 문구 포함", prompt.includes("국토교통부 실거래가 공개시스템 자료 활용"));
  check("알선/매물 추천 금지 지침 포함", prompt.includes("알선"));
  check("단정적 투자조언 금지 지침 포함", prompt.includes("지금 사세요"));
  check("단지명(래미안강남) 포함", prompt.includes("래미안강남"));
  check("거리 있는 단지는 km로 표기", prompt.includes("3.2km"));
  check("거리 없는 단지도 에러 없이 단지명 포함", prompt.includes("구축빌라"));
  check("excludedTags 없으면 '반영되지 않았다' 안내 없음", !prompt.includes("반영되지 않았다는 점"));
  check("우선순위 줄에 1순위/2순위 표기", prompt.includes("1순위 직주근접") && prompt.includes("2순위 환금성"));
}

// 2. 학원가/최근 가격흐름 선택(둘 다 데이터 없음) -> excludedTags 안내 있어야 함
{
  const prompt = buildReportPrompt({
    answers: { ...DEFAULT_PREMIUM_ANSWERS, priorityTags: ["school", "investment"] },
    ranked: [rankedWithDistance],
    excludedTags: ["school", "investment"],
    dataAsOfLabel: "2026년 11월 기준",
  });
  check("학원가/최근 가격흐름 제외 안내 포함", prompt.includes("학원가, 투자가치(상승여력)") && prompt.includes("반영되지 않았다는 점"));
}

console.log(`\n총 ${failures === 0 ? "전부 통과" : failures + "개 실패"}`);
process.exit(failures === 0 ? 0 : 1);
