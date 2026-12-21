import { joinKaptToRtms, joinName, roadKeyFromAddress } from "../src/lib/kapt/join";
import { parseKaptAddr } from "../src/lib/kapt/client";
import { rtmsRoadKey } from "../src/lib/rtms/parseXml";

let fail = 0;
function check(name: string, ok: boolean) {
  console.log(`${ok ? "[OK]" : "[FAIL]"} ${name}`);
  if (!ok) fail++;
}

const kapt = [
  { kaptCode: "A1", kaptName: "은마아파트", bjdCode: "1168010600", households: 4424, umdNm: "대치동", jibun: "316" },
  { kaptCode: "B1", kaptName: "현대1차", bjdCode: "1168011000", households: 432, umdNm: "압구정동", jibun: "369-1" },
  { kaptCode: "B2", kaptName: "현대2차", bjdCode: "1168011000", households: 296, umdNm: "압구정동", jibun: "369-1" },
  { kaptCode: "C1", kaptName: "상리마을", bjdCode: "4159025300", households: 600, umdNm: "봉담읍 상리", jibun: "12-3" },
  { kaptCode: "D1", kaptName: "래미안 퍼스티지", bjdCode: "1165010700", households: 2444, umdNm: "반포동", jibun: "20-43" },
];
const r = joinKaptToRtms(
  [
    { aptSeq: "s1", sggCd: "11680", aptNm: "은마", umdNm: "대치동", jibun: "316" },
    { aptSeq: "s2", sggCd: "11680", aptNm: "현대2차", umdNm: "압구정동", jibun: "369-1" },
    { aptSeq: "s3", sggCd: "11680", aptNm: "현대9차", umdNm: "압구정동", jibun: "369-1" },
    { aptSeq: "s4", sggCd: "41590", aptNm: "상리마을", umdNm: "봉담읍 상리", jibun: "12" },
    { aptSeq: "s5", sggCd: "11650", aptNm: "래미안퍼스티지(1)", umdNm: "반포동", jibun: "" },
    { aptSeq: "s6", sggCd: "11650", aptNm: "없는단지", umdNm: "반포동", jibun: "1" },
  ],
  kapt
);
check("지번 완전일치", r.get("s1")?.kaptCode === "A1" && r.get("s1")?.method === "jibun");
check("같은 지번 여러 단지 → 이름으로 선택", r.get("s2")?.kaptCode === "B2" && r.get("s2")?.method === "jibun+name");
check("같은 지번 여러 단지 + 이름 불일치 → 미매칭(차수 합치지 않음)", !r.has("s3"));
check("본번 일치(읍+리)", r.get("s4")?.kaptCode === "C1" && r.get("s4")?.method === "mainJibun");
check("지번 없음 → 이름 일치(공백·괄호 무시)", r.get("s5")?.kaptCode === "D1" && r.get("s5")?.method === "name");
check("못 찾으면 미매칭", !r.has("s6"));
check("joinName은 차수 유지", joinName("현대 1차 아파트") === "현대1차");


// 도로명 연결(2026-12-21) — 서울시 파일처럼 지번 없는 단지
const kapt2 = [
  { kaptCode: "N1", kaptName: "신당남산타운(분양)", bjdCode: "1114000000", households: 3118, umdNm: "신당동", jibun: "", doroJuso: "서울특별시 중구 다산로 32" },
  { kaptCode: "N2", kaptName: "신당남산타운임대", bjdCode: "1114000000", households: 2034, umdNm: "신당동", jibun: "", doroJuso: "서울특별시 중구 다산로 32" },
  { kaptCode: "S7", kaptName: "상계주공7단지", bjdCode: "1135000000", households: 2634, umdNm: "상계동", jibun: "", doroJuso: "서울특별시 노원구 상계로1길 92" },
  { kaptCode: "Y1", kaptName: "영등포 중흥S-클래스", bjdCode: "1156000000", households: 308, umdNm: "양평동1가", jibun: "", doroJuso: "서울특별시 영등포구 양평동1가 선유서로24길 6" },
  { kaptCode: "T1", kaptName: "두산", bjdCode: "1126000000", households: 700, umdNm: "신내동", jibun: "", doroJuso: "" },
];
const r2 = joinKaptToRtms(
  [
    { aptSeq: "n", sggCd: "11140", aptNm: "남산타운", umdNm: "신당동", jibun: "844", roadKeys: ["11140|다산로|32|0"] },
    { aptSeq: "s7", sggCd: "11350", aptNm: "상계주공7", umdNm: "상계동", jibun: "1", roadKeys: ["11350|노원로|999|0"] },
    { aptSeq: "y", sggCd: "11560", aptNm: "중흥S클래스", umdNm: "양평동1가", jibun: "", roadKeys: ["11560|선유서로24길|6|0"] },
    { aptSeq: "t", sggCd: "11260", aptNm: "두산5", umdNm: "신내동", jibun: "" },
  ],
  kapt2
);
check("도로명 일치 + 분양·임대 → 분양 선택", r2.get("n")?.kaptCode === "N1" && r2.get("n")?.method === "road");
check("대표 주소 불일치 대단지 → 이름(N단지=N)", r2.get("s7")?.kaptCode === "S7" && r2.get("s7")?.method === "name");
check("도로명주소 중간에 동명 있어도 키 추출", r2.get("y")?.kaptCode === "Y1");
check("이름 부분일치는 안 씀", !r2.has("t"));
check("joinName N단지 → N", joinName("상계주공7단지") === "상계주공7");
check("roadKey 형식 = RTMS 형식",
  roadKeyFromAddress("11710", "서울특별시 송파구 중대로 24") ===
    rtmsRoadKey({ roadNm: "중대로", roadNmSggCd: "11710", roadNmBonbun: "00024", roadNmBubun: "00000", aptSeq: "11710-89" }));
check("roadKey 부번", roadKeyFromAddress("41135", "경기도 성남시 분당구 정자일로 1-12") === "41135|정자일로|1|12");
check("RTMS 도로명 없으면 빈 키", rtmsRoadKey({ roadNm: "", roadNmSggCd: "", roadNmBonbun: "", roadNmBubun: "", aptSeq: "1-1" }) === "");
check("지번 끝 하이픈 무시", parseKaptAddr("경기도 파주시 동패동 2073- 파주운정우미린파크힐스").jibun === "2073");
check("지번 부번 유지", parseKaptAddr("서울특별시 강남구 대치동 467-17 X").jibun === "467-17");

if (fail) process.exit(1);
