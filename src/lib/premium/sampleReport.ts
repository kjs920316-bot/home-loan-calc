import { REPORT_CAVEATS, REPORT_SOURCES } from "./caveats";
import { computeFundingAtPrice, explainMortgageLimit, suggestPriceRange } from "./funding";
import type { PremiumReport } from "./reportTypes";

/**
 * 리포트 화면 가안 확인용 예시 데이터. 단지명은 가상이고 단지 지표(통근·손바뀜·가격흐름 등)도
 * 레이아웃 확인용이다. 자금 계산표만 computeFundingAtPrice(무료 계산기와 같은 로직)로 실제 계산하고,
 * 학원 수는 2026-12-19 NEIS 실집계 값이다. 실제 리포트에 쓰지 말 것.
 */
const SAMPLE_ANSWERS = {
  cashWon: 300_000_000,
  annualGrossIncomeWon: 70_000_000,
  housingStatus: "none" as const,
  firstTimeBuyer: false,
};
const DESIRED_MIN = 500_000_000;
const DESIRED_MAX = 800_000_000;

const seoulAtMax = computeFundingAtPrice(DESIRED_MAX, SAMPLE_ANSWERS, "seoul-nowon");
const ggOtherAtMax = computeFundingAtPrice(DESIRED_MAX, SAMPLE_ANSWERS, "gyeonggi-other");

export const SAMPLE_REPORT: PremiumReport = {
  generatedAt: "2026-12-20",
  inputSummary: "보유현금 3억 · 세전 연소득 7,000만 · 무주택(생애최초 아님) · 직장 강남역 · 전용 59㎡ 이상",
  priorityLabels: ["직주근접", "학군"],
  desiredPriceMinWon: DESIRED_MIN,
  desiredPriceMaxWon: DESIRED_MAX,
  buyingPower: suggestPriceRange(SAMPLE_ANSWERS),
  fundingOverviews: [
    {
      regionLabel: "서울 (규제지역)",
      regulated: true,
      atMaxPrice: seoulAtMax,
      explanation: explainMortgageLimit(seoulAtMax, SAMPLE_ANSWERS, "seoul-nowon"),
    },
    {
      regionLabel: "비규제지역 (경기 일부·인천)",
      regulated: false,
      atMaxPrice: ggOtherAtMax,
      explanation: explainMortgageLimit(ggOtherAtMax, SAMPLE_ANSWERS, "gyeonggi-other"),
    },
  ],
  commuteLimitMinutes: 60,
  ageNotice: null,
  householdNotice: null,
  areaNotice: "희망 동네(서울 노원구)에서 1곳을 찾았어요. 나머지 4곳은 조건이 맞는 다른 동네예요.",
  priceNotice: null,
  complexes: [
    {
      name: "예시단지 D",
      inPreferredArea: false,
      dongLabel: "화성시 동탄구 청계동 (비규제)",
      households: 1_816,
      buildYear: 2015,
      exclusiveAreaM2: 74,
      price: { priceWon: 540_000_000, dealCount: 14, outlierCount: 1, method: "weighted3m" },
      funding: computeFundingAtPrice(540_000_000, SAMPLE_ANSWERS, "gyeonggi-other"),
      commute: { destinationLabel: "강남역", minutes: 49, transfers: 1 },
      academy: { count: 214, topPercent: 2.4 },
      turnover: { annualRatePercent: 6.2 },
      priceTrend: { changePercent: 2.1, areaLabel: "청계동" },
      weaknesses: ["가격흐름: 동탄구 일부 달은 거래가 적어 표본이 작음"],
    },
    {
      name: "예시단지 E",
      inPreferredArea: false,
      dongLabel: "남양주시 별내동 (비규제)",
      households: 1_102,
      buildYear: 2013,
      exclusiveAreaM2: 84,
      price: { priceWon: 585_000_000, dealCount: 9, outlierCount: 0, method: "weighted3m" },
      funding: computeFundingAtPrice(585_000_000, SAMPLE_ANSWERS, "gyeonggi-other"),
      commute: { destinationLabel: "강남역", minutes: 57, transfers: 1 },
      academy: { count: 96, topPercent: 9.5 },
      turnover: { annualRatePercent: 5.4 },
      priceTrend: { changePercent: 0.8, areaLabel: "별내동" },
      weaknesses: ["직주근접: 통근 57분으로 고른 한도(60분)에 가까움"],
    },
    {
      name: "예시단지 A",
      inPreferredArea: false,
      dongLabel: "남양주시 다산동 (비규제)",
      households: 1_394,
      buildYear: 2019,
      exclusiveAreaM2: 59,
      price: { priceWon: 655_000_000, dealCount: 7, outlierCount: 0, method: "weighted3m" },
      funding: computeFundingAtPrice(655_000_000, SAMPLE_ANSWERS, "gyeonggi-other"),
      commute: { destinationLabel: "강남역", minutes: 58, transfers: 1 },
      academy: { count: 457, topPercent: 0.3 },
      turnover: { annualRatePercent: 4.1 },
      priceTrend: { changePercent: 3.2, areaLabel: "다산동" },
      weaknesses: ["직주근접: 통근 58분으로 고른 한도(60분)에 가까움"],
    },
    {
      name: "예시단지 B",
      inPreferredArea: true,
      dongLabel: "서울 노원구 상계동 (규제)",
      households: 2_634,
      buildYear: 1988,
      exclusiveAreaM2: 58,
      price: { priceWon: 690_000_000, dealCount: 18, outlierCount: 1, method: "weighted3m" },
      funding: computeFundingAtPrice(690_000_000, SAMPLE_ANSWERS, "seoul-nowon"),
      commute: { destinationLabel: "강남역", minutes: 55, transfers: 1 },
      academy: { count: 232, topPercent: 1.8 },
      turnover: { annualRatePercent: 7.9 },
      priceTrend: { changePercent: 4.4, areaLabel: "상계동" },
      weaknesses: ["준공 38년차"],
    },
    {
      name: "예시단지 C",
      inPreferredArea: false,
      dongLabel: "성남시 중원구 여수동 (규제)",
      households: 2_411,
      buildYear: 2013,
      exclusiveAreaM2: 84,
      price: { priceWon: 780_000_000, dealCount: 12, outlierCount: 0, method: "weighted3m" },
      funding: computeFundingAtPrice(780_000_000, SAMPLE_ANSWERS, "gyeonggi-seongnam-jungwon"),
      commute: { destinationLabel: "강남역", minutes: 41, transfers: 0 },
      academy: { count: 18, topPercent: 52 },
      turnover: { annualRatePercent: 6.8 },
      priceTrend: { changePercent: 1.1, areaLabel: "여수동·성남시 중원구" },
      weaknesses: ["학군: 반경 3km 학원 18개로 후보 중 적은 편"],
    },
  ],
  candidateCounts: { affordable: 120, needsExtra: 290 },
  caveats: REPORT_CAVEATS,
  sources: REPORT_SOURCES,
};
