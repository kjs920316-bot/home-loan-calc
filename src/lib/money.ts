/**
 * "3.8억", "8천만원", "3억 8000만원" 같은 한글 단위 표기와 순수 숫자("380000000",
 * "300,000,000") 둘 다 원 단위 숫자로 변환합니다. 단위 문자가 하나도 없으면 입력
 * 전체를 이미 "원" 단위 숫자로 간주합니다.
 */
const UNIT_MULTIPLIERS: [string, number][] = [
  ["억", 100_000_000],
  ["천만", 10_000_000],
  ["백만", 1_000_000],
  ["만", 10_000],
  ["천", 1_000],
];

export function parseMoneyInput(raw: string): number {
  const cleaned = raw.trim();
  if (!cleaned) return 0;

  const hasUnit = /[억만천백]/.test(cleaned);
  if (!hasUnit) {
    const digits = cleaned.replace(/[^0-9.]/g, "");
    const n = Number(digits);
    return Number.isFinite(n) ? Math.round(n) : 0;
  }

  let remaining = cleaned.replace(/,/g, "");
  let total = 0;
  for (const [unit, multiplier] of UNIT_MULTIPLIERS) {
    const match = remaining.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${unit}`));
    if (match) {
      total += parseFloat(match[1]) * multiplier;
      remaining = remaining.replace(match[0], "");
    }
  }

  const leftoverDigits = remaining.replace(/[^0-9.]/g, "");
  if (leftoverDigits) {
    const n = parseFloat(leftoverDigits);
    if (Number.isFinite(n)) total += n;
  }

  return Math.round(total);
}

export function formatWonWithCommas(won: number): string {
  if (!Number.isFinite(won) || won <= 0) return "";
  return Math.round(won).toLocaleString("ko-KR");
}

export function formatEokwon(won: number): string {
  if (!Number.isFinite(won)) return "0억원";
  return `${(won / 100_000_000).toFixed(1)}억원`;
}
