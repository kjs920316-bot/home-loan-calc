import { ComplexSummary } from "../rtms/aggregate";
import { LatLng } from "./haversine";
import { tm5179ToWgs84 } from "./tm5179";

export type AddressBuildingRecord = {
  umdNm: string; // 읍면동명
  buildingNm: string; // 건물명
  location: LatLng;
};

/** juso.go.kr 위치정보요약DB 원본 행(필요한 컬럼만) -> AddressBuildingRecord 변환. */
export function toAddressBuildingRecord(raw: { umdNm: string; buildingNm: string; x: number; y: number }): AddressBuildingRecord {
  return { umdNm: raw.umdNm, buildingNm: raw.buildingNm, location: tm5179ToWgs84(raw.x, raw.y) };
}

/**
 * 실제 juso.go.kr + RTMS 강남구 데이터(2026-12-18)로 확인한 불일치 패턴들을 순서대로 제거합니다.
 * - 공백 차이: "래미안 강남" vs "래미안강남"
 * - juso 쪽에만 붙는 "아파트" 접미사: "도곡렉슬아파트" vs "도곡렉슬"
 * - RTMS 쪽에만 있는 괄호 설명(동 번호 범위 등): "현대8차(성수현대:91~95동)"
 * - RTMS 쪽 차수/단지 번호: "현대1차", "성원대치2단지" — juso는 옛날에 지어진 대단지를
 *   차수 구분 없이 "현대아파트" 하나로만 등록해둔 경우가 많아서, 차수를 제거하지 않으면 매칭 자체가
 *   불가능한 경우가 다수 있었음(압구정 현대/한양 전 차수가 이 케이스).
 * - (분당 실데이터로 추가 확인, 2026-12-18) 괄호가 **연속으로 두 개** 붙는 경우가 흔함:
 *   "까치마을(4단지)(롯데)", "느티마을(4단지)(공무원)" — 끝 괄호를 한 번만 지우면 괄호가 하나 남으므로
 *   더 이상 지울 괄호가 없을 때까지 반복 제거함.
 *
 * 주의: 이렇게 차수/단지 번호를 지우면 "현대1차"와 "현대8차"처럼 실제로는 다른 위치의 건물이
 * juso의 같은 대표 레코드 하나로 수렴해 동일한 좌표로 취급됩니다. 이 기능은 애초에
 * "정확한 건물 위치"가 아니라 "동네 단위 비교용 근사 거리"가 목적이라 받아들인 트레이드오프입니다
 * (plan 파일 참고) — 하지만 완전히 다른 두 단지를 같은 좌표로 합치는 거라 오차의 성격이 다르므로
 * 추후 실사용자 피드백이 있으면 재검토할 것.
 */
function stripTrailingParens(name: string): string {
  let result = name;
  let prev: string;
  do {
    prev = result;
    result = result.replace(/\([^)]*\)$/, "");
  } while (result !== prev);
  return result;
}

function normalizeName(name: string): string {
  return stripTrailingParens(name.replace(/\s+/g, ""))
    .replace(/아파트$/, "")
    .replace(/(\d+차|\d+단지)$/, "")
    .replace(/\d+$/, "");
}

export type MatchResult = {
  complex: ComplexSummary;
  building: AddressBuildingRecord | null;
};

/**
 * RTMS 단지 요약(ComplexSummary)을 위치정보요약DB 건물 레코드와 "읍면동명 + 정규화된 건물명"
 * 기준으로 1차 매칭합니다. RTMS 응답에는 10자리 법정동코드가 없고 읍면동명 텍스트만 있어서
 * 법정동코드 매칭 대신 이 방식을 씁니다. 매칭 안 된 건은 null로 남기고, 실패율을 따로 보고하세요
 * (2차 매칭 — 유사도 기반 등 — 은 실제 실패 사례를 보고 나서 설계하는 게 맞습니다).
 */
export function matchComplexesToBuildings(
  complexes: ComplexSummary[],
  buildings: AddressBuildingRecord[]
): MatchResult[] {
  const buildingIndex = new Map<string, AddressBuildingRecord>();
  for (const b of buildings) {
    const key = `${b.umdNm}|${normalizeName(b.buildingNm)}`;
    // 중복 키가 있으면 먼저 들어온 걸 우선(동일 단지의 여러 동 중 대표 1개로 취급).
    if (!buildingIndex.has(key)) buildingIndex.set(key, b);
  }

  return complexes.map((complex) => {
    const key = `${complex.umdNm}|${normalizeName(complex.aptNm)}`;
    return { complex, building: buildingIndex.get(key) ?? null };
  });
}

export function matchRate(results: MatchResult[]): { matched: number; total: number; ratio: number } {
  const matched = results.filter((r) => r.building !== null).length;
  const total = results.length;
  return { matched, total, ratio: total > 0 ? matched / total : 0 };
}
