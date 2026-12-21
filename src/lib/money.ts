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

/**
 * decimals 기본값을 2로 둔 이유: 이사비(150만원) 같은 작은 세부항목도 억원 단위로 표시하면
 * 소수점 1자리로는 "0.0억원"이 되어 정보가 사라집니다. 2자리면 "0.02억원"으로 구분됩니다.
 */
export function formatEokwon(won: number, decimals: number = 2): string {
  if (!Number.isFinite(won)) return `0.${"0".repeat(decimals)}억원`;
  return `${(won / 100_000_000).toFixed(decimals)}억원`;
}

/** "380000000" -> "3억 8,000만원", "300000" -> "30만원" 같은 입력창 실시간 미리보기용 표기. */
export function formatKoreanWon(won: number): string {
  const n = Math.round(won);
  if (!Number.isFinite(n) || n <= 0) return "";

  const eok = Math.floor(n / 100_000_000);
  const afterEok = n % 100_000_000;
  const man = Math.floor(afterEok / 10_000);
  const remainder = afterEok % 10_000;

  const parts: string[] = [];
  if (eok > 0) parts.push(`${eok.toLocaleString()}억`);
  if (man > 0) parts.push(`${man.toLocaleString()}만`);
  if (remainder > 0) parts.push(`${remainder.toLocaleString()}원`);
  if (parts.length === 0) return "0원";

  const joined = parts.join(" ");
  return parts[parts.length - 1].endsWith("원") ? joined : `${joined}원`;
}

/** 리포트용 짧은 표기: 9억원, 9.12억원, 1억 미만은 5,500만원 */
export function formatShortWon(won: number): string {
  const man = Math.round(won / 10_000);
  if (man < 10_000) return `${Math.max(0, man).toLocaleString("ko-KR")}만원`;
  return `${Number((won / 100_000_000).toFixed(2))}억원`;
}
