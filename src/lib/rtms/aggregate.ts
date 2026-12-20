import { RtmsParsedItem } from "./types";

export type ComplexSummary = {
  key: string; // aptSeq가 있으면 그 값, 없으면 "umdNm|aptNm" 조합(폴백)
  aptNm: string;
  umdNm: string;
  jibun: string;
  dealCount: number; // 해제(취소)된 거래 제외한 거래량
  latestDealDate: string;
  latestDealAmountWon: number;
  avgPricePerPyeongWon: number; // 평(3.3058㎡) 당 평균가, 해제 제외
  buildYear: number | null;
};

function complexKey(item: RtmsParsedItem): string {
  return item.aptSeq.trim().length > 0 ? item.aptSeq : `${item.umdNm}|${item.aptNm}`;
}

/**
 * 여러 달치 RtmsParsedItem을 단지(aptSeq, 없으면 법정동+아파트명) 기준으로 묶어서
 * 거래량/평균가/최신거래 등을 요약합니다. 해제(취소)된 거래는 거래량·가격 통계에서 제외합니다.
 */
export function aggregateByComplex(items: RtmsParsedItem[]): ComplexSummary[] {
  const groups = new Map<string, RtmsParsedItem[]>();
  for (const item of items) {
    const key = complexKey(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }

  const summaries: ComplexSummary[] = [];
  for (const [key, groupItems] of groups) {
    const active = groupItems.filter((i) => !i.isCancelled);
    if (active.length === 0) continue; // 전부 해제된 경우 거래량 0으로 취급해 제외

    const sortedByDate = [...active].sort((a, b) => (a.dealDate < b.dealDate ? 1 : -1));
    const latest = sortedByDate[0];

    const pricePerPyeongList = active
      .filter((i) => i.excluUseAr > 0)
      .map((i) => i.dealAmountWon / (i.excluUseAr / 3.3058));
    const avgPricePerPyeongWon =
      pricePerPyeongList.length > 0
        ? pricePerPyeongList.reduce((a, b) => a + b, 0) / pricePerPyeongList.length
        : 0;

    const buildYears = active.map((i) => i.buildYear).filter((y): y is number => y !== null);

    summaries.push({
      key,
      aptNm: latest.aptNm,
      umdNm: latest.umdNm,
      jibun: latest.jibun,
      dealCount: active.length,
      latestDealDate: latest.dealDate,
      latestDealAmountWon: latest.dealAmountWon,
      avgPricePerPyeongWon,
      buildYear: buildYears.length > 0 ? buildYears[0] : null,
    });
  }

  return summaries;
}

export function topNByVolume(summaries: ComplexSummary[], n: number): ComplexSummary[] {
  return [...summaries].sort((a, b) => b.dealCount - a.dealCount).slice(0, n);
}

// 전용면적 → "방 개수" 매핑은 실거래가 데이터에 없는 정보라 공식 수치가 아니라
// 부동산 업계에서 흔히 쓰는 근사치입니다. 실제 서비스에 쓰기 전 재검토가 필요합니다.
export const APPROX_ROOM_STRUCTURE_BY_AREA: { label: string; minArea: number; maxArea: number }[] = [
  { label: "방2화1 (약 20평대)", minArea: 40, maxArea: 65 },
  { label: "방3화1 (약 30평대 초반)", minArea: 65, maxArea: 85 },
  { label: "방3화2 (약 30평대 중반~40평대)", minArea: 85, maxArea: 115 },
  { label: "방4 이상 (약 40평대 이상)", minArea: 115, maxArea: Infinity },
];

export function filterByAreaRange(
  summaries: ComplexSummary[],
  items: RtmsParsedItem[],
  minArea: number,
  maxArea: number
): ComplexSummary[] {
  const keysInRange = new Set(
    items.filter((i) => i.excluUseAr >= minArea && i.excluUseAr < maxArea).map((i) => complexKey(i))
  );
  return summaries.filter((s) => keysInRange.has(s.key));
}
