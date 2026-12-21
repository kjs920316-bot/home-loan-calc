/**
 * 요청 시점 파이프라인(가안, 2026-12-20). 단지 색인(complexIndex) + 사용자 입력 → PremiumReport.
 *
 *  1. 희망 가격대 × 평형(전용면적 구간): 단지·면적 칸의 최근 3개월 가중평균가(0.4/0.3/0.3)가 가격대 안
 *  2. 500세대 이상(사용자 결정 2026-12-19)
 *  3. 점수: 학원 백분위 / 회전율(연 거래÷세대수) / 가격흐름 — 후보 안에서 백분위, 우선순위 태그로 가중
 *  4. 직장 입력 시: 직선거리 사전 컷 → 점수 높은 순으로 카카오 실시간 조회(호출 상한) → 통근 X분 이내
 *  5. 상위 그룹(순위 없이 가격순 표시) + 단지별 자금 계산표
 *
 * 카카오 통근시간은 화면 숫자로만 쓰고 저장·AI 입력 금지(데브톡 FAQ 2026-12-16).
 * 그래서 이 결과(PremiumReport)를 Gemini 프롬프트에 통째로 넘기면 안 된다.
 */

import { formatEokwon, formatKoreanWon } from "../money";
import { haversineDistanceMeters } from "../geo/haversine";
import { getRegion } from "../regulations";
import { computeFundingAtPrice, explainMortgageLimit } from "./funding";
import type { ComplexIndexEntry } from "./complexIndex";
import { areaPrice, type AreaPrice } from "../rtms/batch";
import type { FundingOverview, PremiumReport, ReportComplex } from "./reportTypes";
import { AREA_BAND_LABEL, AREA_BAND_RANGE, PRIORITY_TAGS, type PremiumAnswers, type PriorityTag } from "./types";

export const MIN_HOUSEHOLDS = 500;
export const TOP_GROUP_SIZE = 6;
/** 리포트 1건당 카카오 호출 상한 — 무료 일 1,000건 기준 하루 약 40~50건 리포트 */
export const MAX_COMMUTE_CALLS = 20;
/**
 * 직선거리 사전 컷: 통근 한도(분) × 0.6km. 대중교통 평균 속도가 직선 기준 시속 36km를 넘는 경우는
 * 드물다는 가정(추정 — 실측 8건에서 판교→강남 16분·약 17km가 최고 속도). 이보다 멀면 조회하지 않음.
 */
export const STRAIGHT_KM_PER_MINUTE = 0.6;


export const REPORT_CAVEATS = [
  "과거에 완료된 실거래 통계이며, 특정 매물을 소개하거나 앞으로의 가격을 예측하지 않습니다.",
  "대출 한도는 실거래가로 계산했습니다. 은행은 KB시세로 판단하므로, 특히 15억·25억 경계 근처 단지는 실제 한도가 다를 수 있습니다.",
  "주담대는 1금융권 DSR 40%, 금리 4.5%+스트레스 금리, 30년, 방공제 적용(모기지보험 미가입) 기준 추정치입니다. 실제 한도는 은행 심사로 정해집니다.",
  "부족분에는 신용대출이 아직 반영되지 않았습니다. 신용대출도 DSR에 포함되므로 주담대를 많이 받을수록 신용대출 여유는 줄어듭니다.",
  "표시 가격은 같은 단지·같은 평형의 최근 3개월 실거래를 박스플롯(사분위 범위 1.5배) 기준으로 극단값을 뺀 뒤, 최근 달 40%·나머지 두 달 30%씩 가중평균한 값입니다. 신고 지연 때문에 가장 최근 달은 약 두 달 전입니다.",
  "가격흐름은 같은 단지·같은 평형끼리 비교한 값이며, 표본이 적으면 시군구 값과 섞어 표시합니다.",
  "학원 수는 교육청에 등록된 '입시·검정 및 보습' 학원 기준이며 학교 정보는 포함하지 않습니다.",
  "통근시간은 조회 시점의 카카오 대중교통 경로 기준이며 출퇴근 혼잡은 반영되지 않습니다.",
  "평형은 전용면적 기준입니다. 방·화장실 구성은 같은 평형이라도 단지마다 다르니 단지 평면도에서 확인해 주세요.",
];

