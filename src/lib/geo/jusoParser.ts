import iconv from "iconv-lite";

/**
 * juso.go.kr 위치정보요약DB(entrc_<시도>.txt) 한 행을 파싱한 결과.
 * 공식 레이아웃 문서("[레이아웃]위치정보요약DB.pdf", 2026-12-18 실제 다운로드 파일에서 확인)
 * 기준 컬럼 순서: 시군구코드|출입구일련번호|법정동코드|시도명|시군구명|읍면동명|도로명코드|도로명|
 * 지하여부|건물본번|건물부번|건물명|우편번호|건물용도분류|건물군여부|관할행정동|X좌표|Y좌표
 * (18개 컬럼, 파이프(|) 구분, CRLF 줄바꿈, CP949/EUC-KR 인코딩 — 전부 실제 파일 바이트로 확인함)
 */
export interface JusoRawRecord {
  sigunguCode: string;
  bjdCode: string;
  sidoNm: string;
  sigunguNm: string;
  umdNm: string;
  roadNm: string; // 도로명 — 예: "개포로82길"
  buildingMainNo: number; // 건물본번
  buildingSubNo: number; // 건물부번(없으면 0)
  buildingNm: string;
  x: number;
  y: number;
}

const EXPECTED_COLUMN_COUNT = 18;

/**
 * 한 줄(이미 줄바꿈 제거됨)을 파싱합니다. 컬럼 수가 안 맞거나 좌표가 숫자가 아니면(비공개 건물 등)
 * null을 반환합니다 — 레이아웃 문서에 "비공개, 공개제한 건물은 위치값을 제공하지 않습니다"라고
 * 명시돼 있어서 실제로 나올 수 있는 케이스입니다.
 */
export function parseJusoLine(line: string): JusoRawRecord | null {
  if (!line) return null;
  const cols = line.split("|");
  if (cols.length < EXPECTED_COLUMN_COUNT) return null;

  // Number("")는 0이라 빈 칸이 (0, 0) 좌표로 통과하지 않도록 빈 문자열을 먼저 걸러야 함.
  if (cols[16].trim() === "" || cols[17].trim() === "") return null;
  const x = Number(cols[16]);
  const y = Number(cols[17]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;

  return {
    sigunguCode: cols[0],
    bjdCode: cols[2],
    sidoNm: cols[3],
    sigunguNm: cols[4],
    umdNm: cols[5],
    roadNm: cols[7],
    buildingMainNo: Number(cols[9]),
    buildingSubNo: Number(cols[10]),
    buildingNm: cols[11],
    x,
    y,
  };
}

/**
 * CP949로 인코딩된 위치정보요약DB 파일의 raw Buffer를 파싱합니다.
 * 파일 전체를 utf-8 문자열로 디코딩한 뒤 줄 단위로 나눕니다 — 세종(3.7MB) 같은 작은 파일이나
 * 테스트용으로는 적합하지만, 100MB 넘는 시도(예: 경기 140MB)를 그대로 메모리에 올리는 건
 * Cloud Functions 런타임 메모리 한도상 적합하지 않을 수 있어 운영 환경에서는 스트리밍 파싱이
 * 별도로 필요합니다(이 함수는 로컬 검증/소규모 파일용).
 */
export function parseJusoBuffer(buffer: Buffer): JusoRawRecord[] {
  const text = iconv.decode(buffer, "cp949");
  const lines = text.split(/\r\n|\n/);
  const records: JusoRawRecord[] = [];
  for (const line of lines) {
    const record = parseJusoLine(line);
    if (record) records.push(record);
  }
  return records;
}
