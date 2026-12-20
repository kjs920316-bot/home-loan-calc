// NEIS Open API "학원교습소정보"(acaInsTiInfo) 응답 1건에 대응하는 타입.
// 전체 출력 필드 중 지역별 집계에 필요한 것만 추려서 씁니다.
export type AcademyItem = {
  // 행정구역명. 서울은 "강남구"처럼 구 단위지만 경기는 "성남시"처럼 시 단위로만 옴(2026-12-19 확인)
  // — 구 단위가 필요하면 roadAddress에서 파싱해야 함(aggregate.ts의 districtKeyFromAddress).
  admstZoneNm: string;
  acaAsnum: string; // 학원지정번호
  acaNm: string; // 학원명
  regSttusNm: string; // 등록상태명 — 실데이터상 전부 "개원"(운영중인 학원만 제공됨)
  realmScNm: string; // 분야명 — 예: "입시.검정 및 보습", "예능(대)"
  roadAddress: string; // 도로명주소(FA_RDNMA) — 예: "서울특별시 강남구 개포로82길 7"
  roadAddressDetail: string; // 도로명상세주소(FA_RDNDA) — 예: ", 3층 301호 (개포동, 삼성빌딩)"
};