export const REPORT_SOURCES = [
  "국토교통부 실거래가 공개시스템 자료 활용",
  "국토교통부 공동주택관리정보시스템(K-apt) 세대수",
  "NEIS 학원교습소정보",
  "행정안전부 도로명주소(위치정보요약DB)",
  "카카오맵 대중교통 경로",
];

export interface Workplace {
  lat: number;
  lng: number;
  label: string;
}

export interface CommuteResult {
  minutes: number | null;
  transfers: number | null;
}

export interface PipelineInput {
  answers: PremiumAnswers;
  workplace: Workplace | null;
  commuteLimitMinutes: number | null;
  /** 실서비스는 카카오 호출, 테스트는 가짜 함수 */
  getCommute: (from: { lat: number; lng: number }, to: Workplace) => Promise<CommuteResult>;
  now?: Date;
}

interface Candidate {
  c: ComplexIndexEntry;
  areaM2: number;
  priceWon: number;
  /** 표시 가격 계산에 쓴 거래 건수 */
  recentCount: number;
  priceMethod: AreaPrice["method"];
  outlierCount: number;
  turnover: number;
  score: number;
  pct: { academy: number | null; turnover: number; trend: number | null };
  commute?: CommuteResult;
}

/**
 * 평형 범위 안에서 표시 가격(areaPrice)이 희망 가격대 안인 칸 중, 최근 6개월 거래가 가장 많은 칸(대표 평형).
 * 동률이면 넓은 평형. 없으면 null.
 */
export function pickAreaCell(c: ComplexIndexEntry, minWon: number, maxWon: number, range: [number, number]) {
  let best: { areaM2: number; recentCount: number; price: AreaPrice } | null = null;
  for (const a of c.areas) {
    if (a.areaM2 < range[0] || a.areaM2 > range[1]) continue;
    const price = areaPrice(a);
    if (!price || price.priceWon < minWon || price.priceWon > maxWon) continue;
    if (!best || a.recentCount > best.recentCount || (a.recentCount === best.recentCount && a.areaM2 > best.areaM2)) {
      best = { areaM2: a.areaM2, recentCount: a.recentCount, price };
    }
  }
  return best;
}

/** 값 배열 안에서 v의 백분위(0~100, 클수록 좋음). 동점은 중간 순위. */
export function percentileOf(sorted: number[], v: number): number {
  if (sorted.length <= 1) return 50;
  let below = 0;
  let ties = 0;
  for (const x of sorted) {
    if (x < v) below++;
    else if (x === v) ties++;
  }
  return Math.round(((below + 0.5 * ties) / sorted.length) * 100);
}

/** 우선순위 태그 → 지표 가중치. 기본 1, 1순위 +2, 2순위 +1. 직주근접은 필터라 가중치 없음. */
export function metricWeights(tags: PriorityTag[]): { academy: number; turnover: number; trend: number } {
  const w = { academy: 1, turnover: 1, trend: 1 };
  const map: Partial<Record<PriorityTag, keyof typeof w>> = { school: "academy", liquidity: "turnover", investment: "trend" };
  tags.forEach((t, i) => {
    const m = map[t];
    if (m) w[m] += i === 0 ? 2 : 1;
  });
  return w;
}

function topPercentLabel(pct: number) {
  return `상위 ${Math.max(1, 100 - pct)}%`;
}

