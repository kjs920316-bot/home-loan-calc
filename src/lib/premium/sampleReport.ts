import { REPORT_CAVEATS, REPORT_SOURCES } from "./caveats";
import { computeFundingAtPrice, explainMortgageLimit, suggestPriceRange } from "./funding";
import type { PremiumReport } from "./reportTypes";

/**
 * 예시 리포트(앱 "예시 리포트 먼저 보기"·홍보 자료). 단지명·동네 이름은 가리고(○○), 가격·통근·학원·손바뀜 등
 * 단지 지표는 구성을 보여주는 가상 값이다. 실제 동네 이름 옆에 실제와 다른 가격이 붙지 않게 동네는 표시하지 않는다(2026-12-22).
 * 규제 여부와 자금 계산표만 computeFundingAtPrice(무료 계산기와 같은 로직)로 실제 계산한다. 실제 리포트에 쓰지 말 것.
 */
const SAMPLE_ANSWERS = {
  cashWon: 200_000_000,
  annualGrossIncomeWon: 70_000_000,
  housingStatus: "none" as const,
  firstTimeBuyer: false,
};
const DESIRED_MIN = 350_000_000;
const DESIRED_MAX = 600_000_000;
// 규제 여부만 맞추기 위한 대표 지역 코드(서울 규제 / 경기 규제 / 경기·인천 비규제)
const SEOUL = "seoul-nowon";
const GG_REGULATED = "gyeonggi-hwaseong-dongtan";
const NON_REGULATED = "gyeonggi-other";

const seoulAtMax = computeFundingAtPrice(DESIRED_MAX, SAMPLE_ANSWERS, SEOUL);
const otherAtMax = computeFundingAtPrice(DESIRED_MAX, SAMPLE_ANSWERS, NON_REGULATED);

export const SAMPLE_REPORT: PremiumReport = {
  generatedAt: "2026-12-22",
  inputSummary: "보유현금 2억 · 세전 연소득 7,000만 · 무주택(생애최초 아님) · 직장 강남역 · 전용 59㎡ 이상",
  priorityLabels: ["직주근접", "학군"],
  desiredPriceMinWon: DESIRED_MIN,
  desiredPriceMaxWon: DESIRED_MAX,
  buyingPower: suggestPriceRange(SAMPLE_ANSWERS),
  fundingOverviews: [
    {
      regionLabel: "서울 (규제지역)",
      regulated: true,
      atMaxPrice: seoulAtMax,
      explanation: explainMortgageLimit(seoulAtMax, SAMPLE_ANSWERS, SEOUL),
    },
    {
      regionLabel: "비규제지역 (경기 일부·인천)",
      regulated: false,
      atMaxPrice: otherAtMax,
      explanation: explainMortgageLimit(otherAtMax, SAMPLE_ANSWERS, NON_REGULATED),
    },
  ],
  commuteLimitMinutes: 60,
  ageNotice: null,
  householdNotice: null,
  areaNotice: "희망 동네(서울 ○○구)에서 1곳을 찾았어요. 나머지 4곳은 조건이 맞는 다른 동네예요.",
  priceNotice: null,
  complexes: [
    {
      name: "예시단지 A",
      inPreferredArea: false,
      dongLabel: "경기 ○○시 ○○동 (비규제)",
      households: 1_216,
      buildYear: 2012,
      exclusiveAreaM2: 59,
      price: { priceWon: 410_000_000, dealCount: 11, outlierCount: 0, method: "weighted3m" },
      funding: computeFundingAtPrice(410_000_000, SAMPLE_ANSWERS, NON_REGULATED),
      commute: { destinationLabel: "강남역", minutes: 54, transfers: 1 },
      academy: { count: 143, topPercent: 6.1 },
      turnover: { annualRatePercent: 5.8 },
      priceTrend: { changePercent: 1.2, areaLabel: "○○동" },
      weaknesses: ["직주근접: 통근 54분으로 고른 한도(60분)에 가까움"],
    },
    {
      name: "예시단지 B",
      inPreferredArea: false,
      dongLabel: "인천 ○○구 ○○동 (비규제)",
      households: 1_834,
      buildYear: 2016,
      exclusiveAreaM2: 74,
      price: { priceWon: 470_000_000, dealCount: 15, outlierCount: 1, method: "weighted3m" },
      funding: computeFundingAtPrice(470_000_000, SAMPLE_ANSWERS, NON_REGULATED),
      commute: { destinationLabel: "강남역", minutes: 58, transfers: 2 },
      academy: { count: 88, topPercent: 12 },
      turnover: { annualRatePercent: 6.6 },
      priceTrend: { changePercent: 0.6, areaLabel: "○○동" },
      weaknesses: ["직주근접: 환승 2회, 통근 58분"],
    },
    {
      name: "예시단지 C",
      inPreferredArea: false,
      dongLabel: "경기 ○○시 ○○동 (비규제)",
      households: 2_105,
      buildYear: 2008,
      exclusiveAreaM2: 84,
      price: { priceWon: 530_000_000, dealCount: 9, outlierCount: 0, method: "weighted3m" },
      funding: computeFundingAtPrice(530_000_000, SAMPLE_ANSWERS, NON_REGULATED),
      commute: { destinationLabel: "강남역", minutes: 49, transfers: 1 },
      academy: { count: 212, topPercent: 3.4 },
      turnover: { annualRatePercent: 4.9 },
      priceTrend: { changePercent: 2.3, areaLabel: "○○동" },
      weaknesses: ["준공 18년차"],
    },
    {
      name: "예시단지 D",
      inPreferredArea: true,
      dongLabel: "서울 ○○구 ○○동 (규제)",
      households: 2_634,
      buildYear: 1988,
      exclusiveAreaM2: 58,
      price: { priceWon: 540_000_000, dealCount: 18, outlierCount: 1, method: "weighted3m" },
      funding: computeFundingAtPrice(540_000_000, SAMPLE_ANSWERS, SEOUL),
      commute: { destinationLabel: "강남역", minutes: 55, transfers: 1 },
      academy: { count: 232, topPercent: 2 },
      turnover: { annualRatePercent: 7.9 },
      priceTrend: { changePercent: 4.4, areaLabel: "○○동" },
      weaknesses: ["준공 38년차"],
    },
    {
      name: "예시단지 E",
      inPreferredArea: false,
      dongLabel: "경기 ○○시 ○○동 (규제)",
      households: 1_520,
      buildYear: 2014,
      exclusiveAreaM2: 59,
      price: { priceWon: 590_000_000, dealCount: 12, outlierCount: 0, method: "weighted3m" },
      funding: computeFundingAtPrice(590_000_000, SAMPLE_ANSWERS, GG_REGULATED),
      commute: { destinationLabel: "강남역", minutes: 41, transfers: 0 },
      academy: { count: 61, topPercent: 21 },
      turnover: { annualRatePercent: 6.8 },
      priceTrend: { changePercent: 1.1, areaLabel: "○○동" },
      weaknesses: ["학군: 반경 3km 학원 61개로 후보 중 적은 편"],
    },
  ],
  candidateCounts: { affordable: 120, needsExtra: 290 },
  caveats: REPORT_CAVEATS,
  sources: REPORT_SOURCES,
};
