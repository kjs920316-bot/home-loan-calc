/**
 * 요청 시점 파이프라인(가안, 2026-12-20). 단지 색인(complexIndex) + 사용자 입력 → PremiumReport.
 *
 *  1. 희망 가격대 × 평형(전용면적 구간): 단지·면적 칸의 최근 3개월 가중평균가(0.4/0.3/0.3)가 가격대 안
 *  2. 500세대 이상(사용자 결정 2026-12-19). 후보가 적으면 300세대까지 넓히고 알려준다
 *  3. 점수(2026-12-21 개편): 학원(반경 3km)·가격흐름은 후보 안 백분위, 통근은 15분 구간·손바뀜은 회전율 2%p 구간 점수. 비중은 metricShares
 *  4. "지금 자금으로 가능"/"추가 자금 필요" 두 묶음으로 나누고, 직장 입력 시 묶음마다 예상 점수 높은 순으로
 *     카카오 실시간 조회(합쳐서 호출 상한) → 통근 한도 초과 제외 → 실제 통근시간으로 다시 점수
 *     희망 동네가 있으면 그 동네 단지를 먼저 조회·표시하고, 남는 자리를 다른 동네로 채운다(거르는 조건 아님)
 *  5. 묶음마다 상위 GROUP_SIZE곳(순위 없이 가격순 표시) + 단지별 자금 계산표
 *
 * 카카오 통근시간은 화면 숫자로만 쓰고 저장·AI 입력 금지(데브톡 FAQ 2026-12-16).
 * 그래서 이 결과(PremiumReport)를 Gemini 프롬프트에 통째로 넘기면 안 된다.
 */

import { formatEokwon, formatKoreanWon } from "../money";
import { haversineDistanceMeters } from "../geo/haversine";
import { MARKET_MORTGAGE_RATE, getRegion } from "../regulations";
import { inArea } from "./area";
import { computeFundingAtPrice, explainMortgageLimit, suggestPriceRange, type FundingAtPrice } from "./funding";
import type { ComplexIndexEntry } from "./complexIndex";
import { areaPrice, type AreaPrice } from "../rtms/batch";
import type { FundingOverview, PremiumReport, ReportComplex } from "./reportTypes";
import { PRIORITY_TAGS, ageRangeLabel, areaRangeLabel, type PremiumAnswers, type PriorityTag } from "./types";

export const MIN_HOUSEHOLDS = 500;
/** 500세대 이상 후보가 RELAX_BELOW곳(두 자금 묶음을 채울 수) 미만이거나, 희망 동네에 하나도 없으면 여기까지 넓힌다 */
export const RELAXED_MIN_HOUSEHOLDS = 300;
export const RELAX_BELOW = 10;
/** 자금 묶음마다 보여줄 단지 수 */
export const GROUP_SIZE = 5;
/** 리포트 1건당 카카오 호출 상한 — 무료 일 1,000건 기준 하루 최소 50건 리포트 */
export const MAX_COMMUTE_CALLS = 20;
/**
 * 직선거리 사전 컷: 통근 한도(분) × 0.6km. 대중교통 평균 속도가 직선 기준 시속 36km를 넘는 경우는
 * 드물다는 가정(추정 — 실측 8건에서 판교→강남 16분·약 17km가 최고 속도). 이보다 멀면 조회하지 않음.
 */
export const STRAIGHT_KM_PER_MINUTE = 0.6;
/** 묶음별 카카오 조회 중 희망 동네가 먼저 쓰는 몫 — 전부 쓰면 희망 동네가 다 멀 때 보여줄 곳이 없어진다 */
export const PREFERRED_CALL_SHARE = 0.7;
/** 리포트 전체에서 한 법정동의 단지는 최대 3곳(사용자 결정 2026-12-21). 희망 동네로 그 동을 직접 고르면 제한하지 않는다 */
export const MAX_PER_DONG = 3;


