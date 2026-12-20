import { parseRtmsItems, normalizeItem, extractHeader } from "../src/lib/rtms/parseXml";
import { aggregateByComplex, topNByVolume, filterByAreaRange } from "../src/lib/rtms/aggregate";

let failures = 0;
function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`[OK] ${name}`);
  } else {
    failures += 1;
    console.error(`[FAIL] ${name}${detail ? " -> " + detail : ""}`);
  }
}

// data.go.kr Swagger 응답 예시 스키마와 동일한 태그 구조의 합성 XML.
function makeItem(fields: Partial<Record<string, string>>): string {
  const defaults: Record<string, string> = {
    aptNm: "",
    aptSeq: "",
    umdNm: "",
    jibun: "",
    excluUseAr: "0",
    buildYear: "2000",
    dealYear: "2026",
    dealMonth: "10",
    dealDay: "1",
    dealAmount: "0",
    floor: "5",
    dealingGbn: "중개거래",
    cdealType: "",
    cdealDay: "",
  };
  const merged = { ...defaults, ...fields };
  const tags = Object.entries(merged)
    .map(([k, v]) => `<${k}>${v}</${k}>`)
    .join("");
  return `<item>${tags}</item>`;
}

const xml = `
<response>
  <header><resultCode>000</resultCode><resultMsg>OK</resultMsg></header>
  <body>
    <items>
      ${makeItem({ aptNm: "래미안강남", aptSeq: "1111", umdNm: "역삼동", jibun: "123", excluUseAr: "90", buildYear: "2015", dealDay: "1", dealAmount: "200,000" })}
      ${makeItem({ aptNm: "래미안강남", aptSeq: "1111", umdNm: "역삼동", jibun: "123", excluUseAr: "90", buildYear: "2015", dealDay: "5", dealAmount: "210,000" })}
      ${makeItem({ aptNm: "래미안강남", aptSeq: "1111", umdNm: "역삼동", jibun: "123", excluUseAr: "90", buildYear: "2015", dealDay: "20", dealAmount: "215,000" })}
      ${makeItem({ aptNm: "래미안강남", aptSeq: "1111", umdNm: "역삼동", jibun: "123", excluUseAr: "90", buildYear: "2015", dealDay: "25", dealAmount: "199,000", cdealType: "해제", cdealDay: "26" })}
      ${makeItem({ aptNm: "타워팰리스", aptSeq: "2222", umdNm: "도곡동", jibun: "456", excluUseAr: "59", buildYear: "2002", dealDay: "10", dealAmount: "250,000" })}
      ${makeItem({ aptNm: "구축빌라", aptSeq: "", umdNm: "논현동", jibun: "789", excluUseAr: "95", buildYear: "1998", dealDay: "3", dealAmount: "90,000" })}
      ${makeItem({ aptNm: "구축빌라", aptSeq: "", umdNm: "논현동", jibun: "789", excluUseAr: "95", buildYear: "1998", dealDay: "15", dealAmount: "92,000" })}
    </items>
    <numOfRows>50</numOfRows>
    <pageNo>1</pageNo>
    <totalCount>7</totalCount>
  </body>
</response>
`;

// 1. 헤더/파싱 기본 동작
const header = extractHeader(xml);
check("resultCode 파싱", header.resultCode === "000", header.resultCode);
check("totalCount 파싱", header.totalCount === 7, String(header.totalCount));

const rawItems = parseRtmsItems(xml);
check("item 7건 파싱", rawItems.length === 7, String(rawItems.length));

const items = rawItems.map(normalizeItem);

// 2. 해제 거래 플래그
const cancelledCount = items.filter((i) => i.isCancelled).length;
check("해제(취소) 거래 1건 인식", cancelledCount === 1, String(cancelledCount));

// 3. 금액 단위 환산(만원 -> 원)
const first = items[0];
check("거래금액 원 단위 환산(20만 -> 2,000,000,000원 아님, 20,000만원=200,000,000원)", first.dealAmountWon === 2_000_000_000, String(first.dealAmountWon));

// 4. 단지별 집계
const summaries = aggregateByComplex(items);
check("단지 3개로 집계(래미안강남/타워팰리스/구축빌라)", summaries.length === 3, String(summaries.length));

const raemian = summaries.find((s) => s.aptNm === "래미안강남");
check("래미안강남 거래량=3(해제 1건 제외)", !!raemian && raemian.dealCount === 3, String(raemian?.dealCount));
check(
  "래미안강남 최신거래=25일자가 해제라 20일자여야 함",
  raemian?.latestDealDate === "2026-10-20",
  raemian?.latestDealDate
);

const gucheokVilla = summaries.find((s) => s.aptNm === "구축빌라");
check(
  "aptSeq 없는 단지도 umdNm+aptNm으로 묶여서 거래량=2",
  !!gucheokVilla && gucheokVilla.dealCount === 2,
  String(gucheokVilla?.dealCount)
);

// 5. 거래량 TOP N 정렬
const top2 = topNByVolume(summaries, 2);
check(
  "TOP2는 래미안강남(3건), 구축빌라(2건) 순",
  top2.length === 2 && top2[0].aptNm === "래미안강남" && top2[1].aptNm === "구축빌라",
  top2.map((s) => `${s.aptNm}:${s.dealCount}`).join(", ")
);

// 6. 전용면적 구간 필터(방3화2 근사 구간 85~115㎡)
const filtered = filterByAreaRange(summaries, items, 85, 115);
check(
  "85~115㎡ 구간엔 래미안강남(90㎡)과 구축빌라(95㎡)만 포함, 타워팰리스(59㎡)는 제외",
  filtered.length === 2 && filtered.every((s) => s.aptNm !== "타워팰리스"),
  filtered.map((s) => s.aptNm).join(", ")
);

console.log(`\n총 실패 ${failures}개`);
if (failures > 0) process.exit(1);
