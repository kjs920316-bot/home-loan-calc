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

import { formatKoreanWon, formatShortWon } from "../money";
import { haversineDistanceMeters } from "../geo/haversine";
import { getRegion } from "../regulations";
import { inArea } from "./area";
import { REPORT_CAVEATS, REPORT_SOURCES } from "./caveats";
import { computeFundingAtPrice, explainMortgageLimit, suggestPriceRange, type FundingAtPrice } from "./funding";
import type { ComplexIndexEntry } from "./complexIndex";
import { areaPrice, type AreaPrice } from "../rtms/batch";
import type { FundingOverview, PremiumReport, ReportComplex } from "./reportTypes";
import { PRIORITY_TAGS, ageRangeLabel, areaRangeLabel, searchPriceRange, type PremiumAnswers, type PriorityTag } from "./types";

export const MIN_HOUSEHOLDS = 500;
/** 500세대 이상 후보가 RELAX_BELOW곳(두 자금 묶음을 채울 수) 미만이거나, 희망 동네에 하나도 없으면 여기까지 넓힌다 */
export const RELAXED_MIN_HOUSEHOLDS = 300;
export const RELAX_BELOW = 10;
/** 자금 묶음마다 보여줄 단지 수 */
export const GROUP_SIZE = 5;
/** 리포트 1건당 먼저 조회하는 수. 결과가 모자라면 EXTRA_COMMUTE_CALLS만큼 더 조회한다 */
export const FIRST_COMMUTE_CALLS = 20;
export const EXTRA_COMMUTE_CALLS = 10;
/** 카카오 호출 상한 — 무료 일 1,000건 기준 하루 최소 33건(추가 조회가 없으면 50건) */
export const MAX_COMMUTE_CALLS = FIRST_COMMUTE_CALLS + EXTRA_COMMUTE_CALLS;
/**
 * 직선거리 사전 컷: 통근 한도(분) × 0.6km. 대중교통 평균 속도가 직선 기준 시속 36km를 넘는 경우는
 * 드물다는 가정(추정 — 실측 8건에서 판교→강남 16분·약 17km가 최고 속도). 이보다 멀면 조회하지 않음.
 */
export const STRAIGHT_KM_PER_MINUTE = 0.6;
/** 묶음별 카카오 조회 중 희망 동네가 먼저 쓰는 몫 — 전부 쓰면 희망 동네가 다 멀 때 보여줄 곳이 없어진다 */
export const PREFERRED_CALL_SHARE = 0.7;
/** 리포트 전체에서 한 법정동의 단지는 최대 3곳(사용자 결정 2026-12-21). 희망 동네로 그 동을 직접 고르면 제한하지 않는다 */
export const MAX_PER_DONG = 3;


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
  /** 다시 보기: 처음 고른 단지 번호(aptSeq). 있으면 이 단지만 조회·표시한다 */
  only?: string[];
  /** 리포트에 실은 단지 번호를 알려준다 */
  onPicked?: (aptSeqs: string[]) => void;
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

/** 우선순위별 비중(사용자 결정 2026-12-21). 모의 이용자 114가지 비교는 docs/premium-improvements.md 74번 */
export const PRIORITY_WEIGHTS = { first: 45, second: 30, rest: 12.5 };

/**
 * 우선순위 태그 → 지표 비중(합 1). 1개만 고르면 나머지 셋을 모두 2순위로 본다.
 * available에 없는 지표(자료 없음, 재택)는 빼고 비율대로 다시 나눈다.
 */
export function metricShares(tags: PriorityTag[], available: Iterable<MetricKey>): Record<MetricKey, number> {
  const tagOf: Record<MetricKey, PriorityTag> = { academy: "school", commute: "commute", trend: "investment", turnover: "liquidity" };
  const other = tags.length >= 2 ? PRIORITY_WEIGHTS.rest : PRIORITY_WEIGHTS.second;
  const out: Record<MetricKey, number> = { academy: 0, commute: 0, trend: 0, turnover: 0 };
  let sum = 0;
  for (const k of available) {
    const rank = tags.indexOf(tagOf[k]);
    out[k] = rank === 0 ? PRIORITY_WEIGHTS.first : rank === 1 ? PRIORITY_WEIGHTS.second : other;
    sum += out[k];
  }
  for (const k of Object.keys(out) as MetricKey[]) out[k] /= sum || 1;
  return out;
}