export const REPORT_CAVEATS = [
  "과거에 완료된 실거래 통계이며, 특정 매물을 소개하거나 앞으로의 가격을 예측하지 않습니다.",
  "대출 한도는 실거래가로 계산했습니다. 은행은 KB시세로 판단하므로, 특히 15억·25억 경계 근처 단지는 실제 한도가 다를 수 있습니다.",
  `주담대는 1금융권 DSR 40%, 금리 ${MARKET_MORTGAGE_RATE.percent}%+스트레스 금리, 30년, 방공제 적용(모기지보험 미가입) 기준 추정치입니다. 실제 한도는 은행 심사로 정해집니다.`,
  `월 상환액은 ${MARKET_MORTGAGE_RATE.monthLabel} 은행 신규 주담대 평균금리 연 ${MARKET_MORTGAGE_RATE.percent}%(한국은행)가 30년 동안 그대로라고 보고 계산했습니다. 실제 금리는 개인·상품마다 다르고, 변동금리면 바뀝니다.`,
  "부족분에는 신용대출이 아직 반영되지 않았습니다. 신용대출도 DSR에 포함되므로 주담대를 많이 받을수록 신용대출 여유는 줄어듭니다.",
  "표시 가격은 같은 단지·같은 평형의 최근 3개월 실거래를 박스플롯(사분위 범위 1.5배) 기준으로 극단값을 뺀 뒤, 최근 달 40%·나머지 두 달 30%씩 가중평균한 값입니다. 신고 지연 때문에 가장 최근 달은 약 두 달 전입니다.",
  "집값 변화는 단지가 아니라 동네(법정동) 값입니다. 같은 단지·같은 평형끼리 비교한 변화율의 동네 중앙값이며, 표본이 적으면 시군구 값과 섞습니다.",
  "학원 수는 단지에서 직선 3km 안에 있는, 교육청 등록 '입시·검정 및 보습' 학원 수입니다. 학교 정보는 포함하지 않습니다.",
  "통근시간은 조회 시점의 카카오 대중교통 경로 기준이며 출퇴근 혼잡은 반영되지 않습니다.",
  "평형은 전용면적 기준입니다. 방·화장실 구성은 같은 평형이라도 단지마다 다르니 단지 평면도에서 확인해 주세요.",
];

