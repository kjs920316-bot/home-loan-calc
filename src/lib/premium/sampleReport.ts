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
const DESIRED_MIN = 600_000_000;
const DESIRED_MAX = 800_000_000;

const seoulAtMax = computeFundingAtPrice(DESIRED_MAX, SAMPLE_ANSWERS, "seoul-nowon");
const ggOtherAtMax = computeFundingAtPrice(DESIRED_MAX, SAMPLE_ANSWERS, "gyeonggi-other");

export const SAMPLE_REPORT: PremiumReport = {
  generatedAt: "2026-12-20",
  inputSummary: "보유현금 3억 · 세전 연소득 7,000만 · 무주택(생애최초 아님) · 직장 강남역 · 방3 이상",
  priorityLabels: ["직주근접", "학원가"],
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
  areaNotice: "희망 동네(서울 노원구)에서 1곳을 찾았어요. 나머지 2곳은 조건이 맞는 다른 동네예요.",
  funnel: [
    { label: "서울·경기·인천 단지", count: 9_800 },
    { label: "희망 가격대", count: 1_240 },
    { label: "500세대↑", count: 410 },
    { label: "통근 60분↓", count: 37 },
    { label: "상위 그룹", count: 3 },
  ],
  complexes: [
    {
      name: "예시단지 A",
      inPreferredArea: false,
      dongLabel: "남양주시 다산동 (비규제)",
      households: 1_394,
      buildYear: 2019,
      exclusiveAreaM2: 59,
      summary: "후보 중 학원 수 최상위, 현금+주담대로 부족분 없음",
      price: { priceWon: 655_000_000, dealCount: 7, outlierCount: 0, method: "weighted3m" },
      funding: computeFundingAtPrice(655_000_000, SAMPLE_ANSWERS, "gyeonggi-other"),
      commute: { destinationLabel: "강남역", minutes: 58, transfers: 1 },
      academy: { count: 457, topPercent: 0.3 },
      turnover: { annualRatePercent: 4.1, topPercentAmongCandidates: 30 },
      priceTrend: { changePercent: 3.2, validCells: 9, sampleNote: "own" },
      weaknesses: ["통근 58분으로 기준(60분)에 근접"],
    },
    {
      name: "예시단지 B",
      inPreferredArea: true,
      dongLabel: "서울 노원구 상계동 (규제)",
      households: 2_634,
      buildYear: 1988,
      exclusiveAreaM2: 58,
      summary: "거래 가장 활발, 규제지역이라 부족분 큼",
      price: { priceWon: 690_000_000, dealCount: 18, outlierCount: 1, method: "weighted3m" },
      funding: computeFundingAtPrice(690_000_000, SAMPLE_ANSWERS, "seoul-nowon"),
      commute: { destinationLabel: "강남역", minutes: 55, transfers: 1 },
      academy: { count: 232, topPercent: 1.8 },
      turnover: { annualRatePercent: 7.9, topPercentAmongCandidates: 5 },
      priceTrend: { changePercent: 4.4, validCells: 15, sampleNote: "own" },
      weaknesses: ["준공 38년차", "규제지역 LTV 40%라 부족분 약 1.9억"],
    },
    {
      name: "예시단지 C",
      inPreferredArea: false,
      dongLabel: "성남시 중원구 여수동 (규제)",
      households: 2_411,
      buildYear: 2013,
      exclusiveAreaM2: 84,
      summary: "통근 최단, 학원 수는 중간",
      price: { priceWon: 780_000_000, dealCount: 12, outlierCount: 0, method: "weighted3m" },
      funding: computeFundingAtPrice(780_000_000, SAMPLE_ANSWERS, "gyeonggi-seongnam-jungwon"),
      commute: { destinationLabel: "강남역", minutes: 41, transfers: 0 },
      academy: { count: 18, topPercent: 52 },
      turnover: { annualRatePercent: 6.8, topPercentAmongCandidates: 10 },
      priceTrend: { changePercent: 1.1, validCells: 4, sampleNote: "blendedWithSigungu" },
      weaknesses: ["학원 수 수도권 중간(상위 52%)", "부족분 2억 이상"],
    },
  ],
  candidateCounts: { affordable: 120, needsExtra: 290 },
  scoreShares: [
    { label: "학원", percent: 36 },
    { label: "통근", percent: 54 },
    { label: "손바뀜", percent: 10 },
  ],
  caveats: [
    "과거에 완료된 실거래 통계이며, 특정 매물을 소개하거나 앞으로의 가격을 예측하지 않습니다.",
    "대출 한도는 실거래가로 계산했습니다. 은행은 KB시세로 판단하므로, 특히 15억·25억 경계 근처 단지는 실제 한도가 다를 수 있습니다.",
    "주담대는 1금융권 DSR 40%, 시중 평균금리 4.98%+스트레스 금리, 30년, 방공제 적용(모기지보험 미가입) 기준 추정치입니다. 실제 한도는 은행 심사로 정해집니다.",
    "부족분에는 신용대출이 아직 반영되지 않았습니다. 신용대출도 DSR에 포함되므로 주담대를 많이 받을수록 신용대출 여유는 줄어듭니다.",
    "집값 변화는 같은 단지·같은 평형끼리 비교한 값이며, 표본이 적으면 시군구 값과 섞어 표시합니다.",
    "학원 수는 교육청에 등록된 '입시·검정 및 보습' 학원 기준이며 학교 정보는 포함하지 않습니다.",
    "통근시간은 조회 시점의 카카오 대중교통 경로 기준이며 출퇴근 혼잡은 반영되지 않습니다.",
  ],
  sources: [
    "국토교통부 실거래가 공개시스템 자료 활용",
    "NEIS 학원교습소정보",
    "행정안전부 도로명주소(위치정보요약DB)",
    "카카오맵 대중교통 경로",
  ],
};
