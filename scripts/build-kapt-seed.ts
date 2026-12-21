/**
 * 공개 파일 → functions/data/kapt-seed.json (K-apt 세대수 seed). 원본 파일은 커밋하지 않는다(용량·원본 보관 불필요).
 *
 * 사용: npx tsx scripts/build-kapt-seed.ts <서울시 공동주택 아파트 정보.json> <경기도 공동주택관련정보.csv(MS949)> <부동산원 단지.csv(MS949)> <entrc_incheon.txt> [출력경로]
 * 원본 받는 곳:
 *  - 서울: https://data.seoul.go.kr/dataList/OA-15818/S/1/datasetView.do (JSON 내려받기)
 *  - 경기: https://data.gg.go.kr/portal/data/sheet/downloadSheetData.do?infId=8TJ8O0SXDQSPN0SAE83332862202&infSeq=1&downloadType=C
 *  - 인천: https://www.data.go.kr/data/15106861/fileData.do (한국부동산원 공동주택 단지 식별정보) + juso 위치정보요약DB 인천 파일(현재 구 확인용)
 * 갱신: 수동(개선과제 — 배치에서 자동으로 받기).
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import iconv from "iconv-lite";
import { parseJusoBuffer } from "../src/lib/geo/jusoParser";
import { ggRowsToSeed, incheonRowsToSeed, parseCsv, seoulRowToSeed, type SeedBasic } from "../src/lib/kapt/seed";

const [seoulPath, ggPath, rebPath, jusoPath, outPath = "functions/data/kapt-seed.json"] = process.argv.slice(2);
if (!seoulPath || !ggPath || !rebPath || !jusoPath) {
  console.error("usage: build-kapt-seed.ts <seoul.json> <gg.csv> <reb.csv> <entrc_incheon.txt> [out]");
  process.exit(1);
}
const seoulRows = (JSON.parse(readFileSync(seoulPath, "utf8")) as { DATA: Record<string, unknown>[] }).DATA;
const seoul = seoulRows.map(seoulRowToSeed).filter((x): x is SeedBasic => x !== null);
const ggRows = parseCsv(iconv.decode(readFileSync(ggPath), "cp949"));
const gg = ggRowsToSeed(ggRows);

const dongs = new Map<string, { sggCd: string; sggNm: string }[]>();
for (const r of parseJusoBuffer(readFileSync(jusoPath))) {
  const arr = dongs.get(r.umdNm) ?? [];
  const sggCd = r.bjdCode.slice(0, 5);
  if (!arr.some((x) => x.sggCd === sggCd)) arr.push({ sggCd, sggNm: r.sigunguNm });
  dongs.set(r.umdNm, arr);
}
const rebRows = parseCsv(iconv.decode(readFileSync(rebPath), "cp949"));
const incheonApts = rebRows.filter((r) => (r["주소"] ?? "").startsWith("인천") && (r["단지종류"] ?? "").trim() === "1");
const incheon = incheonRowsToSeed(rebRows, dongs);

const byCode = new Map<string, SeedBasic>();
for (const s of [...seoul, ...gg, ...incheon]) byCode.set(s.kaptCode, s);
const out = {
  generatedAt: new Date().toISOString(),
  sources: {
    seoul: { rows: seoulRows.length, used: seoul.length, latest: seoul.reduce((m, s) => (s.sourceDate > m ? s.sourceDate : m), "") },
    gg: { rows: ggRows.length, used: gg.length, latest: gg.reduce((m, s) => (s.sourceDate > m ? s.sourceDate : m), "") },
    incheon: { rows: incheonApts.length, used: incheon.length, latest: incheon.reduce((m, s) => (s.useDate > m ? s.useDate : m), "") },
  },
  complexes: [...byCode.values()],
};
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, JSON.stringify(out));
const noJibun = gg.filter((g) => !g.jibun).length;
console.log(JSON.stringify(out.sources), "total", out.complexes.length, "gg without jibun", noJibun, "seoul with coords", seoul.filter((s) => s.lat).length);
