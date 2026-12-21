import { jusoFileName, resolveJusoRegion } from "../src/lib/geo/jusoRegion";

let failures = 0;
function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`[OK] ${name}`);
  } else {
    failures++;
    console.log(`[FAIL] ${name}${detail ? " - " + detail : ""}`);
  }
}

check("강남구(11680) -> seoul", resolveJusoRegion("11680") === "seoul");
check("분당구(41135) -> gyunggi", resolveJusoRegion("41135") === "gyunggi");
check("연수구(28185) -> incheon", resolveJusoRegion("28185") === "incheon");
check("부산(26xxx) -> 아직 미지원(null)", resolveJusoRegion("26110") === null);
check("빈 문자열 -> null", resolveJusoRegion("") === null);
check("seoul 파일명", jusoFileName("seoul") === "entrc_seoul.txt");
check("gyunggi 파일명", jusoFileName("gyunggi") === "entrc_gyunggi.txt");

console.log(failures === 0 ? "\n총 전부 통과" : `\n총 실패 ${failures}개`);
process.exit(failures === 0 ? 0 : 1);
