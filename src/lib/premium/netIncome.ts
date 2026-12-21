/**
 * 월 실수령액 → 세전 연소득 추정. 설문에서 세전 금액을 모르는 사람용(사용자 의견 2026-12-21).
 * 부양가족 1명(본인)·비과세 수당 없음·상여 없음으로 보고, 보험료와 소득세를 뺀 값이 실수령액과 같아지는 연봉을 찾는다.
 * 회사마다 비과세 식대·부양가족 공제가 달라 몇 % 어긋날 수 있다 → 화면에 "추정"이라고 밝힌다.
 *
 * 수치(2026년, 2026-12-21 확인):
 *  - 국민연금 근로자 4.75%, 기준소득월액 상한 659만원(2026-07~2027-06) — 국민연금공단·보건복지부
 *  - 건강보험+장기요양 근로자 4.0674% — 국민연금공단 안내(보수월액의 8.1348%를 반씩)
 *  - 고용보험 근로자 0.9% — 국민연금공단 안내
 *  - 근로소득공제·세율·근로소득세액공제 — 국세청(소득세법 제47·55·59조). 공제·세율표의 중간 구간은 원문을 직접 열어보지 못함
 * 매년 1월(보험료율)과 7월(국민연금 상한)에 다시 볼 것.
 */
const PENSION = { rate: 0.0475, monthlyCapWon: 6_590_000 };
const HEALTH_RATE = 0.040674;
const EMPLOYMENT_RATE = 0.009;
const M = 10_000;

function wageDeduction(y: number): number {
  if (y <= 500 * M) return y * 0.7;
  if (y <= 1500 * M) return 350 * M + (y - 500 * M) * 0.4;
  if (y <= 4500 * M) return 750 * M + (y - 1500 * M) * 0.15;
  if (y <= 10000 * M) return 1200 * M + (y - 4500 * M) * 0.05;
  return Math.min(2000 * M, 1475 * M + (y - 10000 * M) * 0.02);
}

const BRACKETS: [upTo: number, rate: number, minus: number][] = [
  [1400 * M, 0.06, 0],
  [5000 * M, 0.15, 126 * M],
  [8800 * M, 0.24, 576 * M],
  [15000 * M, 0.35, 1544 * M],
  [30000 * M, 0.38, 1994 * M],
  [50000 * M, 0.4, 2594 * M],
  [100000 * M, 0.42, 3594 * M],
  [Infinity, 0.45, 6594 * M],
];

function wageTaxCreditCap(y: number): number {
  if (y <= 3300 * M) return 74 * M;
  if (y <= 7000 * M) return Math.max(66 * M, 74 * M - (y - 3300 * M) * 0.008);
  if (y <= 12000 * M) return Math.max(50 * M, 66 * M - (y - 7000 * M) * 0.5);
  return Math.max(20 * M, 50 * M - (y - 12000 * M) * 0.5);
}

/** 세전 연소득 → 연 실수령액(추정) */
export function annualNetFromGross(gross: number): number {
  const pension = Math.min(gross / 12, PENSION.monthlyCapWon) * 12 * PENSION.rate;
  const others = gross * (HEALTH_RATE + EMPLOYMENT_RATE);
  const base = Math.max(0, gross - wageDeduction(gross) - 150 * M - pension - others);
  const [, rate, minus] = BRACKETS.find(([upTo]) => base <= upTo)!;
  const tax = base * rate - minus;
  const credit = Math.min(wageTaxCreditCap(gross), tax <= 130 * M ? tax * 0.55 : 71.5 * M + (tax - 130 * M) * 0.3);
  return gross - pension - others - Math.max(0, tax - credit) * 1.1; // 지방소득세 10%
}

/** 월 실수령액 → 세전 연소득(추정, 10만원 단위). 0이면 0 */
export function annualGrossFromMonthlyNet(monthlyNetWon: number): number {
  if (!(monthlyNetWon > 0)) return 0;
  const target = monthlyNetWon * 12;
  let lo = target;
  let hi = target * 3;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (annualNetFromGross(mid) < target) lo = mid;
    else hi = mid;
  }
  return Math.round(hi / (10 * M)) * 10 * M;
}