export async function runPremiumPipeline(index: ComplexIndexEntry[], input: PipelineInput): Promise<PremiumReport> {
  const { answers, workplace, commuteLimitMinutes } = input;
  const now = input.now ?? new Date();
  const range = AREA_BAND_RANGE[answers.areaBand];
  const funnel: PremiumReport["funnel"] = [{ label: "서울·경기 단지(세대수 확인)", count: index.length }];

  // 1. 가격대 × 면적
  const priced: Candidate[] = [];
  for (const c of index) {
    const cell = pickAreaCell(c, answers.desiredPriceMinWon, answers.desiredPriceMaxWon, range);
    if (!cell) continue;
    priced.push({
      c,
      areaM2: cell.areaM2,
      priceWon: cell.price.priceWon,
      recentCount: cell.price.count,
      priceMethod: cell.price.method,
      outlierCount: cell.price.outlierCount,
      turnover: c.deals12m / c.households,
      score: 0,
      pct: { academy: null, turnover: 0, trend: null },
    });
  }
  funnel.push({ label: "희망 가격대·평형", count: priced.length });

  // 2. 500세대 이상
  const big = priced.filter((p) => p.c.households >= MIN_HOUSEHOLDS);
  funnel.push({ label: `${MIN_HOUSEHOLDS}세대 이상`, count: big.length });

  // 3. 점수(후보 안 백분위)
  const turnovers = big.map((p) => p.turnover).sort((a, b) => a - b);
  const trends = big.map((p) => p.c.trend.changePercent).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const w = metricWeights(answers.priorityTags);
  for (const p of big) {
    p.pct.turnover = percentileOf(turnovers, p.turnover);
    p.pct.trend = p.c.trend.changePercent === null ? null : percentileOf(trends, p.c.trend.changePercent);
    p.pct.academy = p.c.academy ? Math.round(100 - p.c.academy.topPercent) : null;
    // 값이 없는 지표는 중간값(50)으로 — 없다고 0점 주면 데이터 누락이 감점이 됨
    p.score =
      (w.academy * (p.pct.academy ?? 50) + w.turnover * p.pct.turnover + w.trend * (p.pct.trend ?? 50)) /
      (w.academy + w.turnover + w.trend);
  }
  big.sort((a, b) => b.score - a.score);

  // 4. 통근
  let group: Candidate[];
  if (workplace && commuteLimitMinutes) {
    const maxKm = commuteLimitMinutes * STRAIGHT_KM_PER_MINUTE;
    const near = big.filter(
      (p) => p.c.lat !== null && p.c.lng !== null && haversineDistanceMeters({ lat: p.c.lat, lng: p.c.lng! }, workplace) / 1000 <= maxKm
    );
    funnel.push({ label: `직선 ${Math.round(maxKm)}km 이내`, count: near.length });
    group = [];
    let calls = 0;
    for (const p of near) {
      if (group.length >= TOP_GROUP_SIZE || calls >= MAX_COMMUTE_CALLS) break;
      calls++;
      p.commute = await input.getCommute({ lat: p.c.lat!, lng: p.c.lng! }, workplace);
      if (p.commute.minutes !== null && p.commute.minutes <= commuteLimitMinutes) group.push(p);
    }
    funnel.push({ label: `통근 ${commuteLimitMinutes}분 이내(점수 높은 순 ${calls}곳 조회)`, count: group.length });
  } else {
    group = big.slice(0, TOP_GROUP_SIZE);
  }
  funnel.push({ label: "상위 그룹", count: group.length });

  // 5. 리포트 단지 카드(순위 대신 가격순)
  group.sort((a, b) => a.priceWon - b.priceWon);
  const complexes = group.map((p) => toReportComplex(p, answers, workplace, now));

  return {
    generatedAt: now.toISOString(),
    inputSummary: inputSummary(answers, workplace),
    priorityLabels: answers.priorityTags.map((t) => PRIORITY_TAGS.find((x) => x.id === t)?.label ?? t),
    desiredPriceMinWon: answers.desiredPriceMinWon,
    desiredPriceMaxWon: answers.desiredPriceMaxWon,
    fundingOverviews: fundingOverviews(answers, group),
    commuteLimitMinutes: workplace ? commuteLimitMinutes : null,
    complexes,
    funnel,
    caveats: REPORT_CAVEATS,
    sources: REPORT_SOURCES,
  };
}