function scoreOf(tags: PriorityTag[], pct: Candidate["pct"]): number {
  const keys = (Object.keys(pct) as MetricKey[]).filter((k) => pct[k] !== null);
  const share = metricShares(tags, keys);
  return keys.reduce((sum, k) => sum + share[k] * pct[k]!, 0);
}

/** 통근시간을 조회하기 전 후보 수(결제 전 무료 안내용) */
export async function countCandidates(index: ComplexIndexEntry[], input: Omit<PipelineInput, "getCommute">) {
  const r = await runPremiumPipeline(index, { ...input, getCommute: async () => ({ minutes: null, transfers: null }) });
  return r.candidateCounts;
}

export async function runPremiumPipeline(index: ComplexIndexEntry[], input: PipelineInput): Promise<PremiumReport> {
  const { answers, workplace, commuteLimitMinutes } = input;
  const now = input.now ?? new Date();
  const only = input.only?.length ? new Set(input.only) : null;
  // 자료의 면적은 반올림한 값이라 흔히 "84㎡"로 부르는 84.9㎡가 85로 들어 있다 → 위쪽 1㎡까지 포함
  const range: [number, number] = [answers.areaMinM2, answers.areaMaxM2 + 1];
  const price = searchPriceRange(answers.desiredPriceMinWon, answers.desiredPriceMaxWon);
  const areas = answers.preferredAreas ?? [];
  // 희망 동네 단지가 단계마다 몇 곳 남았는지 — 결과가 없을 때 이유를 알려주려고 센다
  const prefLeft: { count: number; lost: string }[] = [];
  const countPref = (list: Candidate[], lost: string) => prefLeft.push({ count: list.filter((p) => p.preferred).length, lost });

  // 1. 가격대 × 면적
  const priced: Candidate[] = [];
  for (const c of index) {
    const cell = pickAreaCell(c, price.minWon, price.maxWon, range);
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
      pct: { academy: null, turnover: 0, trend: null, commute: null },
      funding: computeFundingAtPrice(cell.price.priceWon, answers, c.regionCode),
      preferred: areas.some((a) => inArea(c, a)),
    });
  }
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
  countPref(bigAll, `가격은 맞지만 ${RELAXED_MIN_HOUSEHOLDS}세대 이상인 단지가 없어요`);

  // 2-1. 준공 연한(고른 경우만). 준공연도를 모르는 단지는 조건을 확인할 수 없어 뺀다
  const big = bigAll.filter(okAge);
  const olderReachable = bigAll.filter((p) => !okAge(p) && reachable(p)).length;
  if (ageLabel !== null) countPref(big, `준공 ${ageLabel}인 단지가 없어요`);

  // 3. 점수(후보 안 백분위)
  const trends = big.map((p) => p.c.trend.changePercent).filter((v): v is number => v !== null).sort((a, b) => a - b);
  const academies = big.flatMap((p) => (p.c.academy ? [p.c.academy.count] : [])).sort((a, b) => a - b);
  const tags = answers.priorityTags;
  for (const p of big) {
    p.pct.turnover = turnoverScore(turnoverPercent(p.c.deals12m, p.c.households));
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
  /** 묶음마다 보여줄 단지: 희망 동네 → 점수순, 한 동은 두 묶음을 합쳐 MAX_PER_DONG곳까지 */
  const pickShown = (groups: Candidate[][]) => {
    const used = new Map<string, number>();
    return groups.map((g) => capByDong([...g].sort(byPreferred), MAX_PER_DONG, used, GROUP_SIZE));
  };
  const split = (list: Candidate[]) => [list.filter((p) => p.funding.shortfallWon <= 0), list.filter((p) => p.funding.shortfallWon > 0)];
  if (workplace && commuteLimitMinutes && maxKm !== null) {
    const near = big.filter(reachable);
    for (const p of near) {
      p.pct.commute = commuteScore(estimateCommuteMinutes(kmOf(p)));
      p.score = scoreOf(tags, p.pct);
    }
    countPref(near, `직장에서 직선 ${Math.round(maxKm)}km 안에 있는 단지가 없어요`);
    const nearPools = split(near);
    const passed: Candidate[] = [];
    const looked = new Set<Candidate>();
    /** 묶음별로 정한 수만큼 실제 통근시간을 조회해 한도 안에 드는 곳만 passed에 넣는다 */
    const lookUp = async (counts: number[]) => {
      const targets = nearPools.flatMap((pool, i) => pickTargets(pool.filter((p) => !looked.has(p)), counts[i]));
      for (let i = 0; i < targets.length; i += 4) {
        await Promise.all(
          targets.slice(i, i + 4).map(async (p) => {
            looked.add(p);
            p.commute = await input.getCommute({ lat: p.c.lat!, lng: p.c.lng! }, workplace);
          })
        );
      }
      for (const p of targets) {
        const minutes = p.commute?.minutes ?? null;
        if (minutes === null || minutes > commuteLimitMinutes) continue;
        p.pct.commute = commuteScore(minutes);
        p.score = scoreOf(tags, p.pct);
        passed.push(p);
      }
    };
    // 묶음마다 절반씩, 한쪽 후보가 모자라면 남는 만큼 다른 쪽에
    const share = (left: number[], total: number) => {
      const n0 = Math.min(left[0], Math.max(total / 2, total - left[1]));
      return [n0, Math.min(left[1], total - n0)];
    };
    const counts = nearPools.map((p) => p.length);
    if (only) {
      // 다시 보기: 처음 고른 단지만 조회한다. 시간이 몇 분 달라져도 같은 단지를 보여준다
      const again = near.filter((p) => only.has(p.c.aptSeq));
      await Promise.all(
        again.map(async (p) => {
          p.commute = await input.getCommute({ lat: p.c.lat!, lng: p.c.lng! }, workplace);
        })
      );
      return build(split(again), counts);
    }
    await lookUp(share(counts, FIRST_COMMUTE_CALLS));
    // 직선거리 어림으로 놓친 단지(급행 등)가 있을 수 있어, 자리가 남은 묶음만 한 번 더 조회한다
    const short = pickShown(split(passed)).map((shown, i) =>
      shown.length < GROUP_SIZE ? nearPools[i].filter((p) => !looked.has(p)).length : 0
    );
    if (short[0] + short[1] > 0) await lookUp(share(short, EXTRA_COMMUTE_CALLS));
    countPref(passed, `조회한 단지 중 통근 ${commuteLimitMinutes}분 안에 드는 곳이 없어요`);
    return build(split(passed), counts);
  }
  for (const p of big) p.score = scoreOf(tags, p.pct);
  const pools = split(big);
  return build(only ? split(big.filter((p) => only.has(p.c.aptSeq))) : pools, [pools[0].length, pools[1].length]);

  function build(groups: Candidate[][], candidateCounts: number[]): PremiumReport {
    // 5. 묶음마다 상위 GROUP_SIZE곳, 묶음 안에서는 순위 대신 가격순
    const group = pickShown(groups).flatMap((g) => g.sort((a, b) => Number(b.preferred) - Number(a.preferred) || a.priceWon - b.priceWon));
    input.onPicked?.(group.map((p) => p.c.aptSeq));
    return {
    generatedAt: now.toISOString(),
    inputSummary: inputSummary(answers, workplace),
    priorityLabels: answers.priorityTags.map((t) => PRIORITY_TAGS.find((x) => x.id === t)?.label ?? t),
    desiredPriceMinWon: price.minWon,
    desiredPriceMaxWon: price.maxWon,
    buyingPower: buyingPower(answers),
    fundingOverviews: fundingOverviews(answers, price.maxWon, group),
    commuteLimitMinutes: workplace ? commuteLimitMinutes : null,
    complexes: group.map((p) => toReportComplex(p, workplace, now)),
    candidateCounts: { affordable: candidateCounts[0], needsExtra: candidateCounts[1] },
    priceNotice: price.widened
      ? `희망 가격대의 폭이 좁아서 ${formatShortWon(price.minWon)}~${formatShortWon(price.maxWon)}으로 넓혀 찾았어요.`
      : null,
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

function toReportComplex(p: Candidate, workplace: Workplace | null, now: Date): ReportComplex {
  const c = p.c;
  const funding = p.funding;

  // 이름은 설문의 네 조건과 같게 쓴다(사용자 결정 2026-12-21)
  const weaknesses: string[] = [];
  const minutes = p.commute?.minutes ?? null;
  if (minutes !== null && commuteScore(minutes) < 30) weaknesses.push(`직주근접: 통근 ${minutes}분으로 먼 편`);
  if (c.academy === null) weaknesses.push("학군: 학원 수 자료 없음");
  else if (p.pct.academy! < 30) weaknesses.push(`학군: 반경 3km 학원 ${c.academy.count.toLocaleString("ko-KR")}개로 후보 중 적은 편`);
  if (p.pct.trend !== null && p.pct.trend < 30) weaknesses.push("투자가치: 최근 집값 상승률이 후보 중 낮은 편");
  if (p.pct.turnover < 30) weaknesses.push("환금성: 세대수에 비해 거래가 적은 편");
  if (c.households < MIN_HOUSEHOLDS) weaknesses.push(`${MIN_HOUSEHOLDS}세대 미만 단지`);
  const age = c.buildYear ? now.getFullYear() - c.buildYear : null;
  if (age !== null && age >= 30) weaknesses.push(`준공 ${age}년차`);
  if (p.priceMethod === "median6m") weaknesses.push("최근 3개월 거래가 없어 6개월 자료로 표시한 가격");
  else if (p.recentCount < 2) weaknesses.push(`최근 3개월 거래가 ${p.recentCount}건뿐이라 가격은 참고용`);

  return {
    name: c.name,
    dongLabel: `${c.sggNm} ${c.umdNm} (${c.regulated ? "규제" : "비규제"})`,
    inPreferredArea: p.preferred,
    households: c.households,
    buildYear: c.buildYear ?? 0,
    exclusiveAreaM2: p.areaM2,
    price: { priceWon: p.priceWon, dealCount: p.recentCount, outlierCount: p.outlierCount, method: p.priceMethod },
    funding,
    commute:
      workplace && p.commute && p.commute.minutes !== null
        ? { destinationLabel: workplace.label, minutes: p.commute.minutes, transfers: p.commute.transfers ?? 0 }
        : null,
    academy: c.academy,
    turnover: { annualRatePercent: turnoverPercent(c.deals12m, c.households) },
    priceTrend: {
      changePercent: c.trend.changePercent,
      areaLabel: { own: c.umdNm, blendedWithSigungu: `${c.umdNm}·${c.sggNm}`, sigunguFallback: c.sggNm }[c.trend.sampleNote],
    },
    weaknesses,
  };
}

function buyingPower(answers: PremiumAnswers): PremiumReport["buyingPower"] {
  const r = suggestPriceRange(answers);
  return r && { regulatedMaxWon: r.regulatedMaxWon, otherMaxWon: r.otherMaxWon };
}

function fundingOverviews(answers: PremiumAnswers, maxPriceWon: number, group: Candidate[]): FundingOverview[] {
  // 결과 단지에 실제로 있는 규제/비규제 구분별로, 해당 단지의 지역 코드로 계산(없으면 대표 지역)
  const out: FundingOverview[] = [];
  for (const regulated of [true, false]) {
    const sample = group.find((p) => p.c.regulated === regulated);
    const code = sample?.c.regionCode ?? (regulated ? "seoul-nowon" : "gyeonggi-other");
    const atMax = computeFundingAtPrice(maxPriceWon, answers, code);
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
    `보유현금 ${formatShortWon(a.cashWon)}`,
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
