import { joinKaptToRtms, joinName } from "../src/lib/kapt/join";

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

if (fail) process.exit(1);
