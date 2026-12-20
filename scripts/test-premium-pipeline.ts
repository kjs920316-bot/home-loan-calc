import {
  academyDongKey,
  academyTopPercents,
  coordForDoroJuso,
  regionCodeForSigungu,
  type ComplexIndexEntry,
} from "../src/lib/premium/complexIndex";
import { metricWeights, percentileOf, pickAreaCell, runPremiumPipeline } from "../src/lib/premium/pipeline";
import { DEFAULT_PREMIUM_ANSWERS, type PremiumAnswers } from "../src/lib/premium/types";

let fail = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "[OK]" : "[FAIL]"} ${name}${detail ? " — " + detail : ""}`);
  if (!ok) fail++;
}

// --- complexIndex 순수 함수
check("서울 구 → 규제 코드", regionCodeForSigungu("11350", "노원구") === "seoul-nowon");
check("분당구 → 규제 코드", regionCodeForSigungu("41135", "성남시 분당구") === "gyeonggi-seongnam-bundang");
check("과천시(시 전체 지정)", regionCodeForSigungu("41290", "과천시") === "gyeonggi-gwacheon");
check("동탄구 → 규제", regionCodeForSigungu("41597", "화성시 동탄구") === "gyeonggi-hwaseong-dongtan");
check("화성시 병점구 → 비규제", regionCodeForSigungu("41595", "화성시 병점구") === "gyeonggi-other");
check("남양주 → 비규제", regionCodeForSigungu("41360", "남양주시") === "gyeonggi-other");
check("읍+리 학원 키", academyDongKey("화성시 만세구", "봉담읍 상리") === "화성시 만세구 봉담읍");
const ap = academyTopPercents({ "강남구 대치동": 1237, "노원구 중계동": 456, "x 동": 10 }, ["a 동", "b 동", "강남구 대치동"]);
check("학원 최다 동 상위 소수", ap.get("강남구 대치동")!.topPercent <= 20, `${ap.get("강남구 대치동")!.topPercent}`);
check("학원 0개 동 포함", ap.get("a 동")!.count === 0 && ap.get("a 동")!.topPercent > 50);
const coordIdx = new Map([["강남구|삼성로|212|0", { lat: 37.5, lng: 127.06 }]]);
check("도로명 → 좌표", coordForDoroJuso("서울특별시 강남구 삼성로 212", coordIdx)?.lat === 37.5);
check("도로명 형식 틀리면 null", coordForDoroJuso("", coordIdx) === null);

// --- pipeline 순수 함수
check("백분위 중간", percentileOf([1, 2, 3], 2) === 50);
const w = metricWeights(["school", "commute"]);
check("학군 1순위 가중 3, 직주근접은 가중 없음", w.academy === 3 && w.turnover === 1 && w.trend === 1);

function cx(over: Partial<ComplexIndexEntry> & { aptSeq: string }): ComplexIndexEntry {
  return {
    name: over.aptSeq,
    sggCd: "41360",
    sggNm: "남양주시",
    umdNm: "다산동",
    regionCode: "gyeonggi-other",
    regulated: false,
    households: 1000,
    buildYear: 2018,
    lat: 37.61,
    lng: 127.15,
    deals12m: 50,
    areas: [{ areaM2: 84, recentMedianWon: 700_000_000, recentCount: 5, priorMedianWon: 680_000_000, priorCount: 5 }],
    trend: { changePercent: 2, validCells: 8, sampleNote: "own" },
    academy: { count: 100, topPercent: 20 },
    ...over,
  };
}
const cell = pickAreaCell(
  cx({ aptSeq: "p", areas: [
    { areaM2: 59, recentMedianWon: 600_000_000, recentCount: 9, priorMedianWon: null, priorCount: 0 },
    { areaM2: 84, recentMedianWon: 750_000_000, recentCount: 3, priorMedianWon: null, priorCount: 0 },
    { areaM2: 114, recentMedianWon: 950_000_000, recentCount: 20, priorMedianWon: null, priorCount: 0 },
  ] }),
  600_000_000, 800_000_000, [58, 136]
);
check("가격대 안 칸 중 거래 많은 칸", cell?.areaM2 === 59);

const answers: PremiumAnswers = {
  ...DEFAULT_PREMIUM_ANSWERS,
  priorityTags: ["school"],
  cashWon: 300_000_000,
  annualGrossIncomeWon: 70_000_000,
  desiredPriceMinWon: 600_000_000,
  desiredPriceMaxWon: 800_000_000,
  areaBand: "medium",
};
const index: ComplexIndexEntry[] = [
  cx({ aptSeq: "A", lat: 37.601, academy: { count: 400, topPercent: 2 } }),
  cx({ aptSeq: "B", lat: 37.602, academy: { count: 5, topPercent: 85 }, deals12m: 200 }),
  cx({ aptSeq: "SMALL", households: 300 }),
  cx({ aptSeq: "PRICEY", areas: [{ areaM2: 84, recentMedianWon: 1_200_000_000, recentCount: 5, priorMedianWon: null, priorCount: 0 }] }),
  cx({ aptSeq: "FAR", lat: 37.0, lng: 127.0 }),
  cx({ aptSeq: "SLOW", lat: 37.603 }),
  cx({ aptSeq: "SEOUL", sggCd: "11350", sggNm: "노원구", umdNm: "중계동", regionCode: "seoul-nowon", regulated: true, lat: 37.65, lng: 127.07, academy: { count: 456, topPercent: 1 } }),
];

(async () => {
  const calls: string[] = [];
  const r = await runPremiumPipeline(index, {
    answers,
    workplace: { lat: 37.4979, lng: 127.0276, label: "강남역" },
    commuteLimitMinutes: 60,
    getCommute: async (from) => {
      const name = index.find((c) => c.lat === from.lat && c.lng === from.lng)!.aptSeq;
      calls.push(name);
      return { minutes: name === "SLOW" ? 75 : 45, transfers: 1 };
    },
    now: new Date("2026-12-20T00:00:00Z"),
  });
  const names = r.complexes.map((c) => c.name);
  check("가격대 밖 제외", !names.includes("PRICEY"));
  check("500세대 미만 제외", !names.includes("SMALL"));
  check("직선거리 밖은 카카오 조회도 안 함", !calls.includes("FAR"), calls.join(","));
  check("통근 한도 초과 제외", !names.includes("SLOW"));
  check("남은 단지 포함", ["A", "B", "SEOUL"].every((n) => names.includes(n)), names.join(","));
  check("깔때기 단계 기록", r.funnel.length >= 5, r.funnel.map((f) => `${f.label}:${f.count}`).join(" > "));
  const seoul = r.complexes.find((c) => c.name === "SEOUL")!;
  const a = r.complexes.find((c) => c.name === "A")!;
  check("규제지역 단지는 주담대가 더 적음", seoul.funding.mortgageWon < a.funding.mortgageWon, `${seoul.funding.mortgageWon} vs ${a.funding.mortgageWon}`);
  const b = r.complexes.find((c) => c.name === "B")!;
  check("학원 적은 단지에 약점 표시", b.weaknesses.some((x) => x.includes("학원")), b.weaknesses.join(" / "));
  check("통근 숫자 표시", a.commute?.minutes === 45 && a.commute.destinationLabel === "강남역");
  check("자금 개요 규제/비규제 2개", r.fundingOverviews.length === 2);

  // 직장 없음 → 카카오 호출 없음, 점수 상위 그룹
  let called = 0;
  const r2 = await runPremiumPipeline(index, { answers, workplace: null, commuteLimitMinutes: null, getCommute: async () => (called++, { minutes: 1, transfers: 0 }) });
  check("직장 없으면 카카오 호출 0", called === 0);
  check("직장 없으면 통근 null", r2.complexes.every((c) => c.commute === null) && r2.commuteLimitMinutes === null);

  if (fail) process.exit(1);
  console.log("\n총 전부 통과");
})();

// --- 역 검색 결과 파싱
import { parseStationResults } from "../src/lib/transit/kakaoLocal";
const st = parseStationResults([
  { place_name: "강남역 2호선", address_name: "서울 강남구 역삼동 858", category_group_code: "SW8", x: "127.0276", y: "37.4979" },
  { place_name: "강남역 2호선", address_name: "서울 강남구 역삼동 858", category_group_code: "SW8", x: "127.0276", y: "37.4979" },
  { place_name: "강남역 신분당선", address_name: "서울 강남구 역삼동 858", category_group_code: "SW8", x: "127.028", y: "37.497" },
  { place_name: "부산역 1호선", address_name: "부산 동구 초량동", category_group_code: "SW8", x: "129.04", y: "35.11" },
  { place_name: "강남카페", address_name: "서울 강남구", category_group_code: "CE7", x: "127", y: "37.5" },
]);
check("역 검색: 지하철역만·수도권만·중복 제거", st.length === 2 && st[0].lat === 37.4979, st.map((s) => s.name).join(","));
