// 국토교통부 아파트 매매 실거래가 상세 자료 API(data.go.kr 15126468) 응답 1건(item)에 대응하는 타입.
// 필드명은 공공데이터포털 Swagger 응답 스키마(getRTMSDataSvcAptTradeDev_response)를 그대로 따릅니다.
export type RtmsItem = {
  aptNm: string; // 아파트명(자유텍스트)
  aptSeq: string; // 단지 고유 일련번호로 추정 — aptNm보다 안정적인 매칭 키 후보
  umdNm: string; // 법정동(읍면동)명
  jibun: string; // 지번
  excluUseAr: string; // 전용면적(㎡), 문자열
  buildYear: string; // 건축연도, 문자열
  dealYear: string;
  dealMonth: string;
  dealDay: string;
  dealAmount: string; // 거래금액(만원 단위), 콤마 포함 문자열
  floor: string;
  dealingGbn: string; // 거래유형(직거래/중개거래 등)
  cdealType: string; // 해제 여부(비어있지 않으면 해제된 거래)
  cdealDay: string; // 해제 사유 발생일
  roadNm: string; // 도로명(예: "중대로")
  roadNmSggCd: string; // 도로명 시군구코드
  roadNmBonbun: string; // 도로명 건물본번("00024")
  roadNmBubun: string; // 도로명 건물부번("00000")
};

export type RtmsParsedItem = {
  aptNm: string;
  aptSeq: string;
  umdNm: string;
  jibun: string;
  excluUseAr: number;
  buildYear: number | null;
  dealDate: string; // YYYY-MM-DD
  dealAmountWon: number; // 원 단위로 환산(만원 * 10000)
  floor: number | null;
  isCancelled: boolean;
  /** 도로명주소 연결 키 "시군구코드|도로명|본번|부번"(앞 0 제거) — 도로명이 없으면 "" */
  roadKey: string;
};
