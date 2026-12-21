import { INCHEON_OLD_GU, incheonRowsToSeed, ggRowsToSeed, mergeSeed, parseCsv, seoulRowToSeed, type SeedBasic } from "../src/lib/kapt/seed";
import { EXAM_PREP_REALM } from "../src/lib/academy/aggregate";
import { fetchWithRetry } from "../src/lib/academy/client";
import { examPrepPoints } from "../src/lib/academy/radius";
import type { AcademyItem } from "../src/lib/academy/types";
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

const dongs = new Map([
  ["금곡동", [{ sggCd: "28125", sggNm: "제물포구" }, { sggCd: "28290", sggNm: "검단구" }]],
  ["송도동", [{ sggCd: "28185", sggNm: "연수구" }]],
]);
const reb = (o: Record<string, string>) => ({ 단지고유번호: "1", 단지종류: "1", 세대수: "700", 도로명주소: "검단로 1", 단지명_공시가격: "가", 사용승인일: "2020-01-02", ...o });
const inc = incheonRowsToSeed(
  [
    reb({ 주소: "인천광역시 서구 금곡동 10-1" }),
    reb({ 단지고유번호: "2", 주소: "인천광역시 연수구 송도동 3" }),
    reb({ 단지고유번호: "3", 단지종류: "3", 주소: "인천광역시 연수구 송도동 4" }),
    reb({ 단지고유번호: "4", 주소: "부산광역시 서구 금곡동 4" }),
  ],
  dongs
);
check("인천: 아파트만, 인천만", inc.length === 2);
check("인천: 옛 서구 금곡동 → 검단구", inc[0].bjdCode === "2829000000" && inc[0].doroJuso === "인천광역시 검단구 검단로 1");
check("인천: 지번", inc[0].jibun === "10-1" && inc[1].umdNm === "송도동");
const m2 = mergeSeed([], {}, new Map(inc.map((s) => [s.kaptCode, s])));
check("부동산원 단지는 K-apt 목록에 없어도 유지", m2.fromSeed === 2);

// 학원 좌표: 인천 옛 구 이름은 현재 구로 바꿔 찾고, 서울 중구 좌표를 쓰지 않는다
const ac = (roadAddress: string) => ({ realmScNm: EXAM_PREP_REALM, roadAddress }) as AcademyItem;
const coord = new Map([["중구|신포로|1|0", { lat: 37.56, lng: 126.99 }], ["제물포구|신포로|1|0", { lat: 37.47, lng: 126.62 }], ["검단구|검단로|5|0", { lat: 37.6, lng: 126.66 }]]);
const pts = examPrepPoints([ac("인천광역시 중구 신포로 1"), ac("인천광역시 서구 검단로 5"), ac("인천광역시 중구 없는로 9")], coord, INCHEON_OLD_GU);
check("인천 옛 구 학원 좌표", pts.points.length === 2 && pts.points[0].lat === 37.47 && pts.unresolved === 1);

async function retryTests() {
  let n = 0;
  const flaky = (async () => {
    if (++n < 3) throw new Error("fetch failed");
    return new Response("ok");
  }) as unknown as typeof fetch;
  await fetchWithRetry("x", [1, 1, 1], flaky);
  check("NEIS 재시도 후 성공", n === 3);
  let m = 0;
  const bad = (async () => (m++, new Response("", { status: 400 }))) as unknown as typeof fetch;
  const threw = await fetchWithRetry("x", [1, 1], bad).then(() => false, () => true);
  check("NEIS 4xx는 재시도 안 함", threw && m === 1);
}
retryTests().then(() => process.exit(fail ? 1 : 0));
