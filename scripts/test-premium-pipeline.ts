import {
  academyTopPercents,
  coordForDoroJuso,
  regionCodeForSigungu,
  type ComplexIndexEntry,
} from "../src/lib/premium/complexIndex";
import { makeRadiusCounter } from "../src/lib/academy/radius";
import { monthlyBurden, priceConfidence, turnoverPercent, turnoverScore, FIRST_COMMUTE_CALLS, GROUP_SIZE, MAX_COMMUTE_CALLS, commuteScore, metricShares, percentileOf, pickAreaCell, runPremiumPipeline } from "../src/lib/premium/pipeline";
import { buildAreaOptions, inArea, searchAreas } from "../src/lib/premium/area";
import { computeFundingAtPrice, computeMonthlyRepayment, suggestPriceRange } from "../src/lib/premium/funding";
import { annualGrossFromMonthlyNet, annualNetFromGross } from "../src/lib/premium/netIncome";
import { MARKET_MORTGAGE_RATE } from "../src/lib/regulations";
import { cleanRecords, type ReportRecord } from "../src/lib/premium/lastRequest";
import { formatShortWon } from "../src/lib/money";
import { AREA_PRESETS, DEFAULT_PREMIUM_ANSWERS, ageRangeLabel, areaRangeLabel, pyeongOf, searchPriceRange, type PremiumAnswers } from "../src/lib/premium/types";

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
check("인천 → 비규제 인천", regionCodeForSigungu("28290", "검단구") === "incheon");
const ap = academyTopPercents({ "강남구 대치동": 1237, "노원구 중계동": 456, "x 동": 10 }, ["a 동", "b 동", "강남구 대치동"]);
check("학원 최다 동 상위 소수", ap.get("강남구 대치동")!.topPercent <= 20, `${ap.get("강남구 대치동")!.topPercent}`);
check("학원 0개 동 포함", ap.get("a 동")!.count === 0 && ap.get("a 동")!.topPercent > 50);
const coordIdx = new Map([["강남구|삼성로|212|0", { lat: 37.5, lng: 127.06 }]]);
check("도로명 → 좌표", coordForDoroJuso("서울특별시 강남구 삼성로 212", coordIdx)?.lat === 37.5);
check("도로명 형식 틀리면 null", coordForDoroJuso("", coordIdx) === null);

// --- pipeline 순수 함수
check("백분위 중간", percentileOf([1, 2, 3], 2) === 50);
check("통근 15분 구간 점수", [10, 15, 16, 30, 31, 45, 60, 61, 75, 76, 120].map(commuteScore).join() === "100,100,80,80,60,60,40,20,20,0,0", [10, 15, 16, 30, 31, 45, 60, 61, 75, 76, 120].map(commuteScore).join());
const ALL = ["academy", "commute", "turnover", "trend"] as const;
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const pc = (w: Record<string, number>) => [w.academy, w.commute, w.turnover, w.trend].map((v) => +(v * 100).toFixed(1)).join("/");
check("비중 1순위 45·2순위 30·나머지 12.5", pc(metricShares(["school", "liquidity"], ALL)) === "45/12.5/30/12.5" && pc(metricShares(["investment", "commute"], ALL)) === "12.5/30/12.5/45");
check("1개만 고르면 나머지 셋이 2순위(33/22/22/22)", pc(metricShares(["school"], ALL)) === "33.3/22.2/22.2/22.2", pc(metricShares(["school"], ALL)));
check("안 고르면 모두 25", pc(metricShares([], ALL)) === "25/25/25/25");
const w3 = metricShares(["school"], ["turnover"]);
check("다른 지표가 없으면 손바뀜만", w3.turnover === 1 && w3.academy === 0);
check("손바뀜 구간 점수", [0, 1.9, 2, 3.9, 4, 6, 7.9, 8, 10, 25].map(turnoverScore).join() === "0,0,20,20,40,60,60,80,100,100");
check("500세대 40건 = 1,000세대 80건", turnoverPercent(40, 500) === 8 && turnoverPercent(80, 1000) === 8);
const w4 = metricShares(["liquidity"], ["academy", "turnover", "trend"]);
check("재택: 통근 빼고 합 1", w4.commute === 0 && near(w4.academy + w4.turnover + w4.trend, 1));

