import { RtmsItem, RtmsParsedItem } from "./types";

// data.go.kr 응답은 XML이고 item 구조가 평평해서(중첩 없음) 정규식으로 충분합니다.
// 나중에 더 복잡한 API를 추가하게 되면 그때 xml2js 등 정식 파서 도입을 검토하세요.
function extractTag(xml: string, tag: string): string {
  const m = xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`));
  return m ? m[1].trim() : "";
}

export function extractHeader(xml: string): { resultCode: string; resultMsg: string; totalCount: number } {
  return {
    resultCode: extractTag(xml, "resultCode"),
    resultMsg: extractTag(xml, "resultMsg"),
    totalCount: Number(extractTag(xml, "totalCount") || "0"),
  };
}

export function parseRtmsItems(xml: string): RtmsItem[] {
  const items: RtmsItem[] = [];
  const itemBlocks = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  for (const block of itemBlocks) {
    items.push({
      aptNm: extractTag(block, "aptNm"),
      aptSeq: extractTag(block, "aptSeq"),
      umdNm: extractTag(block, "umdNm"),
      jibun: extractTag(block, "jibun"),
      excluUseAr: extractTag(block, "excluUseAr"),
      buildYear: extractTag(block, "buildYear"),
      dealYear: extractTag(block, "dealYear"),
      dealMonth: extractTag(block, "dealMonth"),
      dealDay: extractTag(block, "dealDay"),
      dealAmount: extractTag(block, "dealAmount"),
      floor: extractTag(block, "floor"),
      dealingGbn: extractTag(block, "dealingGbn"),
      cdealType: extractTag(block, "cdealType"),
      cdealDay: extractTag(block, "cdealDay"),
      roadNm: extractTag(block, "roadNm"),
      roadNmSggCd: extractTag(block, "roadNmSggCd"),
      roadNmBonbun: extractTag(block, "roadNmBonbun"),
      roadNmBubun: extractTag(block, "roadNmBubun"),
    });
  }
  return items;
}

/** 도로명주소 연결 키. 형식은 src/lib/kapt/join.ts roadKeyFromAddress와 같아야 한다. */
export function rtmsRoadKey(raw: Pick<RtmsItem, "roadNm" | "roadNmSggCd" | "roadNmBonbun" | "roadNmBubun" | "aptSeq">): string {
  const roadNm = (raw.roadNm ?? "").replace(/\s+/g, "");
  const bon = parseInt(raw.roadNmBonbun ?? "", 10);
  if (!roadNm || !Number.isFinite(bon) || bon <= 0) return "";
  const bu = parseInt(raw.roadNmBubun ?? "", 10) || 0;
  const sgg = (raw.roadNmSggCd ?? "").trim() || (raw.aptSeq ?? "").split("-")[0];
  return `${sgg}|${roadNm}|${bon}|${bu}`;
}

export function normalizeItem(raw: RtmsItem): RtmsParsedItem {
  const month = raw.dealMonth.padStart(2, "0");
  const day = raw.dealDay.padStart(2, "0");
  const buildYear = Number(raw.buildYear);
  const floor = Number(raw.floor);
  return {
    aptNm: raw.aptNm,
    aptSeq: raw.aptSeq,
    umdNm: raw.umdNm,
    jibun: raw.jibun,
    excluUseAr: Number(raw.excluUseAr),
    buildYear: Number.isFinite(buildYear) && buildYear > 0 ? buildYear : null,
    dealDate: `${raw.dealYear}-${month}-${day}`,
    dealAmountWon: Number(raw.dealAmount.replace(/,/g, "").trim()) * 10_000,
    floor: Number.isFinite(floor) ? floor : null,
    // cdealType이 비어있지 않으면(보통 "해제") 계약 해제된 거래입니다.
    isCancelled: raw.cdealType.trim().length > 0,
    roadKey: rtmsRoadKey(raw),
  };
}
