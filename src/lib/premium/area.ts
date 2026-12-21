/**
 * "희망 동네" 검색·판정. 목록은 따로 만들지 않고 단지 색인에 있는 시군구·법정동에서 뽑는다
 * (이름이 색인과 어긋날 일이 없고, 새 구·동도 색인이 갱신되면 저절로 따라온다).
 */
import type { ComplexIndexEntry } from "./complexIndex";
import type { PreferredArea } from "./types";

const SIDO: Record<string, string> = { "11": "서울", "28": "인천", "41": "경기" };

export interface AreaOption extends PreferredArea {
  /** 500세대 이상 단지 수 */
  bigComplexes: number;
}

type Place = Pick<ComplexIndexEntry, "sggCd" | "sggNm" | "umdNm">;

/** 구를 고르면 그 안의 동 전부, "성남시"처럼 구가 있는 시를 고르면 그 시의 구 전부가 해당된다. */
export function inArea(c: Place, a: PreferredArea): boolean {
  if (!c.sggCd.startsWith(a.sido)) return false;
  if (a.sggNm !== null && c.sggNm !== a.sggNm && !c.sggNm.startsWith(`${a.sggNm} `)) return false;
  return a.umdNm === null || c.umdNm === a.umdNm;
}

export function buildAreaOptions(index: Pick<ComplexIndexEntry, "sggCd" | "sggNm" | "umdNm" | "households">[], minHouseholds: number): AreaOption[] {
  const map = new Map<string, AreaOption>();
  for (const c of index) {
    const sido = c.sggCd.slice(0, 2);
    const name = SIDO[sido];
    if (!name) continue;
    const city = c.sggNm.includes(" ") ? c.sggNm.split(" ")[0] : null;
    const levels: [string | null, string | null][] = [[null, null], ...(city ? [[city, null] as [string, null]] : []), [c.sggNm, null], [c.sggNm, c.umdNm]];
    for (const [sggNm, umdNm] of levels) {
      const label = [name, sggNm, umdNm].filter(Boolean).join(" ");
      const o = map.get(label) ?? { label, sido, sggNm, umdNm, bigComplexes: 0 };
      if (c.households >= minHouseholds) o.bigComplexes++;
      map.set(label, o);
    }
  }
  return [...map.values()];
}

/** 띄어쓴 낱말이 모두 들어간 지역. 마지막 낱말이 그 지역 자체의 이름에 있는 것(노원 → 노원구)이 먼저, 그다음 하위 동. */
export function searchAreas(options: AreaOption[], query: string, limit = 20): AreaOption[] {
  const words = query.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const last = words[words.length - 1];
  const own = (o: AreaOption) => o.umdNm ?? o.sggNm ?? o.label;
  const rank = (o: AreaOption) => (own(o).includes(last) ? 0 : 1);
  const depth = (o: AreaOption) => (o.umdNm ? 2 : o.sggNm ? 1 : 0);
  return options
    .filter((o) => words.every((w) => o.label.includes(w)))
    .sort((a, b) => rank(a) - rank(b) || depth(a) - depth(b) || b.bigComplexes - a.bigComplexes || a.label.localeCompare(b.label, "ko"))
    .slice(0, limit);
}