// 반경 카운터: 무작위 점으로 전수 계산과 비교
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pts = Array.from({ length: 3000 }, () => ({ lat: 37.3 + rnd() * 0.4, lng: 126.8 + rnd() * 0.5 }));
const counter = makeRadiusCounter(pts);
const kx = 111.2 * Math.cos((37.5 * Math.PI) / 180);
const brute = (q: { lat: number; lng: number }) => pts.filter((a) => ((a.lat - q.lat) * 111.2) ** 2 + ((a.lng - q.lng) * kx) ** 2 <= 9).length;
check("반경 3km 격자 = 전수 계산", pts.slice(0, 200).every((q) => counter(q) === brute(q)));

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
  areaMinM2: 67,
  areaMaxM2: 92,
};
const index: ComplexIndexEntry[] = [
  cx({ aptSeq: "A", lat: 37.601, academy: { count: 400, topPercent: 2 } }),
  cx({ aptSeq: "B", lat: 37.602, academy: { count: 5, topPercent: 85 }, deals12m: 200 }),
  cx({ aptSeq: "SMALL", households: 200 }),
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
  check("300세대 미만은 넓혀도 제외", !names.includes("SMALL"));
  check("직선거리 밖은 카카오 조회도 안 함", !calls.includes("FAR"), calls.join(","));
  check("통근 한도 초과 제외", !names.includes("SLOW"));
  check("남은 단지 포함", ["A", "B", "SEOUL"].every((n) => names.includes(n)), names.join(","));
  const seoul = r.complexes.find((c) => c.name === "SEOUL")!;
  const a = r.complexes.find((c) => c.name === "A")!;
  check("규제지역 단지는 주담대가 더 적음", seoul.funding.mortgageWon < a.funding.mortgageWon, `${seoul.funding.mortgageWon} vs ${a.funding.mortgageWon}`);
  const b = r.complexes.find((c) => c.name === "B")!;
  check("학원 적은 단지에 약점 표시", b.weaknesses.some((x) => x.includes("학원")), b.weaknesses.join(" / "));
  check("통근 숫자 표시", a.commute?.minutes === 45 && a.commute.destinationLabel === "강남역");
  check("맨 위 매수가능 금액: 규제 < 비규제, 가능 묶음은 그 금액 이하", r.buyingPower!.regulatedMaxWon < r.buyingPower!.otherMaxWon && r.complexes.filter((c) => c.funding.shortfallWon <= 0).every((c) => c.price.priceWon <= r.buyingPower!.otherMaxWon));
  check("자금 개요 규제/비규제 2개", r.fundingOverviews.length === 2);

  check("자금 묶음 순서: 가능한 곳 먼저", r.complexes.map((c) => c.funding.shortfallWon > 0).join().match(/^(false,?)*(true,?)*$/) !== null);
  check("리포트에 비중은 싣지 않음", !("scoreShares" in r));
  check("단계별 남은 수: 줄어들기만 함, 마지막 = 실은 단지 수", r.funnel.every((f, i) => i === 0 || f.count <= r.funnel[i - 1].count) && r.funnel.at(-1)!.count === r.complexes.length, r.funnel.map((f) => f.count).join(">"));

  // 적합도 순위(2026-12-22): 묶음마다 1부터, 희망 동네가 없으면 점수 내림차순
  for (const short of [false, true]) {
    const g = r.complexes.filter((c) => c.funding.shortfallWon > 0 === short);
    check(`순위: ${short ? "추가 자금" : "가능"} 묶음 1부터 차례로`, g.every((c, i) => c.rank === i + 1), g.map((c) => c.rank).join(","));
    check(`순위: ${short ? "추가 자금" : "가능"} 묶음 점수 내림차순`, g.every((c, i) => i === 0 || g[i - 1].fitScore >= c.fitScore), g.map((c) => c.fitScore).join(","));
    check("순위: 1위는 위 단지 비교 없음", g.length === 0 || (g[0].versusAbove === null && !g[0].closeToAbove));
  }
  check("순위 근거는 2개 이하", r.complexes.every((c) => c.reasons.length <= 2));
  check("부담률: 주담대 있는 단지는 계산됨", r.complexes.filter((c) => c.funding.repayment).every((c) => c.burden !== null && c.burden.paymentPercent > c.burden.interestPercent));

  // 준공 조건
  const ages = [cx({ aptSeq: "NEW", buildYear: 2021 }), cx({ aptSeq: "OLD", buildYear: 1990 }), cx({ aptSeq: "OLDFAR", buildYear: 1990, lat: 36.5 }), cx({ aptSeq: "NOYEAR", buildYear: null })];
  const runAge = (maxAgeYears: number | null) =>
    runPremiumPipeline(ages, { answers: { ...answers, maxAgeYears }, workplace: { lat: 37.4979, lng: 127.0276, label: "강남역" }, commuteLimitMinutes: 60, getCommute: async () => ({ minutes: 40, transfers: 0 }), now: new Date("2026-12-20T00:00:00Z") });
  const age5 = await runAge(5);
  check("준공 5년 이내만(2021년 포함), 연도 모르면 제외", age5.complexes.map((c) => c.name).join() === "NEW");
  check("결과 적으면 안내, 거리 밖은 세지 않음", age5.ageNotice?.includes("2곳") === true, age5.ageNotice ?? "");
  const ageAny = await runAge(null);
  check("상관없음이면 거르지 않음", ageAny.complexes.length === 3 && ageAny.ageNotice === null);

  const over = await runPremiumPipeline(ages, { answers: { ...answers, minAgeYears: 30 }, workplace: null, commuteLimitMinutes: null, getCommute: async () => ({ minutes: 1, transfers: 0 }), now: new Date("2026-12-20T00:00:00Z") });
  check("준공 30년 이상만", over.complexes.map((c) => c.name).sort().join() === "OLD,OLDFAR");
  check("준공 이름", ageRangeLabel(0, null) === null && ageRangeLabel(0, 15) === "15년 이내" && ageRangeLabel(30, null) === "30년 이상" && ageRangeLabel(10, 20) === "10~20년");

  // 평형·가격 표기
  check("평형 이름", areaRangeLabel(0, 9999) === "평형 상관없음" && areaRangeLabel(59, 84) === "전용 59㎡(약 24평형) ~ 84㎡(약 34평형)" && areaRangeLabel(93, 9999) === "전용 93㎡(약 37평형) 이상" && areaRangeLabel(0, 59) === "전용 59㎡(약 24평형) 이하", areaRangeLabel(59, 84));
  check("평형 버튼이 끊김 없이 이어짐", AREA_PRESETS[2][1] === AREA_PRESETS[1][2] + 1 && AREA_PRESETS[3][1] === AREA_PRESETS[2][2] + 1);
  check("분양 평형 어림", [59, 74, 85, 102, 114].map(pyeongOf).join() === "24,30,34,41,46", [59, 74, 85, 102, 114].map(pyeongOf).join());
  check("금액 짧은 표기", [900_000_000, 912_000_000, 950_000_000, 55_000_000, 99_996_000, 0].map(formatShortWon).join() === "9억원,9.12억원,9.5억원,5,500만원,1억원,0만원", [900_000_000, 912_000_000, 950_000_000, 55_000_000, 99_996_000, 0].map(formatShortWon).join());
  const at84 = await runPremiumPipeline([cx({ aptSeq: "T849", areas: [{ areaM2: 85, recentMedianWon: 700_000_000, recentCount: 5, priorMedianWon: null, priorCount: 0 }] })], { answers: { ...answers, areaMinM2: 80, areaMaxM2: 84 }, workplace: null, commuteLimitMinutes: null, getCommute: async () => ({ minutes: 1, transfers: 0 }) });
  check("84㎡까지 고르면 84.9㎡(자료엔 85)도 포함", at84.complexes.length === 1);

  // 좁은 가격대
  const narrow = searchPriceRange(900_000_000, 900_000_000);
  check("9억~9억 → 8.55~9.45억", narrow.widened && narrow.minWon === 855_000_000 && narrow.maxWon === 945_000_000);
  check("폭 10% 이상이면 그대로", !searchPriceRange(855_000_000, 945_000_000).widened && !searchPriceRange(600_000_000, 800_000_000).widened);
  check("넓힌 범위는 고른 범위를 포함", [[880, 900], [900, 985], [500, 549]].every(([a, b]) => { const w = searchPriceRange(a * 1e6, b * 1e6); return w.minWon <= a * 1e6 && w.maxWon >= b * 1e6; }));
  const same = await runPremiumPipeline([cx({ aptSeq: "NEAR", areas: [{ areaM2: 84, recentMedianWon: 730_000_000, recentCount: 5, priorMedianWon: null, priorCount: 0 }] })], { answers: { ...answers, desiredPriceMinWon: 700_000_000, desiredPriceMaxWon: 700_000_000 }, workplace: null, commuteLimitMinutes: null, getCommute: async () => ({ minutes: 1, transfers: 0 }) });
  check("최소=최대여도 근처 가격이 나오고 안내", same.complexes.length === 1 && same.priceNotice!.includes("6.65억원~7.35억원") && r.priceNotice === null, same.priceNotice ?? "");

  // 모기지보험: 서울 LTV 한도면 방공제만큼 차이, DSR·상한에 걸리면 차이가 방공제 이하, 대출 0이면 없음
  const mi = { cashWon: 300_000_000, annualGrossIncomeWon: 80_000_000, housingStatus: "none" as const, firstTimeBuyer: false };
  const f7 = computeFundingAtPrice(700_000_000, mi, "seoul-nowon");
  check("서울 7억: LTV 40% 전액, 보험 없으면 5,500만 감소·부족분도 그만큼 증가", f7.mortgageWon === 280_000_000 && f7.withoutInsurance!.mortgageWon === 225_000_000 && f7.withoutInsurance!.shortfallWon - f7.shortfallWon === 55_000_000, JSON.stringify([f7.mortgageWon, f7.shortfallWon, f7.withoutInsurance]));
  check("대출이 없으면 보험 안내도 없음", computeFundingAtPrice(700_000_000, { ...mi, housingStatus: "multiple" }, "seoul-nowon").withoutInsurance === null);
  const dsr = computeFundingAtPrice(700_000_000, { ...mi, annualGrossIncomeWon: 30_000_000, firstTimeBuyer: true }, "seoul-nowon");
  check("소득 한도에 걸리면 보험과 무관", dsr.bindingFactor === "dsr" && dsr.withoutInsurance === null, dsr.bindingFactor);

  // 다시 보기: 처음 고른 단지만 조회하고, 시간이 한도를 조금 넘어도 같은 단지를 보여준다
  {
    const many = Array.from({ length: 60 }, (_, i) => cx({ aptSeq: `R${i}`, umdNm: `가${i}동`, deals12m: 20 + i }));
    const wp = { lat: many[0].lat!, lng: many[0].lng!, label: "역" };
    let calls = 0;
    let ids: string[] = [];
    const go = (minutes: number, only?: string[]) => ((calls = 0), runPremiumPipeline(many, { answers, workplace: wp, commuteLimitMinutes: 60, only, onPicked: (x) => (ids = x), getCommute: async () => (calls++, { minutes, transfers: 0 }) }));
    const one = await go(59);
    const [c1, picks] = [calls, ids];
    const two = await go(61, picks);
    check("다시 보기는 고른 곳만 조회하고 같은 단지", c1 >= 20 && calls === picks.length && picks.length === one.complexes.length && picks.length > 0 && two.complexes.map((c) => c.name).join() === one.complexes.map((c) => c.name).join(), `${c1}→${calls}, ${one.complexes.length}곳`);
  }

  // 내 리포트 기록
  const H = 3600_000;
  const rec = (id: string, hoursAgo: number, done = true): ReportRecord => ({ requestId: id, answers, at: 1e12 - hoursAgo * H, done, saved: false, title: "학군", detail: "" });
  const kept = cleanRecords([rec("old", 30), rec("new", 1), rec("lost", 30, false), rec("pending", 2, false)], 1e12);
  check("24시간 지나면 소득·현금은 지우고 목록만 남김, 못 받은 요청은 삭제", kept.map((x) => `${x.requestId}:${x.answers !== null}`).join() === "new:true,pending:true,old:false", kept.map((x) => `${x.requestId}:${x.answers !== null}`).join());
  check("기록은 최대 20건", cleanRecords(Array.from({ length: 30 }, (_, i) => rec(`${i}`, i / 10)), 1e12).length === 20);

  // 세대수 완화
  const wide = (nBig: number, extra: ComplexIndexEntry[], pa: PremiumAnswers["preferredAreas"] = []) =>
    runPremiumPipeline([...Array.from({ length: nBig }, (_, i) => cx({ aptSeq: `W${i}`, umdNm: `라${i}동` })), ...extra], { answers: { ...answers, preferredAreas: pa }, workplace: null, commuteLimitMinutes: null, getCommute: async () => ({ minutes: 1, transfers: 0 }) });
  const small = cx({ aptSeq: "S350", households: 350, umdNm: "마동", deals12m: 200, academy: { count: 900, topPercent: 1 } });
  const w9 = await wide(9, [small]);
  check("500세대↑가 10곳 미만이면 300세대까지 넓힘", w9.complexes.some((c) => c.name === "S350" && c.weaknesses.some((x) => x.includes("500세대 미만"))) && w9.householdNotice!.includes("9곳뿐"), w9.householdNotice ?? "");
  const w10 = await wide(10, [small]);
  check("10곳이면 넓히지 않음", !w10.complexes.some((c) => c.name === "S350") && w10.householdNotice === null);
  const wp = await wide(10, [small, { ...small, aptSeq: "S360", umdNm: "바동" }], [{ label: "경기 남양주시 마동", sido: "41", sggNm: "남양주시", umdNm: "마동" }]);
  check("희망 동네에 큰 단지가 없으면 그 동네만 넓힘", wp.complexes[0].name === "S350" && !wp.complexes.some((c) => c.name === "S360") && wp.householdNotice!.includes("그 동네만"), wp.householdNotice ?? "");

  // 실수령 → 세전
  check("실수령 환산 왕복 오차 10만원 이내", [2500, 3600, 5000, 7000, 10000, 15000, 30000].every((v) => Math.abs(annualGrossFromMonthlyNet(annualNetFromGross(v * 10000) / 12) - v * 10000) <= 100_000));
  console.log("     세전 3000/5000/7000/1억 → 월 실수령(만원)", [3000, 5000, 7000, 10000].map((v) => Math.round(annualNetFromGross(v * 10000) / 12 / 10000)).join("/"));
  check("실수령은 소득이 늘면 늘어남", Array.from({ length: 200 }, (_, i) => annualNetFromGross((i + 1) * 2_000_000)).every((v, i, a) => i === 0 || v > a[i - 1]));

  // 가격대 제안: 최대 금액에서는 부족분 0, 조금 넘으면 부족
  const me = { cashWon: 300_000_000, annualGrossIncomeWon: 70_000_000, housingStatus: "none" as const, firstTimeBuyer: false };
  const sg = suggestPriceRange(me)!;
  check("제안 최대 금액에서 부족분 0, 1% 넘으면 부족", computeFundingAtPrice(Math.floor(sg.regulatedMaxWon) - 1000, me, "seoul-nowon").shortfallWon === 0 && computeFundingAtPrice(sg.regulatedMaxWon * 1.01, me, "seoul-nowon").shortfallWon > 0, `규제 ${(sg.regulatedMaxWon / 1e8).toFixed(2)}억, 비규제 ${(sg.otherMaxWon / 1e8).toFixed(2)}억 → ${sg.minWon / 1e8}~${sg.maxWon / 1e8}억`);
  check("현금 0이면 제안 없음", suggestPriceRange({ ...me, cashWon: 0 }) === null);

  // 월 상환액: 표준 공식과 비교
  const L = 300_000_000;
  const mr = MARKET_MORTGAGE_RATE.percent / 1200;
  const rep = computeMonthlyRepayment(L)!;
  check("원리금균등 = 공식", Math.abs(rep.equalPIWon - (L * mr) / (1 - Math.pow(1 + mr, -360))) < 2, `${rep.equalPIWon}`);
  check("원금균등 첫 달·마지막 달·총이자 = 공식", Math.abs(rep.equalPrincipalFirstWon - (L / 360 + L * mr)) < 2 && Math.abs(rep.equalPrincipalLastWon - (L / 360) * (1 + mr)) < 2 && Math.abs(rep.equalPrincipalTotalInterestWon - (L * mr * 361) / 2) < 2, `${rep.equalPrincipalFirstWon} → ${rep.equalPrincipalLastWon}`);
  check("대출 0이면 상환표 없음", computeMonthlyRepayment(0) === null);

  // 희망 동네
  const places = [
    { sggCd: "11350", sggNm: "노원구", umdNm: "상계동", households: 900 },
    { sggCd: "11350", sggNm: "노원구", umdNm: "중계동", households: 300 },
    { sggCd: "41135", sggNm: "성남시 분당구", umdNm: "정자동", households: 700 },
    { sggCd: "41111", sggNm: "수원시 장안구", umdNm: "정자동", households: 700 },
  ];
  const opts = buildAreaOptions(places, 500);
  const find = (q: string) => searchAreas(opts, q).map((o) => o.label);
  check("구 검색 → 구 먼저, 하위 동 다음", find("노원").join() === "서울 노원구,서울 노원구 상계동,서울 노원구 중계동", find("노원").join());
  check("같은 이름 동은 둘 다", find("정자동").length === 2);
  check("시+동으로 좁히기", find("성남 정자동").join() === "경기 성남시 분당구 정자동");
  check("구가 있는 시 전체도 고를 수 있음", find("성남시")[0] === "경기 성남시" && inArea(places[2], opts.find((o) => o.label === "경기 성남시")!) && !inArea(places[3], opts.find((o) => o.label === "경기 성남시")!));
  check("500세대 이상만 셈", opts.find((o) => o.label === "서울 노원구")!.bigComplexes === 1);
  const nowon = { label: "서울 노원구", sido: "11", sggNm: "노원구", umdNm: null };
  const gangnam = { lat: 37.4979, lng: 127.0276, label: "강남역" };
  const mix = [
    ...Array.from({ length: 30 }, (_, i) => cx({ aptSeq: `P${i}`, umdNm: `가${i % 6}동`, sggCd: "11350", sggNm: "노원구", regionCode: "seoul-nowon", regulated: true, lat: 37.62 + i * 0.0001, academy: { count: 1, topPercent: 90 } })),
    ...Array.from({ length: 30 }, (_, i) => cx({ aptSeq: `Q${i}`, umdNm: `나${i % 6}동`, sggCd: "11290", sggNm: "성북구", regionCode: "seoul-seongbuk", regulated: true, lat: 37.6 + i * 0.0001 })),
  ];
  const runMix = async (prefMinutes: number, idx = mix, extra: Partial<PremiumAnswers> = {}) => {
    let calls2 = 0;
    const rep2 = await runPremiumPipeline(idx, { answers: { ...answers, preferredAreas: [nowon], ...extra }, workplace: gangnam, commuteLimitMinutes: 60, getCommute: async (f) => (calls2++, { minutes: f.lat >= 37.62 ? prefMinutes : 40, transfers: 0 }) });
    return { rep: rep2, calls2 };
  };
  const m1 = await runMix(50);
  check("희망 동네가 점수 낮아도 먼저", m1.rep.complexes.length === GROUP_SIZE && m1.rep.complexes.every((c) => c.inPreferredArea) && m1.calls2 === FIRST_COMMUTE_CALLS, m1.rep.areaNotice ?? "");
  const m2 = await runMix(90);
  check("희망 동네가 다 멀면 다른 동네 + 이유 안내", m2.rep.complexes.length === GROUP_SIZE && m2.rep.areaNotice!.includes("통근 60분") && m2.rep.areaNotice!.includes("다른 동네 5곳"), m2.rep.areaNotice ?? "");
  const m3 = await runMix(50, [...mix.slice(0, 2), ...mix.slice(30)]);
  check("희망 동네가 모자라면 다른 동네로 채움", m3.rep.complexes.slice(0, 2).every((c) => c.inPreferredArea) && m3.rep.complexes.length === 5 && m3.calls2 === FIRST_COMMUTE_CALLS, m3.rep.areaNotice ?? "");
  const m4 = await runMix(50, mix.map((c, i) => (i < 30 ? { ...c, households: 200 } : c)));
  check("소규모 단지뿐이면 이유 안내", m4.rep.areaNotice!.includes("300세대"), m4.rep.areaNotice ?? "");
  check("희망 동네 없으면 안내 없음", r.areaNotice === null && r.complexes.every((c) => !c.inPreferredArea));

  // 한 동 최대 3곳
  const sanggye = mix.map((c, i) => (i < 30 ? { ...c, umdNm: "상계동" } : c));
  const m5 = await runMix(50, sanggye);
  const inDong = m5.rep.complexes.filter((c) => c.dongLabel.includes("상계동")).length;
  check("구를 골라도 한 동은 최대 3곳, 나머지는 다른 동네", inDong === 3 && m5.rep.complexes.length === GROUP_SIZE, m5.rep.areaNotice ?? "");
  const m6 = await runMix(50, sanggye, { preferredAreas: [{ ...nowon, label: "서울 노원구 상계동", umdNm: "상계동" }] });
  check("그 동을 직접 고르면 제한 없음", m6.rep.complexes.filter((c) => c.dongLabel.includes("상계동")).length === GROUP_SIZE);
  const m7 = await runPremiumPipeline(Array.from({ length: 12 }, (_, i) => cx({ aptSeq: `T${i}`, areas: [{ areaM2: 84, recentMedianWon: i % 2 ? 610_000_000 : 790_000_000, recentCount: 5, priorMedianWon: null, priorCount: 0 }] })), { answers, workplace: null, commuteLimitMinutes: null, getCommute: async () => ({ minutes: 1, transfers: 0 }) });
  check("두 자금 묶음을 합쳐 한 동 3곳", m7.complexes.length === 3, `${m7.complexes.length}`);

  // 후보 많을 때: 묶음별 상한, 호출 상한, 한쪽이 모자라면 다른 쪽에 배분
  const many = [
    ...Array.from({ length: 40 }, (_, i) => cx({ aptSeq: `R${i}`, umdNm: `다${i % 6}동`, sggCd: "11350", sggNm: "노원구", regionCode: "seoul-nowon", regulated: true, lat: 37.6 + i * 0.0001 })),
    ...Array.from({ length: 3 }, (_, i) => cx({ aptSeq: `G${i}`, lat: 37.59 + i * 0.0001 })),
  ];
  let n = 0;
  const rm = await runPremiumPipeline(many, { answers: { ...answers, cashWon: 400_000_000 }, workplace: { lat: 37.4979, lng: 127.0276, label: "강남역" }, commuteLimitMinutes: 60, getCommute: async () => (n++, { minutes: 40, transfers: 0 }) });
  const okN = rm.complexes.filter((c) => c.funding.shortfallWon <= 0).length;
  check("모자란 묶음에 더 볼 후보가 없으면 추가 조회 안 함", n === FIRST_COMMUTE_CALLS, `${n}`);
  check("묶음마다 상한", okN === 3 && rm.complexes.length - okN === GROUP_SIZE, `가능 ${okN}, 추가 ${rm.complexes.length - okN}`);

  // 추가 조회: 처음 20곳이 거의 다 멀면 10곳 더
  let ex = 0;
  const far = Array.from({ length: 40 }, (_, i) => cx({ aptSeq: `E${i}`, umdNm: `하${i}동`, regionCode: "seoul-nowon", regulated: true, lat: 37.6 + i * 0.0001 }));
  const re = await runPremiumPipeline(far, { answers, workplace: gangnam, commuteLimitMinutes: 60, getCommute: async () => ({ minutes: ++ex > 22 ? 40 : 90, transfers: 0 }) });
  check("결과가 모자라면 10곳 더 조회, 상한 30", ex === MAX_COMMUTE_CALLS && re.complexes.length === GROUP_SIZE, `${ex}회, ${re.complexes.length}곳`);
  let ex2 = 0;
  await runPremiumPipeline(far, { answers, workplace: gangnam, commuteLimitMinutes: 60, getCommute: async () => (ex2++, { minutes: 40, transfers: 0 }) });
  check("다 찼으면 더 조회하지 않음", ex2 === FIRST_COMMUTE_CALLS, `${ex2}`);

  // 자료 없는 지표는 빼고 계산, 화면엔 null
  const rn = await runPremiumPipeline([cx({ aptSeq: "N", academy: null, trend: { changePercent: null, validCells: 0, sampleNote: "sigunguFallback" } })], { answers, workplace: null, commuteLimitMinutes: null, getCommute: async () => ({ minutes: 1, transfers: 0 }) });
  check("학원·가격흐름 자료 없음 → null", rn.complexes[0].academy === null && rn.complexes[0].priceTrend.changePercent === null);

  // 직장 없음 → 카카오 호출 없음, 점수 상위 그룹
  let called = 0;
  const r2 = await runPremiumPipeline(index, { answers, workplace: null, commuteLimitMinutes: null, getCommute: async () => (called++, { minutes: 1, transfers: 0 }) });
  check("직장 없으면 카카오 호출 0", called === 0);
  check("직장 없으면 통근 null", r2.complexes.every((c) => c.commute === null) && r2.commuteLimitMinutes === null);

  // #89 신축(준공 2년 이내)은 손바뀜 점수 = 후보 평균, 화면엔 판단 보류
  const liq = { ...answers, priorityTags: ["liquidity" as const] };
  const nb = await runPremiumPipeline(
    [
      cx({ aptSeq: "OLD_HI", deals12m: 100 }), // 10% → 100점
      cx({ aptSeq: "OLD_LO", deals12m: 20 }), // 2% → 20점
      cx({ aptSeq: "NEW", buildYear: 2025, deals12m: 900 }), // 90%지만 평균 60점
    ],
    { answers: liq, workplace: null, commuteLimitMinutes: null, getCommute: async () => ({ minutes: 1, transfers: 0 }), now: new Date("2026-12-23T00:00:00Z") }
  );
  const byName = (n: string) => nb.complexes.find((c) => c.name === n)!;
  const nNew = byName("NEW");
  check("신축: 화면에 판단 보류 표시", nNew.turnover?.newBuild === true && byName("OLD_HI").turnover?.newBuild === undefined);
  check(
    "신축: 점수는 평균이라 두 기존 단지 사이",
    nNew.fitScore < byName("OLD_HI").fitScore && nNew.fitScore > byName("OLD_LO").fitScore,
    `${byName("OLD_HI").fitScore} / ${nNew.fitScore} / ${byName("OLD_LO").fitScore}`
  );
  check("신축: 환금성 이유·약점 문구 없음", !nNew.reasons.some((x) => x.includes("환금성")) && !nNew.weaknesses.some((x) => x.includes("환금성")));
  const nb2 = await runPremiumPipeline([cx({ aptSeq: "OLD3", buildYear: 2023, deals12m: 20 })], { answers: liq, workplace: null, commuteLimitMinutes: null, getCommute: async () => ({ minutes: 1, transfers: 0 }), now: new Date("2026-12-23T00:00:00Z") });
  // 동점이면 손바뀜률로 정렬 — 신축은 후보 평균(5.45%)이라 5.9%와 5.0% 사이
  const tie = await runPremiumPipeline(
    [cx({ aptSeq: "T_HI", deals12m: 59 }), cx({ aptSeq: "T_LO", deals12m: 50 }), cx({ aptSeq: "T_NEW", buildYear: 2026, deals12m: 0 })],
    { answers: liq, workplace: null, commuteLimitMinutes: null, getCommute: async () => ({ minutes: 1, transfers: 0 }), now: new Date("2026-12-23T00:00:00Z") }
  );
  const order = tie.complexes.map((c) => `${c.name}:${c.fitScore}`).join(",");
  check("신축: 동점 정렬도 평균 손바뀜률(가운데)", tie.complexes.map((c) => c.name).join() === "T_HI,T_NEW,T_LO", order);
  check("준공 3년차는 신축 아님", nb2.complexes[0].turnover?.newBuild === undefined);

  if (fail) process.exit(1);
  console.log("\n총 전부 통과");
})();

