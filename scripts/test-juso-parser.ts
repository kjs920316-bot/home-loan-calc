// 실제 juso.go.kr 위치정보요약DB 파일(예: entrc_sejong.txt)로 파서를 검증합니다.
// 파일은 저장소 밖(다운로드 폴더)에 있다고 가정 — 용량이 커서 git에 올리지 않습니다.
// 샘플 라인(1번 체크)만으로도 기본적인 파싱 로직은 검증되니, 실제 파일 없이도 일부 통과합니다.
// 사용법: npx tsx scripts/test-juso-parser.ts <파일 경로>  (경로 생략 시 샘플 라인 검증만 수행)
import { readFileSync } from "node:fs";
import { parseJusoBuffer, parseJusoLine } from "../src/lib/geo/jusoParser";
import { tm5179ToWgs84 } from "../src/lib/geo/tm5179";

const filePath = process.argv[2];

let failures = 0;
function check(name: string, condition: boolean, detail?: string) {
  if (condition) {
    console.log(`[OK] ${name}`);
  } else {
    failures++;
    console.log(`[FAIL] ${name}${detail ? " - " + detail : ""}`);
  }
}

// 1. 실제 다운로드 파일(entrc_sejong.txt)에서 직접 디코딩해 확인한 진짜 첫 행으로 파싱을 검증합니다
// (juso.go.kr 공식 샘플 좌표(983296.17, 1833330.97)와 동일한 법정동코드 3611010100 행).
const sampleLine =
  "36110|32169|3611010100|세종특별자치시||반곡동|361102000002|한누리대로|0|1811|0|수루배마을5단지 상가동|30145|근린생활시설|0|반곡동|983296.172464|1833330.968984";
const sampleRecord = parseJusoLine(sampleLine);
check("샘플 라인 파싱 성공", sampleRecord !== null);
if (sampleRecord) {
  check("읍면동명 = 반곡동", sampleRecord.umdNm === "반곡동", sampleRecord.umdNm);
  check("X좌표 파싱", sampleRecord.x === 983296.172464, String(sampleRecord.x));
  check("Y좌표 파싱", sampleRecord.y === 1833330.968984, String(sampleRecord.y));
  check("도로명 = 한누리대로", sampleRecord.roadNm === "한누리대로", sampleRecord.roadNm);
  check("건물본번 = 1811", sampleRecord.buildingMainNo === 1811, String(sampleRecord.buildingMainNo));
  check("건물부번 = 0", sampleRecord.buildingSubNo === 0, String(sampleRecord.buildingSubNo));

  const latLng = tm5179ToWgs84(sampleRecord.x, sampleRecord.y);
  check(
    "변환된 위경도가 세종시 반곡동 범위 안(위도 36.4~36.6, 경도 127.2~127.4)",
    latLng.lat > 36.4 && latLng.lat < 36.6 && latLng.lng > 127.2 && latLng.lng < 127.4,
    `lat=${latLng.lat}, lng=${latLng.lng}`
  );
}

// 좌표 칸이 빈 행(비공개 건물)은 Number("")=0 때문에 (0, 0)으로 통과하면 안 됨.
const noCoordLine = sampleLine.replace(/\|983296\.172464\|1833330\.968984$/, "||");
check("좌표가 빈 행은 null", parseJusoLine(noCoordLine) === null);

// 2. 실제 다운로드 파일 파싱 (경로를 안 넘기면 이 구간은 건너뜀 — 샘플 라인 검증만으로도 의미 있음).
if (!filePath) {
  console.log("[SKIP] 실제 파일 검증 - 파일 경로 인자 없음(샘플 라인 검증만 수행)");
} else {
  try {
    const buffer = readFileSync(filePath);
    const records = parseJusoBuffer(buffer);
    check("실제 파일에서 레코드 1개 이상 파싱", records.length > 0, `${records.length}건`);

    // 레이아웃 PDF/juso.go.kr 공식 샘플과 동일한 행(법정동코드 3611010100, 건물본번 1811)이
    // 실제 다운로드 파일 안에도 그대로 있는지 확인 — 공식 샘플이 실데이터와 일치함을 재확인.
    const officialSampleRow = records.find((r) => r.bjdCode === "3611010100" && r.buildingNm.includes("수루배마을"));
    check(
      "공식 샘플 행(세종시 반곡동, 수루배마을5단지 상가동)이 실제 파일에 존재",
      officialSampleRow !== undefined
    );
    if (officialSampleRow) {
      check(
        "실제 파일 속 좌표가 공식 샘플과 일치",
        officialSampleRow.x === 983296.172464 && officialSampleRow.y === 1833330.968984,
        `x=${officialSampleRow.x}, y=${officialSampleRow.y}`
      );
    }

    // 전체 레코드의 읍면동명이 전부 비어있지 않은지(인코딩이 깨지면 빈 문자열/물음표 등으로 나옴).
    const emptyUmdCount = records.filter((r) => !r.umdNm || r.umdNm.trim() === "").length;
    check("읍면동명이 비어있는 레코드 없음(인코딩 정상)", emptyUmdCount === 0, `${emptyUmdCount}건 비어있음`);
  } catch (err) {
    failures++;
    console.log(`[FAIL] 실제 파일 읽기/파싱 - ${filePath} 파일이 없거나 읽기 실패: ${(err as Error).message}`);
  }
}

console.log(failures === 0 ? "\n총 전부 통과" : `\n총 실패 ${failures}개`);
process.exit(failures === 0 ? 0 : 1);