export const REPORT_SOURCES = [
  "국토교통부 실거래가 공개시스템 자료 활용",
  "국토교통부 공동주택관리정보시스템(K-apt) 세대수",
  "한국부동산원 공동주택 단지 식별정보(인천 세대수)",
  "NEIS 학원교습소정보",
  "행정안전부 도로명주소(위치정보요약DB)",
  "카카오맵 대중교통 경로",
  "한국은행 예금은행 대출금리(신규취급액 기준)",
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
  /** 비중 실험용 — 없으면 SHARE_RULE */
  shareRule?: ShareRule;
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
  /** 후보 중 상위 몇 % — 화면 참고용, 점수엔 안 씀 */
  turnoverTop: number;
  score: number;
  /** 0~100. 학원·가격흐름은 후보 안 백분위, 통근(조회 전엔 직선거리 추정)·손바뀜은 구간 점수 */
  pct: { academy: number | null; turnover: number; trend: number | null; commute: number | null };
  funding: FundingAtPrice;
  /** 희망 동네 안인지 */
  preferred: boolean;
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

/** 통근 15분 구간 점수(사용자 결정 2026-12-21): 15분 이내 100, 이후 15분마다 −20, 75분 초과 0 */
export function commuteScore(minutes: number): number {
  return Math.max(0, 100 - 20 * Math.max(0, Math.ceil(minutes / 15) - 1));
}

/** 준공 min년 이상 max년 이내인지(연 단위). 준공연도를 모르면 false */
export function withinAge(buildYear: number | null, minAgeYears: number, maxAgeYears: number | null, now: Date): boolean {
  if (buildYear === null || buildYear <= 0) return false;
  const age = now.getFullYear() - buildYear;
  return age >= minAgeYears && (maxAgeYears === null || age <= maxAgeYears);
}

/** 손바뀜률(%) = 최근 12개월 거래건수 ÷ 세대수. 화면 표시와 점수가 어긋나지 않게 둘 다 소수 첫째 자리로 반올림한 값을 쓴다. */
export function turnoverPercent(deals12m: number, households: number): number {
  return Math.round((deals12m / households) * 1000) / 10;
}

/**
 * 손바뀜 구간 점수(사용자 결정 2026-12-21): 10% 이상 100, 8~10% 80, 6~8% 60, 4~6% 40, 2~4% 20, 2% 미만 0.
 * 경계는 공식 기준이 아니라 실제 후보 분포를 보고 정한 값. 비율이라 세대수가 달라도 그대로 비교된다.
 */
export function turnoverScore(percent: number): number {
  return Math.min(100, Math.floor(percent / 2) * 20);
}

/** 조회 순서를 정할 때만 쓰는 통근 추정(분). 직선거리 기반 어림값(가정) — 화면·최종 점수에는 쓰지 않는다. */
export function estimateCommuteMinutes(straightKm: number): number {
  return 15 + 1.5 * straightKm;
}

export type MetricKey = "academy" | "commute" | "turnover" | "trend";

/** 우선순위 → 비중 규칙. 비교 실험에서 바꿔 끼울 수 있게 값만 모아 둔다. */
export interface ShareRule {
  /** 1순위·2순위·안 고른 지표(학원·통근)의 배수 */
  first: number;
  second: number;
  base: number;
  /** 손바뀜 비중(고정): 환금성을 2순위로 골랐을 때 / 안 골랐을 때. 1순위면 고정하지 않고 first 배수를 씀 */
  turnoverSecond: number;
  turnoverBase: number;
}

/**
 * 손바뀜 10~15%는 사용자 결정(2026-12-21). 환금성이 1순위일 때도 15%면 고른 의미가 없어서(이용자 조건 16개 실험:
 * 만족도 평균 74, 최저 51 → 같은 배수를 쓰면 평균 약 97) 1순위만 다른 지표와 같은 배수를 쓴다.
 */
export const SHARE_RULE: ShareRule = { first: 3, second: 2, base: 1, turnoverSecond: 0.15, turnoverBase: 0.1 };

/**
 * 우선순위 태그 → 지표 비중(합 1). 환금성이 1순위면 손바뀜도 같은 배수로 나누고, 아니면 손바뀜 고정 비중을 뺀 나머지를 학원·통근·가격흐름이 나눠 갖는다:
 * 1순위 3, 2순위 2, 안 고르면 학원·통근 1, 가격흐름 0. available에 없는 지표(자료 없음, 재택)는 빼고 다시 나눈다.
 */
export function metricShares(tags: PriorityTag[], available: Iterable<MetricKey>, rule: ShareRule = SHARE_RULE): Record<MetricKey, number> {
  const has = new Set(available);
  const tagOf: Record<Exclude<MetricKey, "turnover">, PriorityTag> = { academy: "school", commute: "commute", trend: "investment" };
  const base = { academy: rule.base, commute: rule.base, trend: 0 };
  const raw = { academy: 0, commute: 0, trend: 0 };
  let sum = 0;
  for (const k of ["academy", "commute", "trend"] as const) {
    if (!has.has(k)) continue;
    const rank = tags.indexOf(tagOf[k]);
    raw[k] = rank === 0 ? rule.first : rank === 1 ? rule.second : base[k];
    sum += raw[k];
  }
  if (sum === 0) return { academy: 0, commute: 0, trend: 0, turnover: 1 };
  const liq = tags.indexOf("liquidity");
  const turnover = liq === 0 ? rule.first / (rule.first + sum) : liq === 1 ? rule.turnoverSecond : rule.turnoverBase;
  const rest = 1 - turnover;
  return { academy: (raw.academy / sum) * rest, commute: (raw.commute / sum) * rest, trend: (raw.trend / sum) * rest, turnover };
}

function scoreOf(tags: PriorityTag[], pct: Candidate["pct"], rule?: ShareRule): number {
  const keys = (Object.keys(pct) as MetricKey[]).filter((k) => pct[k] !== null);
  const share = metricShares(tags, keys, rule);
  return keys.reduce((sum, k) => sum + share[k] * pct[k]!, 0);
}

function topPercentLabel(pct: number) {
  return `상위 ${Math.max(1, 100 - pct)}%`;
}

/** 통근시간을 조회하기 전 후보 수(결제 전 무료 안내용) */
export async function countCandidates(index: ComplexIndexEntry[], input: Omit<PipelineInput, "getCommute">) {
  const r = await runPremiumPipeline(index, { ...input, getCommute: async () => ({ minutes: null, transfers: null }) });
  return r.candidateCounts;
}

export async function runPremiumPipeline(index: ComplexIndexEntry[], input: PipelineInput): Promise<PremiumReport> {
  const { answers, workplace, commuteLimitMinutes } = input;
  const now = input.now ?? new Date();
  const range: [number, number] = [answers.areaMinM2, answers.areaMaxM2];
  const areas = answers.preferredAreas ?? [];
  // 희망 동네 단지가 단계마다 몇 곳 남았는지 — 결과가 없을 때 이유를 알려주려고 센다
  const prefLeft: { count: number; lost: string }[] = [];
  const countPref = (list: Candidate[], lost: string) => prefLeft.push({ count: list.filter((p) => p.preferred).length, lost });
  const funnel: PremiumReport["funnel"] = [{ label: "서울·경기·인천 단지(세대수 확인)", count: index.length }];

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
      turnoverTop: 50,
      score: 0,
      pct: { academy: null, turnover: 0, trend: null, commute: null },
      funding: computeFundingAtPrice(cell.price.priceWon, answers, c.regionCode),
      preferred: areas.some((a) => inArea(c, a)),
    });
  }
  funnel.push({ label: "희망 가격대·평형", count: priced.length });
  countPref(priced, "이 가격대·평형으로 최근 거래된 단지가 없어요");

  const ageLabel = ageRangeLabel(answers.minAgeYears, answers.maxAgeYears);
  const okAge = (p: Candidate) => ageLabel === null || withinAge(p.c.buildYear, answers.minAgeYears, answers.maxAgeYears, now);
  const maxKm = workplace && commuteLimitMinutes ? commuteLimitMinutes * STRAIGHT_KM_PER_MINUTE : null;
  const kmOf = (p: Candidate) =>
    workplace && p.c.lat !== null && p.c.lng !== null ? haversineDistanceMeters({ lat: p.c.lat, lng: p.c.lng }, workplace) / 1000 : Infinity;
  const reachable = (p: Candidate) => maxKm === null || kmOf(p) <= maxKm;

  // 2. 500세대 이상. 나머지 조건까지 맞는 곳이 적으면 300세대까지 넓힌다(통근 조회 전에 정하므로 조회 상한은 그대로)
  const strict = priced.filter((p) => p.c.households >= MIN_HOUSEHOLDS && okAge(p) && reachable(p));
  const relaxAll = strict.length < RELAX_BELOW;
  const relaxPreferred = !relaxAll && areas.length > 0 && !strict.some((p) => p.preferred);
  const bigAll = priced.filter((p) => p.c.households >= (relaxAll || (relaxPreferred && p.preferred) ? RELAXED_MIN_HOUSEHOLDS : MIN_HOUSEHOLDS));
  const hasSmall = bigAll.some((p) => p.c.households < MIN_HOUSEHOLDS);
  funnel.push({
    label: !hasSmall
      ? `${MIN_HOUSEHOLDS}세대 이상`
      : relaxAll
        ? `${RELAXED_MIN_HOUSEHOLDS}세대 이상(후보가 적어 넓힘)`
        : `${MIN_HOUSEHOLDS}세대 이상(희망 동네는 ${RELAXED_MIN_HOUSEHOLDS})`,
    count: bigAll.length,
  });
  countPref(bigAll, `가격은 맞지만 ${RELAXED_MIN_HOUSEHOLDS}세대 이상인 단지가 없어요`);

  // 2-1. 준공 연한(고른 경우만). 준공연도를 모르는 단지는 조건을 확인할 수 없어 뺀다
  const big = bigAll.filter(okAge);
  const olderReachable = bigAll.filter((p) => !okAge(p) && reachable(p)).length;
  if (ageLabel !== null) {
    funnel.push({ label: `준공 ${ageLabel}`, count: big.length });
    countPref(big, `준공 ${ageLabel}인 단지가 없어요`);
  }

  // 3. 점수(후보 안 백분위)
  const turnovers = big.map((p) => p.turnover).sort((a, b) => a - b);
  const trends = big.map((p) => p.c.trend.changePercent).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const academies = big.flatMap((p) => (p.c.academy ? [p.c.academy.count] : [])).sort((a, b) => a - b);
  const tags = answers.priorityTags;
  for (const p of big) {
    p.pct.turnover = turnoverScore(turnoverPercent(p.c.deals12m, p.c.households));
    p.turnoverTop = Math.max(1, 100 - percentileOf(turnovers, p.turnover));
    p.pct.trend = p.c.trend.changePercent === null ? null : percentileOf(trends, p.c.trend.changePercent);
    // 후보끼리 비교 — 수도권 전체 백분위를 쓰면 후보가 위쪽에 몰려 비중만큼 작동하지 않음(수치검증 2026-12-21)
    p.pct.academy = p.c.academy ? percentileOf(academies, p.c.academy.count) : null;
  }

  // 4. 자금 묶음 + 통근
  // 구간 점수라 동점이 생길 수 있음 → 손바뀜률이 높은 쪽 먼저
  const byScore = (a: Candidate, b: Candidate) => b.score - a.score || b.turnover - a.turnover;
  /** 희망 동네 먼저, 그 안에서는 점수순 */
  const byPreferred = (a: Candidate, b: Candidate) => Number(b.preferred) - Number(a.preferred) || byScore(a, b);
  const dongOf = (p: Candidate) => `${p.c.sggCd}|${p.c.umdNm}`;
  const dongFree = (p: Candidate) => areas.some((a) => a.umdNm !== null && inArea(p.c, a));
  /** 순서를 지키며 동별 cap까지만 통과. used를 넘기면 여러 묶음에 걸쳐 센다 */
  const capByDong = (list: Candidate[], cap: number, used = new Map<string, number>(), limit = Infinity) => {
    const out: Candidate[] = [];
    for (const p of list) {
      if (out.length >= limit) break;
      const n = used.get(dongOf(p)) ?? 0;
      if (!dongFree(p) && n >= cap) continue;
      used.set(dongOf(p), n + 1);
      out.push(p);
    }
    return out;
  };
  /** 한 동이 조회를 다 쓰지 않게 동별 표시 상한+1곳까지 먼저, 넘치는 곳은 뒤로 */
  const spread = (list: Candidate[]) => {
    const first = new Set(capByDong(list, MAX_PER_DONG + 1));
    return [...first, ...list.filter((p) => !first.has(p))];
  };
  /** 조회할 n곳: 희망 동네가 정해진 몫까지 먼저, 나머지는 다른 동네. 어느 쪽이든 모자라면 다른 쪽이 채운다 */
  const pickTargets = (pool: Candidate[], n: number) => {
    const pref = spread(pool.filter((p) => p.preferred).sort(byScore));
    const rest = spread(pool.filter((p) => !p.preferred).sort(byScore));
    const k = Math.min(pref.length, Math.max(Math.ceil(n * PREFERRED_CALL_SHARE), n - rest.length));
    return [...pref.slice(0, k), ...rest.slice(0, n - k)];
  };
  const split = (list: Candidate[]) => [list.filter((p) => p.funding.shortfallWon <= 0), list.filter((p) => p.funding.shortfallWon > 0)];
  let pools: Candidate[][];
  if (workplace && commuteLimitMinutes && maxKm !== null) {
    const near = big.filter(reachable);
    for (const p of near) {
      p.pct.commute = commuteScore(estimateCommuteMinutes(kmOf(p)));
      p.score = scoreOf(tags, p.pct, input.shareRule);
    }
    funnel.push({ label: `직선 ${Math.round(maxKm)}km 이내`, count: near.length });
    countPref(near, `직장에서 직선 ${Math.round(maxKm)}km 안에 있는 단지가 없어요`);
    pools = split(near);
    // 묶음마다 절반씩, 한쪽 후보가 모자라면 남는 만큼 다른 쪽에
    const half = MAX_COMMUTE_CALLS / 2;
    const n0 = Math.min(pools[0].length, Math.max(half, MAX_COMMUTE_CALLS - pools[1].length));
    const n1 = Math.min(pools[1].length, MAX_COMMUTE_CALLS - n0);
    const targets = [...pickTargets(pools[0], n0), ...pickTargets(pools[1], n1)];
    for (let i = 0; i < targets.length; i += 4) {
      await Promise.all(
        targets.slice(i, i + 4).map(async (p) => {
          p.commute = await input.getCommute({ lat: p.c.lat!, lng: p.c.lng! }, workplace);
        })
      );
    }
    const passed = targets.filter((p) => p.commute && p.commute.minutes !== null && p.commute.minutes <= commuteLimitMinutes);
    for (const p of passed) {
      p.pct.commute = commuteScore(p.commute!.minutes!);
      p.score = scoreOf(tags, p.pct, input.shareRule);
    }
    funnel.push({ label: `통근 ${commuteLimitMinutes}분 이내(예상 점수 높은 ${targets.length}곳 조회)`, count: passed.length });
    countPref(passed, `조회한 단지 중 통근 ${commuteLimitMinutes}분 안에 드는 곳이 없어요`);
    const candidateCounts = [pools[0].length, pools[1].length];
    pools = split(passed);
    return build(pools, candidateCounts);
  }
  for (const p of big) p.score = scoreOf(tags, p.pct, input.shareRule);
  pools = split(big);
  return build(pools, [pools[0].length, pools[1].length]);

  function build(groups: Candidate[][], candidateCounts: number[]): PremiumReport {
    // 5. 묶음마다 상위 GROUP_SIZE곳, 묶음 안에서는 순위 대신 가격순
    const usedDong = new Map<string, number>();
    const group = groups.flatMap((g) => capByDong([...g].sort(byPreferred), MAX_PER_DONG, usedDong, GROUP_SIZE).sort((a, b) => Number(b.preferred) - Number(a.preferred) || a.priceWon - b.priceWon));
    funnel.push({ label: "상위 그룹", count: group.length });
    const shares = metricShares(tags, workplace && commuteLimitMinutes ? ["academy", "commute", "turnover", "trend"] : ["academy", "turnover", "trend"], input.shareRule);
    return {
    generatedAt: now.toISOString(),
    inputSummary: inputSummary(answers, workplace),
    priorityLabels: answers.priorityTags.map((t) => PRIORITY_TAGS.find((x) => x.id === t)?.label ?? t),
    desiredPriceMinWon: answers.desiredPriceMinWon,
    desiredPriceMaxWon: answers.desiredPriceMaxWon,
    buyingPower: buyingPower(answers),
    fundingOverviews: fundingOverviews(answers, group),
    commuteLimitMinutes: workplace ? commuteLimitMinutes : null,
    complexes: group.map((p) => toReportComplex(p, workplace, now)),
    candidateCounts: { affordable: candidateCounts[0], needsExtra: candidateCounts[1] },
    scoreShares: displayShares(shares),
    funnel,
    ageNotice:
      ageLabel !== null && group.length < GROUP_SIZE && olderReachable > 0
        ? `준공 ${ageLabel} 조건 때문에 결과가 적어요. 조건을 넓히면 같은 가격대·평형의 후보가 ${olderReachable}곳 더 있어요${workplace ? "(통근시간 확인 전)" : ""}.`
        : null,
    areaNotice: areaNotice(group),
    householdNotice: householdNotice(group),
    caveats: REPORT_CAVEATS,
    sources: REPORT_SOURCES,
    };
  }

  function householdNotice(group: Candidate[]): string | null {
    const small = group.filter((p) => p.c.households < MIN_HOUSEHOLDS).length;
    if (small === 0) return null;
    const why = relaxAll
      ? `조건에 맞는 ${MIN_HOUSEHOLDS}세대 이상 단지가 ${strict.length}곳뿐이라`
      : `희망 동네에는 조건에 맞는 ${MIN_HOUSEHOLDS}세대 이상 단지가 없어서, 그 동네만`;
    return `${why} ${RELAXED_MIN_HOUSEHOLDS}세대 이상까지 넓혀 찾았어요. 아래 결과 중 ${small}곳이 ${MIN_HOUSEHOLDS}세대 미만이에요.`;
  }

  function areaNotice(group: Candidate[]): string | null {
    if (areas.length === 0) return null;
    const name = areas.map((a) => a.label).join(", ");
    const found = group.filter((p) => p.preferred).length;
    const others = group.length - found;
    const rest = others > 0 ? (found > 0 ? ` 나머지 ${others}곳은 조건이 맞는 다른 동네예요.` : ` 대신 조건이 맞는 다른 동네 ${others}곳을 보여드려요.`) : "";
    if (found > 0) return `희망 동네(${name})에서 ${found}곳을 찾았어요.${rest}`;
    return `희망 동네(${name})에는 ${prefLeft.find((x) => x.count === 0)?.lost ?? "조건에 맞는 단지가 없어요"}.${rest}`;
  }
}