// --- 가격 신뢰도(2026-12-22)
check("신뢰도 높음: 5건·폭 10%", priceConfidence({ method: "weighted3m", count: 5, priceWon: 500, lowWon: 480, highWon: 530 }) === "high");
check("신뢰도 보통: 5건이지만 폭 20%", priceConfidence({ method: "weighted3m", count: 5, priceWon: 500, lowWon: 450, highWon: 550 }) === "medium");
check("신뢰도 보통: 3건", priceConfidence({ method: "weighted3m", count: 3, priceWon: 500, lowWon: 495, highWon: 505 }) === "medium");
check("신뢰도 낮음: 2건", priceConfidence({ method: "weighted3m", count: 2, priceWon: 500, lowWon: 500, highWon: 500 }) === "low");
check("신뢰도 낮음: 6개월 중간값 대체", priceConfidence({ method: "median6m", count: 9, priceWon: 500, lowWon: null, highWon: null }) === "low");

// --- 실수령 대비 부담률(2026-12-22)
{
  const f = computeFundingAtPrice(500_000_000, { cashWon: 200_000_000, annualGrossIncomeWon: 70_000_000, housingStatus: "none", firstTimeBuyer: false }, "gyeonggi-other");
  const b = monthlyBurden(f, 70_000_000)!;
  const net = Math.round(annualNetFromGross(70_000_000) / 12);
  check("부담률: 실수령 = 세전 7천 추정 실수령", b.monthlyNetWon === net, String(net));
  check("부담률: 월 상환 % = 원리금균등 ÷ 실수령", Math.abs(b.paymentPercent - (f.repayment!.equalPIWon / net) * 100) < 0.06, `${b.paymentPercent}%`);
  check("부담률: 첫 달 이자 = 대출 × 연이율 ÷ 12", b.interestWon === Math.round((f.mortgageWon * MARKET_MORTGAGE_RATE.percent) / 100 / 12), `${b.interestWon}`);
  check("부담률: 소득 0이면 없음", monthlyBurden(f, 0) === null);
}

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
