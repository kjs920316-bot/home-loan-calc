import {
  buildRoadAddressIndex,
  countExamPrepByDong,
  dongFromAddress,
  EXAM_PREP_REALM,
  resolveAcademyDong,
  roadAddressKey,
} from "../src/lib/academy/aggregate";
import { AcademyItem } from "../src/lib/academy/types";
import { JusoRawRecord } from "../src/lib/geo/jusoParser";

let failures = 0;
function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`[OK] ${name}`);
  } else {
    failures++;
    console.log(`[FAIL] ${name}${detail ? " - " + detail : ""}`);
  }
}

function eq(name: string, actual: unknown, expected: unknown) {
  check(name, actual === expected, `expected ${String(expected)}, got ${String(actual)}`);
}

// --- 도로명주소 키 ---
eq("서울 자치구", roadAddressKey("서울특별시 강남구 개포로82길 7"), "강남구|개포로82길|7|0");
eq("부번", roadAddressKey("서울특별시 강남구 선릉로64길 15-11"), "강남구|선릉로64길|15|11");
eq("일반구는 키에서 뺌", roadAddressKey("경기도 성남시 분당구 정자일로 95"), "성남시|정자일로|95|0");
eq("읍·면 건너뜀", roadAddressKey("경기도 가평군 가평읍 문화로 1"), "가평군|문화로|1|0");
eq("지하", roadAddressKey("서울특별시 중구 세종대로 지하 2"), "중구|세종대로|2|0");
eq("건물번호 없음", roadAddressKey("경기도 김포시 김포한강5로"), null);

// --- 괄호 법정동(보조 수단): 실제 NEIS 상세주소(2026-12-19) ---
const seoul = "서울특별시 강남구 개포로82길 7";
eq("괄호 앞 공백", dongFromAddress(seoul, ", 3층 301호 (개포동, 삼성빌딩)"), "개포동");
eq("괄호 앞 공백 없음", dongFromAddress(seoul, ", 115호(일원동,상록수아파트단지내상가동)"), "일원동");
eq("앞에 'B동'", dongFromAddress(seoul, ", B동 203-3호 (압구정동, 현대아파트)"), "압구정동");
eq("'가'로 끝나는 법정동", dongFromAddress("서울특별시 종로구 종로 1", ", 3층 (종로1가)"), "종로1가");
eq("읍 지역은 본문에서", dongFromAddress("경기도 가평군 가평읍 문화로 1", ", 2층"), "가평읍");
eq("괄호 없음", dongFromAddress(seoul, ", 2층"), null);

// --- juso 색인 ---
function juso(sigunguNm: string, umdNm: string, roadNm: string, main: number, sub = 0): JusoRawRecord {
  return { sigunguCode: "", bjdCode: "", sidoNm: "", sigunguNm, umdNm, roadNm, buildingMainNo: main, buildingSubNo: sub, buildingNm: "", x: 0, y: 0 };
}
const index = buildRoadAddressIndex([
  juso("강동구", "상일동", "상일로12길", 95),
  juso("성남시 분당구", "정자동", "정자일로", 95),
  juso("성남시 분당구", "정자동", "정자일로", 95), // 같은 건물의 다른 출입구
  juso("부천시 원미구", "중동", "길주로", 1),
  juso("강서구", "화곡동", "화곡로13길", 111),
  juso("가상시 갑구", "중앙동", "일로", 1),
  juso("가상시 을구", "중앙동", "이로", 1),
]);

function item(roadAddress: string, roadAddressDetail: string, realmScNm = EXAM_PREP_REALM): AcademyItem {
  return { admstZoneNm: "", acaAsnum: "", acaNm: "", regSttusNm: "개원", realmScNm, roadAddress, roadAddressDetail };
}

eq("도로명 매칭 → 현재 시군구명 전체", resolveAcademyDong(item("경기도 성남시 분당구 정자일로 95", ", 3층"), index), "성남시 분당구 정자동");
eq("주소에 구가 빠져도(부천) 매칭", resolveAcademyDong(item("경기도 부천시 길주로 1", ", 2층 (중동)"), index), "부천시 원미구 중동");
// 실데이터: "상일로12길 95 (강일동, 푸르내)" → juso는 상일동. 경계 조정 후 juso가 현재값이라 juso 우선.
eq("괄호(옛 동)보다 juso 우선", resolveAcademyDong(item("서울특별시 강동구 상일로12길 95", ", 204호 (강일동, 푸르내)"), index), "강동구 상일동");
// 실데이터: "화곡로 13길 111"처럼 띄어 쓴 도로명은 매칭 실패 → 괄호 동이 juso에 있으면 사용
eq("도로명 매칭 실패 시 괄호 동", resolveAcademyDong(item("서울특별시 강서구 화곡로 13길 111", "2층(화곡동)"), index), "강서구 화곡동");
// 실데이터: "(탄현마을 상가동)" 같은 건물 동이 동으로 잡히던 문제 → juso에 없는 동은 버림
eq("juso에 없는 괄호 동(상가동)은 버림", resolveAcademyDong(item("경기도 성남시 분당구 없는로 1", ", 2층 (주상가동)"), index), null);
eq("같은 시에서 동 이름이 여러 구에 있으면 괄호로는 못 정함", resolveAcademyDong(item("경기도 가상시 삼로 1", ", 1층 (중앙동)"), index), null);

const { counts, unresolved } = countExamPrepByDong(
  [
    item("경기도 성남시 분당구 정자일로 95", ", 3층"),
    item("경기도 성남시 정자일로 95", ", 2층 (정자동)"),
    item("경기도 성남시 분당구 정자일로 95", ", 3층", "예능(대)"),
    item("경기도 성남시 분당구 없는로 1", ", 2층"),
  ],
  index
);
eq("입시·보습만 2건", counts["성남시 분당구 정자동"], 2);
eq("못 정한 건 unresolved", unresolved.length, 1);

console.log(failures === 0 ? "\n총 전부 통과" : `\n총 실패 ${failures}개`);
process.exit(failures === 0 ? 0 : 1);
