// 주간 실거래 배치 집계(src/lib/rtms/batch.ts) 단위 테스트 — 합성 데이터, 네트워크 없음.
import { areaPrice, boxplotFences, buildSigunguSnapshot, computeMonthWindow, median, resolveDongTrend } from "../src/lib/rtms/batch";
import type { AreaStat } from "../src/lib/rtms/batch";
import type { RtmsParsedItem } from "../src/lib/rtms/types";

let failed = 0;
function check(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "[OK]" : "[FAIL]"} ${name}${detail ? " — " + detail : ""}`);
  if (!cond) failed++;
}

// 1. 기간: 2026-12-21(월) KST 실행 → 2025-11 ~ 2026-10
const w = computeMonthWindow(new Date("2026-12-20T21:30:00Z")); // = 2026-12-21 06:30 KST
check("12개월", w.months.length === 12);
check("시작월 2025-11", w.months[0] === "202511", w.months[0]);
check("마지막월 2026-10 (지난달 제외)", w.months[11] === "202610", w.months[11]);
check("직전6 = 2025-11~2026-04", w.priorMonths[0] === "202511" && w.priorMonths[5] === "202604");
check("최근6 = 2026-05~2026-10", w.recentMonths[0] === "202605" && w.recentMonths[5] === "202610", w.recentMonths.join(","));
// KST 경계: UTC 1월 31일 16시 = KST 2월 1일 → 2월 기준(마지막월 12월)
const w2 = computeMonthWindow(new Date("2027-01-31T16:00:00Z"));
check("KST 월 경계 반영", w2.months[11] === "202612", w2.months[11]);

check("median 홀수", median([3, 1, 2]) === 2);
check("median 짝수", median([1, 2, 3, 4]) === 2.5);
check("median 빈 배열", median([]) === null);

// 2. 집계
function item(p: Partial<RtmsParsedItem> & { ym: string; won: number }): RtmsParsedItem {
  return {
    aptNm: p.aptNm ?? "가단지",
    aptSeq: p.aptSeq ?? "11680-1",
    umdNm: p.umdNm ?? "대치동",
    jibun: p.jibun ?? "1",
    excluUseAr: p.excluUseAr ?? 84.97,
    buildYear: 2000,
    dealDate: `${p.ym.slice(0, 4)}-${p.ym.slice(4)}-15`,
    dealAmountWon: p.won,
    floor: 5,
    isCancelled: p.isCancelled ?? false,
    roadKey: p.roadKey ?? "",
  };
}
const items: RtmsParsedItem[] = [
  // 가단지 85㎡: 직전 10억·10억, 최근 11억·11억 → +10%
  item({ ym: "202512", won: 1_000_000_000 }),
  item({ ym: "202602", won: 1_000_000_000 }),
  // 기간 밖(2025-10)은 제외
  item({ ym: "202510", won: 3_000_000_000 }),
  item({ ym: "202607", won: 1_100_000_000 }),
  item({ ym: "202608", won: 1_100_000_000 }),
  // 해제 거래는 제외
  item({ ym: "202608", won: 2_000_000_000, isCancelled: true }),
  // 기간 밖(2026-11)은 제외
  item({ ym: "202611", won: 2_000_000_000 }),
  // 가단지 60㎡: 최근 1건뿐 → 가격흐름 칸 아님
  item({ ym: "202609", won: 800_000_000, excluUseAr: 59.9 }),
  // 나단지(다른 aptSeq, 같은 이름)
  item({ ym: "202609", won: 500_000_000, aptSeq: "11680-2", aptNm: "가단지", umdNm: "도곡동" }),
];
const snap = buildSigunguSnapshot("11680", "강남구", items, w);
const ga = snap.complexes.find((c) => c.aptSeq === "11680-1")!;
check("같은 이름이어도 aptSeq로 분리", snap.complexes.length === 2, String(snap.complexes.length));
check("해제·기간밖 제외한 12개월 거래 5건", ga.deals12m === 5, String(ga.deals12m));
const a85 = ga.areas.find((a) => a.areaM2 === 85)!;
check("85㎡ 최근 중앙 11억", a85.recentMedianWon === 1_100_000_000);
check("85㎡ 직전 중앙 10억", a85.priorMedianWon === 1_000_000_000);
check("대치동 가격흐름 +10%, 유효칸 1", snap.dongTrends.find((d) => d.umdNm === "대치동")?.changePercent === 10);
check("시군구 가격흐름 +10%", snap.sigunguTrend.changePercent === 10 && snap.sigunguTrend.validCells === 1);
check("해제 건수 집계", snap.cancelledCount === 1);

// 3. 표본 규칙
const sgg = { changePercent: 4, validCells: 30 };
check("유효칸 6↑ 자체값", resolveDongTrend({ changePercent: 10, validCells: 6 }, sgg).sampleNote === "own");
const b = resolveDongTrend({ changePercent: 10, validCells: 4 }, sgg);
check("유효칸 3~5 혼합 = 7%", b.sampleNote === "blendedWithSigungu" && b.changePercent === 7, JSON.stringify(b));
check("유효칸 2 이하 시군구값", resolveDongTrend({ changePercent: 10, validCells: 2 }, sgg).changePercent === 4);
check("동 데이터 없음 → 시군구값", resolveDongTrend(undefined, sgg).sampleNote === "sigunguFallback");

// 4. 표시 가격: 3개월 가중평균 + 박스플롯 특이값 제외
const E = 100_000_000;
const st = (last3: number[][] | undefined, med: number | null = null, n = 0): AreaStat => ({
  areaM2: 84, last3, recentMedianWon: med, recentCount: n, priorMedianWon: null, priorCount: 0,
});
const p1 = areaPrice(st([[10 * E], [9 * E], [8 * E]]));
check("가중평균 0.4·0.3·0.3 = 9.1억", p1?.priceWon === 9.1 * E && p1.method === "weighted3m", JSON.stringify(p1));
const p2 = areaPrice(st([[10 * E], [], [8 * E]]));
check("빈 달 제외 후 재정규화 (0.4×10+0.3×8)/0.7", p2?.priceWon === Math.round((0.4 * 10 + 0.3 * 8) / 0.7 * E), JSON.stringify(p2));
// 9.0~9.4억 사이 거래 + 3억 직거래 1건 → 3억은 빠져야 함
const p3 = areaPrice(st([[9.2 * E, 3 * E, 9.4 * E], [9.0 * E, 9.1 * E], [9.0 * E]]));
check("특이값(3억) 1건 제외", p3?.outlierCount === 1 && p3.count === 5, JSON.stringify(p3));
check("특이값 제외 후 가격", p3?.priceWon === Math.round(0.4 * 9.3 * E + 0.3 * 9.05 * E + 0.3 * 9.0 * E), String(p3?.priceWon));
check("표본 3건 이하는 거르지 않음", boxplotFences([1, 2, 100]) === null && areaPrice(st([[1 * E, 2 * E, 100 * E], [], []]))?.outlierCount === 0);
const p4 = areaPrice(st([[], [], []], 7 * E, 3));
check("3개월 거래 없음 → 6개월 중앙값", p4?.method === "median6m" && p4.priceWon === 7 * E);
check("옛 스냅샷(last3 없음) → 6개월 중앙값", areaPrice(st(undefined, 7 * E, 3))?.method === "median6m");
check("아무 거래 없음 → null", areaPrice(st([[], [], []])) === null);

console.log(failed === 0 ? "\n총 전부 통과" : `\n실패 ${failed}건`);
process.exit(failed === 0 ? 0 : 1);