function toReportComplex(p: Candidate, answers: PremiumAnswers, workplace: Workplace | null, now: Date): ReportComplex {
  const c = p.c;
  const funding = computeFundingAtPrice(p.priceWon, answers, c.regionCode);
  const turnoverPct = Math.round(p.turnover * 1000) / 10;

  const strengths: { label: string; weak: string; pct: number }[] = [];
  if (p.pct.academy !== null)
    strengths.push({
      label: `학원 수 서울·경기 동 중 상위 ${c.academy!.topPercent}%`,
      weak: `학원 수 서울·경기 동 중 상위 ${c.academy!.topPercent}%(적은 편)`,
      pct: p.pct.academy,
    });
  strengths.push({ label: `손바뀜 후보 중 ${topPercentLabel(p.pct.turnover)}`, weak: `손바뀜 후보 중 하위 ${Math.max(1, p.pct.turnover)}%`, pct: p.pct.turnover });
  if (p.pct.trend !== null)
    strengths.push({ label: `가격흐름 후보 중 ${topPercentLabel(p.pct.trend)}`, weak: `가격흐름 후보 중 하위 ${Math.max(1, p.pct.trend)}%`, pct: p.pct.trend });
  strengths.sort((a, b) => b.pct - a.pct);

  const weaknesses: string[] = [];
  for (const s of strengths) if (s.pct < 30) weaknesses.push(s.weak);
  if (c.academy === null) weaknesses.push("학원 수 동 매칭 실패(비교 불가)");
  const age = c.buildYear ? now.getFullYear() - c.buildYear : null;
  if (age !== null && age >= 30) weaknesses.push(`준공 ${age}년차`);
  if (funding.shortfallWon > 0) weaknesses.push(`현금+주담대 외 부족분 약 ${formatEokwon(funding.shortfallWon, 1)}`);
  if (p.priceMethod === "median6m") weaknesses.push(`이 평형 최근 3개월 거래 없음(6개월 중앙값으로 표시)`);
  else if (p.recentCount < 2) weaknesses.push(`이 평형 최근 3개월 거래 ${p.recentCount}건(가격 표본 적음)`);

  return {
    name: c.name,
    dongLabel: `${c.sggNm} ${c.umdNm} (${c.regulated ? "규제" : "비규제"})`,
    households: c.households,
    buildYear: c.buildYear ?? 0,
    exclusiveAreaM2: p.areaM2,
    summary:
      strengths
        .filter((s) => s.pct >= 50)
        .slice(0, 2)
        .map((s) => s.label)
        .join(", ") || "지표가 후보 중 모두 중간 이하(가격·통근 조건으로 포함)",
    price: { priceWon: p.priceWon, dealCount: p.recentCount, outlierCount: p.outlierCount, method: p.priceMethod },
    funding,
    commute:
      workplace && p.commute && p.commute.minutes !== null
        ? { destinationLabel: workplace.label, minutes: p.commute.minutes, transfers: p.commute.transfers ?? 0 }
        : null,
    academy: c.academy ?? { count: 0, topPercent: 100 },
    turnover: { annualRatePercent: turnoverPct, topPercentAmongCandidates: Math.max(1, 100 - p.pct.turnover) },
    priceTrend: { changePercent: c.trend.changePercent ?? 0, validCells: c.trend.validCells, sampleNote: c.trend.sampleNote },
    weaknesses,
  };
}

function fundingOverviews(answers: PremiumAnswers, group: Candidate[]): FundingOverview[] {
  // 결과 단지에 실제로 있는 규제/비규제 구분별로, 해당 단지의 지역 코드로 계산(없으면 대표 지역)
  const out: FundingOverview[] = [];
  for (const regulated of [true, false]) {
    const sample = group.find((p) => p.c.regulated === regulated);
    const code = sample?.c.regionCode ?? (regulated ? "seoul-nowon" : "gyeonggi-other");
    const atMax = computeFundingAtPrice(answers.desiredPriceMaxWon, answers, code);
    out.push({
      regionLabel: regulated ? `규제지역 (예: ${getRegion(code).name})` : "비규제 경기",
      regulated,
      atMaxPrice: atMax,
      explanation: explainMortgageLimit(atMax, answers, code),
    });
  }
  return out;
}

function inputSummary(a: PremiumAnswers, workplace: Workplace | null): string {
  const housing =
    a.housingStatus === "none" ? (a.firstTimeBuyer ? "무주택 생애최초" : "무주택(생애최초 아님)") : a.housingStatus === "one" ? "1주택" : "다주택";
  return [
    `보유현금 ${formatEokwon(a.cashWon, 1)}`,
    `세전 연소득 ${formatKoreanWon(a.annualGrossIncomeWon)}`,
    housing,
    workplace ? `직장 ${workplace.label}` : "출퇴근 조건 없음",
    a.areaBand === "any" ? "평형 상관없음" : AREA_BAND_LABEL[a.areaBand],
  ]
    .filter(Boolean)
    .join(" · ");
}
