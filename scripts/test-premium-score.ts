import { ComplexSummary } from "../src/lib/rtms/aggregate";
import { ScorableComplex, rankComplexes, splitScorableTags } from "../src/lib/premium/score";

let failures = 0;

function check(label: string, actual: boolean) {
  console.log(`[${actual ? "OK" : "FAIL"}] ${label}`);
  if (!actual) failures++;
}

function makeSummary(overrides: Partial<ComplexSummary>): ComplexSummary {
  return {
    key: "key",
    aptNm: "단지",
    umdNm: "동",
    jibun: "1",
    dealCount: 1,
    latestDealDate: "2026-11-01",
    latestDealAmountWon: 500_000_000,
    avgPricePerPyeongWon: 30_000_000,
    buildYear: 2010,
    ...overrides,
  };
}

// 서울시청 근처를 직장위치로 가정.
const WORKPLACE = { lat: 37.5665, lng: 126.978 };
// A: 아주 가까움(을지로 근처), B: 멀리(강남 남쪽), C: 매칭 실패(좌표 없음)
const complexA: ScorableComplex = {
  summary: makeSummary({ key: "A", aptNm: "A단지", dealCount: 2 }),
  location: { lat: 37.566, lng: 126.98 },
};
const complexB: ScorableComplex = {
  summary: makeSummary({ key: "B", aptNm: "B단지", dealCount: 10 }),
  location: { lat: 37.47, lng: 127.05 },
};
const complexC: ScorableComplex = {
  summary: makeSummary({ key: "C", aptNm: "C단지", dealCount: 5 }),
  location: null,
};

// 1. 직주근접만 선택 -> 가까운 A가 1등, 매칭 실패한 C는 score=null로 맨 뒤
{
  const ranked = rankComplexes([complexA, complexB, complexC], ["commute"], { workplace: WORKPLACE });
  check("직주근접만: A(가까움)가 1위", ranked[0].summary.key === "A");
  check("직주근접만: 좌표 없는 C는 score=null로 맨 뒤", ranked[2].summary.key === "C" && ranked[2].score === null);
}

// 2. 환금성만 선택 -> 거래량 제일 많은 B(10건)가 1등
{
  const ranked = rankComplexes([complexA, complexB, complexC], ["liquidity"], { workplace: WORKPLACE });
  check("환금성만: B(거래량 10건)가 1위", ranked[0].summary.key === "B");
}

// 3. 직주근접(1순위) + 환금성(2순위) 둘 다 -> 가중치 2:1이라 그래도 A가 1등이어야 함
//    (A는 거리 점수 1에 가까움, B는 거리 점수는 낮지만 환금성 1위)
{
  const ranked = rankComplexes([complexA, complexB], ["commute", "liquidity"], { workplace: WORKPLACE });
  check("직주근접 1순위+환금성 2순위: 그래도 A가 1위(거리가 가중치 더 큼)", ranked[0].summary.key === "A");
}

// 4. 직장위치 입력 안 함(workplace: null) -> commute 선택해도 전부 거리 null, 환금성 섞였으면 그걸로 대체 점수 산출
{
  const ranked = rankComplexes([complexA, complexB], ["commute", "liquidity"], { workplace: null });
  check(
    "직장위치 없음: commute는 다 null이라 liquidity만 반영되어 B(거래량 10건)가 1위",
    ranked[0].summary.key === "B"
  );
}

// 5. 학군/투자가치만 선택 -> 점수화 가능한 태그가 없어서 전부 score=null
{
  const ranked = rankComplexes([complexA, complexB], ["school", "investment"], { workplace: WORKPLACE });
  check("학군+투자가치만 선택: 데이터가 없어 전부 score=null", ranked.every((r) => r.score === null));
}

// splitScorableTags
{
  const { included, excluded } = splitScorableTags(["commute", "school", "investment", "liquidity"]);
  check("splitScorableTags: commute/liquidity는 included", included.includes("commute") && included.includes("liquidity"));
  check("splitScorableTags: school/investment는 excluded", excluded.includes("school") && excluded.includes("investment"));
}

console.log(`\n총 ${failures === 0 ? "전부 통과" : failures + "개 실패"}`);
process.exit(failures === 0 ? 0 : 1);
