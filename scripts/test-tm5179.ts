import { tm5179ToWgs84 } from "../src/lib/geo/tm5179";

let failures = 0;

function check(label: string, actual: boolean) {
  console.log(`[${actual ? "OK" : "FAIL"}] ${label}`);
  if (!actual) failures++;
}

// juso.go.kr 위치정보요약DB 공식 샘플 행(세종시 반곡동, 수루배마을5단지 상가동).
// 세종시 반곡동은 대략 북위 36.4~36.6, 동경 127.2~127.4 범위에 있다는 건 공개된 지리 상식
// 수준(지도)으로 확인 가능 — 이 테스트는 "완전히 엉뚱한 좌표로 튀지 않는다"는 정합성
// 확인이고, cm 단위 정밀도 검증은 아님(정밀 검증은 실제 다운로드 파일 승인 후 진행).
const result = tm5179ToWgs84(983296.172464, 1833330.968984);
console.log(`변환 결과: lat=${result.lat.toFixed(6)}, lng=${result.lng.toFixed(6)}`);

check("위도가 세종시 반곡동 범위(36.3~36.6) 안에 있음", result.lat > 36.3 && result.lat < 36.6);
check("경도가 세종시 반곡동 범위(127.1~127.4) 안에 있음", result.lng > 127.1 && result.lng < 127.4);

// 두 번째 공식 샘플 행(같은 읍면동, 다른 건물) — 같은 동네니까 첫 번째 결과와 아주 가까워야 함.
const result2 = tm5179ToWgs84(982787.719646, 1833264.069531);
const latDiffDeg = Math.abs(result.lat - result2.lat);
const lngDiffDeg = Math.abs(result.lng - result2.lng);
check(
  "같은 읍면동 내 다른 샘플 좌표도 위도 0.01도, 경도 0.01도 이내로 가까움(약 1km 이내)",
  latDiffDeg < 0.01 && lngDiffDeg < 0.01
);

console.log(`\n총 ${failures === 0 ? "전부 통과" : failures + "개 실패"}`);
process.exit(failures === 0 ? 0 : 1);
