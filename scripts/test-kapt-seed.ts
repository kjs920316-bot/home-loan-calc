import { ggRowsToSeed, mergeSeed, parseCsv, seoulRowToSeed, type SeedBasic } from "../src/lib/kapt/seed";
import type { KaptBasic } from "../src/lib/kapt/client";

let fail = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? "[OK]" : "[FAIL]"} ${name}`);
  if (!ok) fail++;
}

const rows = parseCsv('\uFEFF발생년월,단지코드,단지명,세대수,법정동코드,법정동주소,도로명주소\r\n202512,A1,"가,나",100,4127310300,경기도 안산단원구 신길동 1679 가나,경기도 안산시 단원구 도일로 46\r\n202605,A1,가나,120,4127310300,경기도 안산단원구 신길동 1679 가나,경기도 안산시 단원구 도일로 46\r\n202605,A2,다,0,4127310300,x,y\r\n');
check("CSV 따옴표 안 쉼표", rows[0]["단지명"] === "가,나");
check("CSV BOM 헤더", "발생년월" in rows[0]);
const gg = ggRowsToSeed(rows);
check("경기: 단지별 최신 달 행 사용", gg.length === 1 && gg[0].households === 120 && gg[0].sourceDate === "202605");
check("경기: 지번 파싱", gg[0].umdNm === "신길동" && gg[0].jibun === "1679");
check("경기: 세대수 0 제외", !gg.some((g) => g.kaptCode === "A2"));

const s = seoulRowToSeed({ apt_cd: "A15679103", apt_nm: "우리유앤미", tnohsh: 206, sgg_addr: "동작구", emd_addr: "흑석동", apt_rdn_addr: "서울특별시 동작구 서달로 83", xcrd: "126.9596386", ycrd: "37.5006676", mdfcn_ymd: 1796244269000 });
check("서울: 시군구코드·좌표", s?.bjdCode === "1159000000" && s?.lat === 37.5006676 && s?.source === "seoul-file");
check("서울: 세대수 없으면 제외", seoulRowToSeed({ apt_cd: "A", tnohsh: null, sgg_addr: "동작구" }) === null);
check("서울: 모르는 시군구 제외", seoulRowToSeed({ apt_cd: "A", tnohsh: 10, sgg_addr: "수원시" }) === null);

const api: Record<string, KaptBasic> = {
  X: { kaptCode: "X", kaptName: "x", bjdCode: "1159010500", households: 300, umdNm: "흑석동", jibun: "1", doroJuso: "", useDate: "" },
};
const seed = new Map<string, SeedBasic>([
  ["X", { ...s!, kaptCode: "X", households: 999 }],
  ["Y", { ...s!, kaptCode: "Y" }],
  ["Z", { ...s!, kaptCode: "Z" }],
]);
const m = mergeSeed([{ kaptCode: "X", bjdCode: "1159010500" }, { kaptCode: "Y", bjdCode: "1159010700" }], api, seed);
check("API 우선 + 도로명·좌표 보충", m.merged.X.households === 300 && m.merged.X.doroJuso.includes("서달로") && m.merged.X.lat === 37.5006676);
check("seed는 목록 bjdCode로 덮음", m.merged.Y.bjdCode === "1159010700");
check("목록에 없는 코드는 버림", !m.merged.Z && m.fromApi === 1 && m.fromSeed === 1);

if (fail) process.exit(1);
