// 실제 국토부 실거래가(RTMS) + 실제 juso.go.kr 위치정보요약DB로 matchComplexesToBuildings의
// 진짜 매칭률을 확인합니다. 지금까지는 둘 다 합성 데이터로만 테스트했던 부분이라
// 이 스크립트가 "진짜 되는지" 확인하는 마지막 단계입니다.
// juso.go.kr 위치정보요약DB 원본 파일(entrc_<시도>.txt)은 용량이 커서 git에 올리지 않습니다 —
// 받은 zip을 압축 해제한 뒤 경로를 직접 인자로 넘겨주세요.
// 실행: npx tsx --env-file=.env.local scripts/test-real-match-rate.ts <juso 파일 경로> [LAWD_CD] [DEAL_YMD]
import { readFileSync } from "node:fs";
import { fetchAllRtmsItems } from "../src/lib/rtms/client";
import { normalizeItem } from "../src/lib/rtms/parseXml";
import { aggregateByComplex } from "../src/lib/rtms/aggregate";
import { parseJusoBuffer } from "../src/lib/geo/jusoParser";
import { matchComplexesToBuildings, matchRate, toAddressBuildingRecord } from "../src/lib/geo/matchComplex";

const API_KEY = process.env.MOLIT_RTMS_API_KEY;

async function main() {
  if (!API_KEY) {
    throw new Error(".env.local 에 MOLIT_RTMS_API_KEY 를 설정해주세요");
  }

  const jusoFilePath = process.argv[2];
  if (!jusoFilePath) {
    throw new Error(
      "juso.go.kr 위치정보요약DB 파일 경로를 첫 번째 인자로 넘겨주세요 (예: entrc_seoul.txt 압축 해제 경로)"
    );
  }
  const lawdCd = process.argv[3] ?? "11680"; // 기본값: 강남구
  const dealYmd = process.argv[4] ?? "202611";

  console.log(`조회 조건: LAWD_CD=${lawdCd}, DEAL_YMD=${dealYmd}`);
  console.log(`juso 파일: ${jusoFilePath}\n`);

  const { items: rawItems, totalCount } = await fetchAllRtmsItems({ apiKey: API_KEY, lawdCd, dealYmd });
  console.log(`RTMS 실거래 건수: ${rawItems.length} (totalCount=${totalCount})`);

  const items = rawItems.map(normalizeItem);
  const complexes = aggregateByComplex(items);
  console.log(`집계된 단지 수: ${complexes.length}\n`);

  console.log("juso 파일 파싱 중... (서울 전체 파일이라 시간이 좀 걸릴 수 있습니다)");
  const buffer = readFileSync(jusoFilePath);
  const allRecords = parseJusoBuffer(buffer);
  console.log(`juso 서울 전체 레코드 수: ${allRecords.length}`);

  const sigunguRecords = allRecords.filter((r) => r.bjdCode.startsWith(lawdCd));
  console.log(`LAWD_CD=${lawdCd} 로 필터링된 레코드 수: ${sigunguRecords.length}\n`);

  const buildings = sigunguRecords.map((r) => toAddressBuildingRecord({ umdNm: r.umdNm, buildingNm: r.buildingNm, x: r.x, y: r.y }));

  const results = matchComplexesToBuildings(complexes, buildings);
  const rate = matchRate(results);
  console.log(`매칭률: ${rate.matched}/${rate.total} (${(rate.ratio * 100).toFixed(1)}%)\n`);

  const unmatched = results.filter((r) => r.building === null);
  if (unmatched.length > 0) {
    console.log(`매칭 안 된 단지 (${unmatched.length}개):`);
    for (const r of unmatched.slice(0, 20)) {
      console.log(`  - ${r.complex.umdNm} ${r.complex.aptNm}`);
    }
    if (unmatched.length > 20) console.log(`  ... 외 ${unmatched.length - 20}개`);
  }

  const matchedSample = results.find((r) => r.building !== null);
  if (matchedSample && matchedSample.building) {
    console.log(
      `\n매칭 성공 예시: ${matchedSample.complex.umdNm} ${matchedSample.complex.aptNm} -> ` +
        `lat=${matchedSample.building.location.lat.toFixed(5)}, lng=${matchedSample.building.location.lng.toFixed(5)}`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