const METRIC_LABELS: [MetricKey, string][] = [
  ["academy", "학원"],
  ["commute", "통근"],
  ["turnover", "손바뀜"],
  ["trend", "집값 변화"],
];

/** 화면용 정수 비중 — 반올림해도 합이 100이 되게 가장 큰 항목에서 맞춘다 */
function displayShares(shares: Record<MetricKey, number>): { label: string; percent: number }[] {
  const out = METRIC_LABELS.filter(([k]) => shares[k] > 0).map(([k, label]) => ({ label, percent: Math.round(shares[k] * 100) }));
  const top = out.reduce((a, b) => (b.percent > a.percent ? b : a));
  top.percent += 100 - out.reduce((sum, x) => sum + x.percent, 0);
  return out;
}

function toReportComplex(p: Candidate, workplace: Workplace | null, now: Date): ReportComplex {
  const c = p.c;
  const funding = p.funding;
  const turnoverPct = turnoverPercent(c.deals12m, c.households);

  const strengths: { label: string; weak: string; pct: number }[] = [];
  if (p.pct.academy !== null)
    strengths.push({
      label: `반경 3km 학원 수 후보 중 ${topPercentLabel(p.pct.academy)}`,
      weak: `반경 3km 학원 ${c.academy!.count}개(후보 중 적은 편)`,
      pct: p.pct.academy,
    });
  const per100 = `1년에 100세대 중 약 ${Math.round(turnoverPct)}집 거래`;
  strengths.push({ label: per100, weak: `거래가 적은 편(${per100})`, pct: p.pct.turnover });
  if (p.pct.trend !== null)
    strengths.push({ label: `동네 집값 상승률 후보 중 ${topPercentLabel(p.pct.trend)}`, weak: `동네 집값 상승률 후보 중 하위 ${Math.max(1, p.pct.trend)}%`, pct: p.pct.trend });
  if (p.commute && p.commute.minutes !== null)
    strengths.push({ label: `통근 ${p.commute.minutes}분`, weak: `통근 ${p.commute.minutes}분(먼 편)`, pct: commuteScore(p.commute.minutes) });
  strengths.sort((a, b) => b.pct - a.pct);

  const weaknesses: string[] = [];
  for (const s of strengths) if (s.pct < 30) weaknesses.push(s.weak);
  if (c.academy === null) weaknesses.push("학원 수 자료 없음");
  if (c.households < MIN_HOUSEHOLDS) weaknesses.push(`${MIN_HOUSEHOLDS}세대 미만 단지`);
  const age = c.buildYear ? now.getFullYear() - c.buildYear : null;
  if (age !== null && age >= 30) weaknesses.push(`준공 ${age}년차`);
  if (funding.shortfallWon > 0) weaknesses.push(`현금+주담대 외 부족분 약 ${formatEokwon(funding.shortfallWon, 1)}`);
  if (p.priceMethod === "median6m") weaknesses.push(`이 평형 최근 3개월 거래 없음(6개월 중앙값으로 표시)`);
  else if (p.recentCount < 2) weaknesses.push(`이 평형 최근 3개월 거래 ${p.recentCount}건(가격 표본 적음)`);

  return {
    name: c.name,
    dongLabel: `${c.sggNm} ${c.umdNm} (${c.regulated ? "규제" : "비규제"})`,
    inPreferredArea: p.preferred,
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
    academy: c.academy,
    turnover: { annualRatePercent: turnoverPct, topPercentAmongCandidates: p.turnoverTop },
    priceTrend: { changePercent: c.trend.changePercent, validCells: c.trend.validCells, sampleNote: c.trend.sampleNote },
    weaknesses,
  };
}

