import type { RtmsParsedItem } from "./types";

/**
 * 주간 배치(매주 월요일)용 실거래 집계 — 순수 함수만 둔다(네트워크·저장은 호출 쪽).
 *
 * 기간: 실거래 신고기한이 계약 후 30일이라 "지난달"은 아직 덜 찼다. 그래서 마지막 집계월은
 * 이번 달 기준 2개월 전(예: 12월 실행 → 10월까지)으로 두고, 그 앞 12개월을 본다.
 *  - 최근 6개월(recent) / 직전 6개월(prior): 가격흐름(정의C, 수치검증반 권고) 비교용
 *  - 12개월 전체: 손바뀜(거래건수) 용
 */

export interface MonthWindow {
  /** YYYYMM 오름차순 12개 */
  months: string[];
  recentMonths: string[];
  priorMonths: string[];
}

function ym(year: number, month0: number): string {
  const d = new Date(Date.UTC(year, month0, 1));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** now는 한국시간 기준 날짜로 해석한다(배치가 KST 월요일 새벽에 돌기 때문). */
export function computeMonthWindow(now: Date): MonthWindow {
  const kst = new Date(now.getTime() + 9 * 3600_000);
  const y = kst.getUTCFullYear();
  const m0 = kst.getUTCMonth();
  const months: string[] = [];
  for (let i = 13; i >= 2; i--) months.push(ym(y, m0 - i));
  return { months, priorMonths: months.slice(0, 6), recentMonths: months.slice(6) };
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** 전용면적 1㎡ 단위 칸 — 수치검증반 정의C와 같은 기준 */
export function areaCell(excluUseAr: number): number {
  return Math.round(excluUseAr);
}

export interface AreaStat {
  areaM2: number;
  /**
   * 최근 3개월 월별 거래가(해제 제외) — [0]이 가장 최근 달(집계 마지막 달), [1] 그 전 달, [2] 그 전전 달.
   * 표시 가격 = 박스플롯(IQR) 특이값 제외 후 월 평균의 가중평균(0.4/0.3/0.3, 사용자 결정 2026-12-21).
   * 옛 스냅샷엔 없을 수 있음.
   */
  last3?: number[][];
  recentMedianWon: number | null;
  recentCount: number;
  priorMedianWon: number | null;
  priorCount: number;
}

export interface ComplexSnapshot {
  sggCd: string;
  sggNm: string;
  aptSeq: string;
  aptNm: string;
  umdNm: string;
  jibun: string;
  /**
   * 거래에서 나온 도로명주소 키들(중복 제거). 대단지는 동마다 도로명·번호가 달라서 여러 개일 수 있다.
   * 옛 스냅샷엔 없음(undefined).
   */
  roadKeys?: string[];
  buildYear: number | null;
  /** 해제 제외 12개월 거래건수 */
  deals12m: number;
  areas: AreaStat[];
}

export interface TrendStat {
  /** 유효 칸(양쪽 2건 이상) 상승률의 중앙값, % — 유효 칸이 없으면 null */
  changePercent: number | null;
  validCells: number;
}

export interface DongTrend extends TrendStat {
  sggCd: string;
  umdNm: string;
}

export interface SigunguSnapshot {
  sggCd: string;
  sggNm: string;
  complexes: ComplexSnapshot[];
  dongTrends: DongTrend[];
  sigunguTrend: TrendStat;
  rawCount: number;
  cancelledCount: number;
}

const MIN_CELL_DEALS = 2;

function ymOf(item: RtmsParsedItem): string {
  return item.dealDate.slice(0, 4) + item.dealDate.slice(5, 7);
}

function trendOf(cellChanges: number[]): TrendStat {
  const med = median(cellChanges);
  return { changePercent: med === null ? null : Math.round(med * 1000) / 10, validCells: cellChanges.length };
}

/** 한 시군구의 12개월 거래(여러 달을 합친 것)를 단지·면적 칸 단위로 집계한다. */
export function buildSigunguSnapshot(
  sggCd: string,
  sggNm: string,
  items: RtmsParsedItem[],
  window: MonthWindow
): SigunguSnapshot {
  const recentSet = new Set(window.recentMonths);
  const priorSet = new Set(window.priorMonths);
  const valid = items.filter((i) => !i.isCancelled && (recentSet.has(ymOf(i)) || priorSet.has(ymOf(i))));

  type Acc = {
    base: RtmsParsedItem;
    deals: number;
    roadKeys: Set<string>;
    cells: Map<number, { recent: number[]; prior: number[]; last3: number[][] }>;
  };
  // 최근 3개월: 가장 최근 달이 0번
  const last3Index = new Map(window.months.slice(-3).reverse().map((m, i) => [m, i]));
  const byComplex = new Map<string, Acc>();
  for (const it of valid) {
    // aptSeq가 1차 키(실데이터로 단지명과 1:1 확인됨, 2026-12-17). 없으면 동+단지명 폴백.
    const key = it.aptSeq || `${it.umdNm}|${it.aptNm}`;
    let acc = byComplex.get(key);
    if (!acc) {
      acc = { base: it, deals: 0, roadKeys: new Set(), cells: new Map() };
      byComplex.set(key, acc);
    }
    acc.deals++;
    if (it.roadKey) acc.roadKeys.add(it.roadKey);
    const cell = areaCell(it.excluUseAr);
    let c = acc.cells.get(cell);
    if (!c) {
      c = { recent: [], prior: [], last3: [[], [], []] };
      acc.cells.set(cell, c);
    }
    (recentSet.has(ymOf(it)) ? c.recent : c.prior).push(it.dealAmountWon);
    const li = last3Index.get(ymOf(it));
    if (li !== undefined) c.last3[li].push(it.dealAmountWon);
  }

  const complexes: ComplexSnapshot[] = [];
  const dongChanges = new Map<string, number[]>();
  const sggChanges: number[] = [];
  for (const [key, acc] of byComplex) {
    const areas: AreaStat[] = [];
    for (const [areaM2, c] of [...acc.cells].sort((a, b) => a[0] - b[0])) {
      const recentMedianWon = median(c.recent);
      const priorMedianWon = median(c.prior);
      areas.push({
        areaM2,
        last3: c.last3,
        recentMedianWon,
        recentCount: c.recent.length,
        priorMedianWon,
        priorCount: c.prior.length,
      });
      if (c.recent.length >= MIN_CELL_DEALS && c.prior.length >= MIN_CELL_DEALS && recentMedianWon && priorMedianWon) {
        const change = recentMedianWon / priorMedianWon - 1;
        sggChanges.push(change);
        const dong = acc.base.umdNm;
        if (!dongChanges.has(dong)) dongChanges.set(dong, []);
        dongChanges.get(dong)!.push(change);
      }
    }
    complexes.push({
      sggCd,
      sggNm,
      aptSeq: acc.base.aptSeq || key,
      aptNm: acc.base.aptNm,
      umdNm: acc.base.umdNm,
      jibun: acc.base.jibun,
      roadKeys: [...acc.roadKeys],
      buildYear: acc.base.buildYear,
      deals12m: acc.deals,
      areas,
    });
  }

  const dongTrends: DongTrend[] = [...dongChanges].map(([umdNm, changes]) => ({ sggCd, umdNm, ...trendOf(changes) }));

  return {
    sggCd,
    sggNm,
    complexes,
    dongTrends,
    sigunguTrend: trendOf(sggChanges),
    rawCount: items.length,
    cancelledCount: items.filter((i) => i.isCancelled).length,
  };
}

/**
 * 동 가격흐름 표본 규칙(수치검증반 권고): 유효 칸 6개↑ 자체값 / 3~5개 시군구와 50:50 / 3개 미만 시군구값.
 */
export function resolveDongTrend(
  dong: TrendStat | undefined,
  sigungu: TrendStat
): { changePercent: number | null; validCells: number; sampleNote: "own" | "blendedWithSigungu" | "sigunguFallback" } {
  const cells = dong?.validCells ?? 0;
  if (dong && dong.changePercent !== null && cells >= 6) {
    return { changePercent: dong.changePercent, validCells: cells, sampleNote: "own" };
  }
  if (dong && dong.changePercent !== null && cells >= 3 && sigungu.changePercent !== null) {
    const blended = Math.round(((dong.changePercent + sigungu.changePercent) / 2) * 10) / 10;
    return { changePercent: blended, validCells: cells, sampleNote: "blendedWithSigungu" };
  }
  return { changePercent: sigungu.changePercent, validCells: cells, sampleNote: "sigunguFallback" };
}

/** 표시 가격 가중치 — 최근 1개월 0.4, 2개월 0.3, 3개월 0.3 (사용자 결정 2026-12-21) */
export const PRICE_MONTH_WEIGHTS = [0.4, 0.3, 0.3];

export interface AreaPrice {
  priceWon: number;
  /** 가격 계산에 쓴 거래 건수(특이값 제외 후) */
  count: number;
  /** 박스플롯 기준으로 빠진 거래 건수 */
  outlierCount: number;
  /** weighted3m: 최근 3개월 월평균 가중평균 / median6m: 3개월 거래가 없어 최근 6개월 중앙값으로 대체 */
  method: "weighted3m" | "median6m";
  /** 가격 계산에 쓴 거래 중 최저·최고가(특이값 제외 후). 6개월 중간값으로 대체했으면 null */
  lowWon: number | null;
  highWon: number | null;
}

/** 특이값 판정을 하는 최소 표본 수 — 이보다 적으면 사분위수가 의미 없어 거르지 않음 */
export const OUTLIER_MIN_SAMPLES = 4;

/** 사분위수(선형 보간, 엑셀 QUARTILE.INC와 같은 방식). sorted는 오름차순. */
export function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

/**
 * 박스플롯 울타리: [Q1 − 1.5×IQR, Q3 + 1.5×IQR]. 표본이 OUTLIER_MIN_SAMPLES 미만이면 null(거르지 않음).
 */
export function boxplotFences(values: number[]): { low: number; high: number } | null {
  if (values.length < OUTLIER_MIN_SAMPLES) return null;
  const s = [...values].sort((a, b) => a - b);
  const q1 = quantile(s, 0.25);
  const q3 = quantile(s, 0.75);
  const iqr = q3 - q1;
  return { low: q1 - 1.5 * iqr, high: q3 + 1.5 * iqr };
}

/**
 * 단지·평형 칸의 표시 가격.
 * 1) 최근 3개월 거래를 한데 모아 박스플롯 울타리 밖 거래(직거래·특수거래로 추정되는 극단값)를 뺀다.
 * 2) 남은 거래로 달별 평균을 내고 0.4/0.3/0.3 가중평균. 거래 있는 달끼리만 가중치를 다시 나눈다
 *    (예: 1·3개월차만 있으면 (0.4×A+0.3×C)/0.7).
 * 3개월 모두 없으면 6개월 중앙값(중앙값은 원래 특이값에 덜 민감), 그것도 없으면 null.
 */
export function areaPrice(a: AreaStat, weights = PRICE_MONTH_WEIGHTS): AreaPrice | null {
  if (a.last3) {
    const fences = boxplotFences(a.last3.flat());
    let wSum = 0;
    let v = 0;
    let count = 0;
    let outlierCount = 0;
    let lowWon = Infinity;
    let highWon = -Infinity;
    a.last3.forEach((prices, i) => {
      const kept = fences ? prices.filter((p) => p >= fences.low && p <= fences.high) : prices;
      outlierCount += prices.length - kept.length;
      for (const p of kept) {
        lowWon = Math.min(lowWon, p);
        highWon = Math.max(highWon, p);
      }
      if (kept.length > 0) {
        wSum += weights[i];
        v += weights[i] * (kept.reduce((x, y) => x + y, 0) / kept.length);
        count += kept.length;
      }
    });
    if (wSum > 0) return { priceWon: Math.round(v / wSum), count, outlierCount, method: "weighted3m", lowWon, highWon };
  }
  if (a.recentMedianWon !== null && a.recentCount > 0) {
    return { priceWon: a.recentMedianWon, count: a.recentCount, outlierCount: 0, method: "median6m", lowWon: null, highWon: null };
  }
  return null;
}
