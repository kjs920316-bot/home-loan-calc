/**
 * 국토교통부 아파트 매매 실거래가 상세 자료 API(data.go.kr 15126468) 호출 프로토타입.
 * 실제 API 응답이 src/lib/rtms 의 파서/집계 로직과 잘 맞는지 실물 데이터로 확인하기 위한 스크립트입니다.
 * 실행: npx tsx --env-file=.env.local scripts/fetch-rtms-test.ts [LAWD_CD] [DEAL_YMD]
 * (.env.local 의 MOLIT_RTMS_API_KEY 값이 필요합니다. data.go.kr 발급 "Decoding" 키를 넣으세요.)
 */
import { fetchAllRtmsItems } from "../src/lib/rtms/client";
import { normalizeItem } from "../src/lib/rtms/parseXml";
import { aggregateByComplex, topNByVolume } from "../src/lib/rtms/aggregate";

const API_KEY = process.env.MOLIT_RTMS_API_KEY;

function requireApiKey(): string {
  if (!API_KEY) {
    throw new Error(
      ".env.local 에 MOLIT_RTMS_API_KEY 를 설정해주세요 (data.go.kr 에서 발급받은 Decoding 인증키)"
    );
  }
  return API_KEY;
}

function defaultDealYmd(): string {
  // 기본값: 지난달 (당월은 아직 신고 자료가 덜 쌓였을 수 있어서)
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth(); // 0-based, 즉 이미 "지난달"
  const yy = m === 0 ? y - 1 : y;
  const mm = m === 0 ? 12 : m;
  return `${yy}${String(mm).padStart(2, "0")}`;
}

async function main() {
  const lawdCd = process.argv[2] ?? "11680"; // 기본값: 서울 강남구
  const dealYmd = process.argv[3] ?? defaultDealYmd();

  console.log(`조회 조건: LAWD_CD=${lawdCd}, DEAL_YMD=${dealYmd}`);

  const { items: rawItems, totalCount, pagesFetched } = await fetchAllRtmsItems({
    apiKey: requireApiKey(),
    lawdCd,
    dealYmd,
  });
  console.log(`\n총 건수(totalCount): ${totalCount}, 페이지 ${pagesFetched}개로 전체 파싱된 건수: ${rawItems.length}\n`);

  if (rawItems.length !== totalCount) {
    console.warn(`[확인 필요] totalCount(${totalCount})와 실제로 받은 건수(${rawItems.length})가 다릅니다.`);
  }

  if (rawItems.length === 0) {
    console.warn("items가 비어있습니다.");
    return;
  }

  const items = rawItems.map(normalizeItem);

  for (const item of items.slice(0, 10)) {
    console.log(
      `- ${item.aptNm} (aptSeq=${item.aptSeq || "없음"}) | ${item.umdNm} 지번 ${item.jibun} | ` +
        `전용 ${item.excluUseAr}㎡ | 건축년도 ${item.buildYear ?? "?"} | ` +
        `${item.dealDate} 거래 | ${Math.round(item.dealAmountWon / 10_000).toLocaleString()}만원 | ${item.floor ?? "?"}층` +
        (item.isCancelled ? " | ※해제된 거래" : "")
    );
  }
  if (items.length > 10) console.log(`  ... 외 ${items.length - 10}건`);

  // aptSeq가 실제로 "단지" 단위 안정적 식별자인지 확인: 같은 aptNm인데 aptSeq가 다른 경우가 있는지 체크
  const nameToSeqs = new Map<string, Set<string>>();
  for (const item of items) {
    if (!nameToSeqs.has(item.aptNm)) nameToSeqs.set(item.aptNm, new Set());
    nameToSeqs.get(item.aptNm)!.add(item.aptSeq);
  }
  const inconsistent = [...nameToSeqs.entries()].filter(([, seqs]) => seqs.size > 1);
  if (inconsistent.length > 0) {
    console.warn(
      `\n[확인 필요] 같은 아파트명인데 aptSeq가 여러 개인 경우가 ${inconsistent.length}건 있습니다:`,
      inconsistent.map(([name, seqs]) => `${name}(${[...seqs].join(",")})`).join(", ")
    );
  } else {
    console.log("\naptSeq가 아파트명과 1:1로 일관됩니다 (이번 샘플 기준).");
  }

  const summaries = aggregateByComplex(items);
  const top5 = topNByVolume(summaries, 5);
  console.log(`\n단지 수(집계 후): ${summaries.length}, 거래량 TOP5:`);
  for (const s of top5) {
    console.log(
      `  ${s.aptNm} — 거래량 ${s.dealCount}건, 최근거래 ${s.latestDealDate} ${Math.round(
        s.latestDealAmountWon / 10_000
      ).toLocaleString()}만원, 평당 평균 ${Math.round(s.avgPricePerPyeongWon / 10_000).toLocaleString()}만원`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
