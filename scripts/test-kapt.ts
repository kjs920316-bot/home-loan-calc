// K-apt 주소 파싱/세대수 대체 규칙 단위 테스트 — 네트워크 없음.
import { parseKaptAddr, toKaptBasic } from "../src/lib/kapt/client";

let failed = 0;
function check(name: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? "[OK]" : "[FAIL]"} ${name}${ok ? "" : ` — got ${JSON.stringify(actual)}`}`);
  if (!ok) failed++;
}

check("서울 동+지번", parseKaptAddr("서울특별시 강남구 대치동 316 은마"), { umdNm: "대치동", jibun: "316" });
check("부번", parseKaptAddr("서울특별시 강남구 도곡동 467-17 타워팰리스2차"), { umdNm: "도곡동", jibun: "467-17" });
check("일반구", parseKaptAddr("경기도 성남시 분당구 수내동 31 양지마을"), { umdNm: "수내동", jibun: "31" });
check("읍+리", parseKaptAddr("경기도 화성시 봉담읍 상리 123-4 봉담자이"), { umdNm: "봉담읍 상리", jibun: "123-4" });
check("단지명에 숫자", parseKaptAddr("서울특별시 강남구 개포동 189 개포자이프레지던스"), { umdNm: "개포동", jibun: "189" });
check("지번 없음", parseKaptAddr("서울특별시 강남구 개포동"), { umdNm: "", jibun: "" });
check("세대수 0이면 호수 대체", toKaptBasic({ kaptCode: "A", kaptName: "x", kaptAddr: "서울특별시 강남구 역삼동 795-41 x", kaptdaCnt: 0, hoCnt: 93 }).households, 93);
check("세대수 우선", toKaptBasic({ kaptCode: "A", kaptName: "x", kaptAddr: "서울특별시 강남구 대치동 316 은마", kaptdaCnt: 4424, hoCnt: 4424 }).households, 4424);

console.log(failed === 0 ? "\n총 전부 통과" : `\n실패 ${failed}건`);
process.exit(failed === 0 ? 0 : 1);