function buyingPower(answers: PremiumAnswers): PremiumReport["buyingPower"] {
  const r = suggestPriceRange(answers);
  return r && { regulatedMaxWon: r.regulatedMaxWon, otherMaxWon: r.otherMaxWon };
}

function fundingOverviews(answers: PremiumAnswers, group: Candidate[]): FundingOverview[] {
  // 결과 단지에 실제로 있는 규제/비규제 구분별로, 해당 단지의 지역 코드로 계산(없으면 대표 지역)
  const out: FundingOverview[] = [];
  for (const regulated of [true, false]) {
    const sample = group.find((p) => p.c.regulated === regulated);
    const code = sample?.c.regionCode ?? (regulated ? "seoul-nowon" : "gyeonggi-other");
    const atMax = computeFundingAtPrice(answers.desiredPriceMaxWon, answers, code);
    out.push({
      regionLabel: regulated ? `규제지역 (예: ${getRegion(code).name})` : "비규제지역 (경기 일부·인천)",
      regulated,
      atMaxPrice: atMax,
      explanation: explainMortgageLimit(atMax, answers, code),
    });
  }
  return out;
}

function inputSummary(a: PremiumAnswers, workplace: Workplace | null): string {
  const housing =
    a.housingStatus === "none" ? (a.firstTimeBuyer ? "무주택 생애최초" : "무주택(생애최초 아님)") : a.housingStatus === "one" ? "1주택(기존 집 처분 조건)" : "다주택";
  const age = ageRangeLabel(a.minAgeYears, a.maxAgeYears);
  return [
    `보유현금 ${formatEokwon(a.cashWon, 1)}`,
    `세전 연소득 ${a.incomeEstimated ? "약 " : ""}${formatKoreanWon(a.annualGrossIncomeWon)}${a.incomeEstimated ? "(실수령액으로 추정)" : ""}`,
    housing,
    workplace ? `직장 ${workplace.label}` : "출퇴근 조건 없음",
    a.preferredAreas?.length ? `희망 동네 ${a.preferredAreas.map((x) => x.label).join(", ")}` : "",
    areaRangeLabel(a.areaMinM2, a.areaMaxM2),
    age === null ? "" : `준공 ${age}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
