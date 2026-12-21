/**
 * 취득세율/LTV/DSR/스트레스DSR 전부 공식 출처로 검증했습니다:
 *  - 취득세: 법제처 Open API로 지방세법 원문 직접 조회(2026-11-19)
 *  - LTV(규제지역/다주택): 2026-12-09 재검증 결과 이전 버전("법제처 Open API로 은행업감독규정
 *    2026-09-29 개정본을 조회해 50%로 확인했다"는 주석)이 틀린 것으로 확인되어 정정함.
 *    금융위원회 공식 카드뉴스(fsc.go.kr, 2026-08-13 게시)·정책브리핑(korea.kr, 2026-08-14)을
 *    직접 열어본 결과 규제지역 LTV는 40%(비규제 70%)이고, 2025-09-07/10-15 대책 이후 2026년
 *    8월까지 이 수치가 바뀌었다는 공식 자료를 찾지 못함. "50%로 단일화"라는 보도는 날짜가
 *    불명확한 뉴스 요약 한 건뿐이라 신뢰하지 않음. 다주택자는 규제지역에서 신규 구입목적
 *    주담대 LTV 0%(2025-10-15 대책). 아래 getLtvPercent() 주석 참고.
 *  - DSR: 법제처 Open API로 은행업감독규정 원문 직접 조회(2026-11-19)
 *  - 스트레스 DSR 가산금리: 금융위원회 행정지도 공고 제2026-362호(2026-07-01 시행,
 *    2026-12-31까지 적용) — "수도권·규제지역 주담대 스트레스금리 3.0% 이상, 그 외
 *    1.5~3.0%(비수도권은 산출값의 50% 적용)"
 * 규제지역 목록(REGIONS)만 여전히 보도자료·뉴스 기반 근사치입니다 — 아래 주석 참고.
 */

export const DATA_AS_OF =
  "LTV: 금융위원회 공식 카드뉴스·정책브리핑(2026-08-13/14 게시분) 확인, 2026-12-09 재검증. " +
  "생애최초 LTV 지역별 차등(수도권·규제지역 70%/그 외 80%): 금융위 2025-06-27·2025-10-17 공식 해명 확인, 2026-12-21 재검증. " +
  "DSR: 은행업감독규정 별표6(법제처 Open API) 확인(2026-11-19). " +
  "스트레스DSR: 금융위원회 행정지도 공고 제2026-362호(2026-07-01 시행) 확인. " +
  "지방교육세: 지방세법 제151조 기준 산출값(2026-12-16, 조문 원문 미대조). " +
  "방공제: 주택임대차보호법 시행령 제10조(2026-12-16 재확인). " +
  "규제지역 시군구 세부 목록은 여전히 보도자료·뉴스 기반 근사치.";

export type Province = {
  code: string;
  name: string;
};

export type RegionOption = {
  code: string;
  name: string;
  regulated: boolean;
  /** 금융위 2025-10-14 대책의 "수도권·규제지역" 추가 규제(주담대 가격구간별 한도 차등)가 적용되는 권역인지 */
  metro: boolean;
  /** 이 지역이 속한 시/도 코드 (주소 선택 UI의 1단계) */
  provinceCode: string;
};

export const PROVINCES: Province[] = [
  { code: "seoul", name: "서울특별시" },
  { code: "gyeonggi", name: "경기도" },
  { code: "incheon", name: "인천광역시" },
  { code: "busan", name: "부산광역시" },
  { code: "daegu", name: "대구광역시" },
  { code: "gwangju", name: "광주광역시" },
  { code: "daejeon", name: "대전광역시" },
  { code: "ulsan", name: "울산광역시" },
  { code: "sejong", name: "세종특별자치시" },
  { code: "gangwon", name: "강원특별자치도" },
  { code: "chungbuk", name: "충청북도" },
  { code: "chungnam", name: "충청남도" },
  { code: "jeonbuk", name: "전북특별자치도" },
  { code: "jeonnam", name: "전라남도" },
  { code: "gyeongbuk", name: "경상북도" },
  { code: "gyeongnam", name: "경상남도" },
  { code: "jeju", name: "제주특별자치도" },
];

/**
 * 시/군/구 단위 규제지역 목록. 확인된 사실(2026-11-19 기준, 언론보도·정책브리핑으로 교차 확인,
 * 국토교통부 공식 고시 원문 자체는 구조화된 형태로 못 찾음 — 상세 내용은 SPEC.md 참고):
 *  - 2025-10-15 대책: 서울 25개 구 전역 + 경기 12곳이 조정대상지역·투기과열지구·토지거래허가구역
 *    으로 신규 지정 (2025-10-16/20 시행). 경기 12곳: 과천시, 광명시, 성남시(분당·수정·중원구),
 *    수원시(영통·장안·팔달구), 안양시(동안구), 용인시(수지구), 의왕시, 하남시
 *  - 2026-07-01: 화성시(동탄구), 용인시(기흥구), 구리시 추가 지정
 *  - 세종: 2022-11-10 국토교통부 발표로 해제(정책브리핑 newsId=148908107). 2026-12-21 국토부 실거래가 시스템의
 *    규제지역 정보(서울 전역 + 경기 15곳)와 이 목록이 같은 것을 확인
 *  - 서울/경기 외 지역은 규제지역으로 지정된 사례를 찾지 못해 전부 비규제로 둡니다.
 *  - "일부 시는 시 전체, 일부 시는 특정 구만" 지정되어 있어 구 단위까지 표시가 필요한 곳만
 *    세분화하고, 나머지 시/도는 시/도 단위 그대로 둡니다(그 안에서 지역이 갈리는 사례가
 *    확인되지 않았기 때문).
 *  - 매일 자동으로 금융위/국토부 새 발표를 체크하는 루틴을 돌리고 있지만, 이 목록 자체를
 *    자동으로 갱신하진 않습니다 — 변경이 감지되면 사람이 이 파일을 직접 고쳐야 합니다.
 */
export const REGIONS: RegionOption[] = [
  // 서울특별시 — 25개 자치구 전역 규제지역 (2025-10-15 지정)
  { code: "seoul-gangnam", name: "서울 강남구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-seocho", name: "서울 서초구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-songpa", name: "서울 송파구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-yongsan", name: "서울 용산구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-gangdong", name: "서울 강동구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-gangbuk", name: "서울 강북구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-gangseo", name: "서울 강서구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-gwanak", name: "서울 관악구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-gwangjin", name: "서울 광진구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-guro", name: "서울 구로구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-geumcheon", name: "서울 금천구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-nowon", name: "서울 노원구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-dobong", name: "서울 도봉구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-dongdaemun", name: "서울 동대문구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-dongjak", name: "서울 동작구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-mapo", name: "서울 마포구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-seodaemun", name: "서울 서대문구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-seongdong", name: "서울 성동구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-seongbuk", name: "서울 성북구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-yangcheon", name: "서울 양천구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-yeongdeungpo", name: "서울 영등포구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-eunpyeong", name: "서울 은평구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-jongno", name: "서울 종로구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-jung", name: "서울 중구", regulated: true, metro: true, provinceCode: "seoul" },
  { code: "seoul-jungnang", name: "서울 중랑구", regulated: true, metro: true, provinceCode: "seoul" },

  // 경기도 — 규제지역으로 지정된 곳만 구 단위까지 세분화, 나머지는 "그 외 경기도 지역" 하나로 묶음
  { code: "gyeonggi-gwacheon", name: "과천시", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-gwangmyeong", name: "광명시", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-seongnam-bundang", name: "성남시 분당구", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-seongnam-sujeong", name: "성남시 수정구", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-seongnam-jungwon", name: "성남시 중원구", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-suwon-yeongtong", name: "수원시 영통구", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-suwon-jangan", name: "수원시 장안구", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-suwon-paldal", name: "수원시 팔달구", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-anyang-dongan", name: "안양시 동안구", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-yongin-suji", name: "용인시 수지구", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-yongin-giheung", name: "용인시 기흥구", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-uiwang", name: "의왕시", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-hanam", name: "하남시", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-hwaseong-dongtan", name: "화성시 동탄구", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-guri", name: "구리시", regulated: true, metro: true, provinceCode: "gyeonggi" },
  { code: "gyeonggi-other", name: "그 외 경기도 지역", regulated: false, metro: true, provinceCode: "gyeonggi" },

  // 서울/경기 외 — 규제지역 지정 사례를 찾지 못해 시/도 단위 그대로 비규제로 둠
  { code: "incheon", name: "인천광역시", regulated: false, metro: true, provinceCode: "incheon" },
  { code: "busan", name: "부산광역시", regulated: false, metro: false, provinceCode: "busan" },
  { code: "daegu", name: "대구광역시", regulated: false, metro: false, provinceCode: "daegu" },
  { code: "gwangju", name: "광주광역시", regulated: false, metro: false, provinceCode: "gwangju" },
  { code: "daejeon", name: "대전광역시", regulated: false, metro: false, provinceCode: "daejeon" },
  { code: "ulsan", name: "울산광역시", regulated: false, metro: false, provinceCode: "ulsan" },
  { code: "sejong", name: "세종특별자치시", regulated: false, metro: false, provinceCode: "sejong" },
  { code: "gangwon", name: "강원특별자치도", regulated: false, metro: false, provinceCode: "gangwon" },
  { code: "chungbuk", name: "충청북도", regulated: false, metro: false, provinceCode: "chungbuk" },
  { code: "chungnam", name: "충청남도", regulated: false, metro: false, provinceCode: "chungnam" },
  { code: "jeonbuk", name: "전북특별자치도", regulated: false, metro: false, provinceCode: "jeonbuk" },
  { code: "jeonnam", name: "전라남도", regulated: false, metro: false, provinceCode: "jeonnam" },
  { code: "gyeongbuk", name: "경상북도", regulated: false, metro: false, provinceCode: "gyeongbuk" },
  { code: "gyeongnam", name: "경상남도", regulated: false, metro: false, provinceCode: "gyeongnam" },
  { code: "jeju", name: "제주특별자치도", regulated: false, metro: false, provinceCode: "jeju" },
];

export function getRegion(regionCode: string): RegionOption {
  return REGIONS.find((r) => r.code === regionCode) ?? REGIONS[0];
}

export function getRegionsByProvince(provinceCode: string): RegionOption[] {
  return REGIONS.filter((r) => r.provinceCode === provinceCode);
}

/**
 * 규제지역으로 묶이면 실제로 무엇이 달라지는지에 대한 설명. 직접 확인한
 * 조문/보도자료 내용을 그대로 요약한 것이라 출처가 각 규정값 주석과 같습니다.
 */
export const REGULATED_AREA_EXPLANATION: string[] = [
  "LTV(주택담보대출 한도)가 70%에서 40%로 낮아져요.",
  "다주택자가 규제지역에서 추가로 집을 사는 경우 취득세도 더 높게(중과) 부과돼요.",
  "아래는 비규제지역이어도 수도권(서울·경기·인천)이면 똑같이 적용돼요: ① DSR 계산 때 더하는 스트레스 금리 3.0%p(지방은 1.5%p) ② 집값별 대출 상한(15억 이하 6억, 15~25억 4억, 25억 초과 2억) ③ 다주택자 신규 주담대 불가(LTV 0%) ④ 생애최초 LTV 70%(지방은 80%).",
];

/** 대출 규제 판단에 쓰는 지역 속성 */
type LoanArea = Pick<RegionOption, "regulated" | "metro">;

/**
 * 가계대출 대책의 "수도권·규제지역" = 수도권(서울·경기·인천) **또는** 규제지역. 비규제인 인천·경기도 해당한다.
 * 이전 버전은 규제지역에만 적용해 비규제 수도권의 한도를 실제보다 높게 보여줬음(2026-12-21 정정). 근거(원문 확인):
 *  - 스트레스 금리: 금융위 카드뉴스 cnId=2914 "규제지역과 비규제지역의 수도권은 현행 하한 1.5%에서 3.0%"
 *  - 다주택 LTV: 금융위 2026-06-30 보도자료(no010101/87222) "수도권 內 주택구입시 규제지역 여부와 무관하게 LTV 0%"
 *  - 생애최초 LTV 70%·구입목적 한도(6억, 이후 가격별 6/4/2억): 금융위 2025-06-27(no010101/84824), cnId=2914
 * 일반 LTV(40%/70%)와 취득세 중과는 규제지역 여부로만 갈린다.
 */
export function isLoanRestrictedArea(r: LoanArea): boolean {
  return r.metro || r.regulated;
}

type HousingStatusLike = "none" | "one" | "multiple";

/**
 * 출처: 금융위원회 2025-09-07·2025-10-15 대책 + 공식 카드뉴스(fsc.go.kr, 2026-08-13 게시)·
 * 정책브리핑(korea.kr, 2026-08-14 게시) 교차 확인(2026-12-09). 2026년 8월 공식 자료까지
 * 수치 변경이 없었음을 확인했고, 그 이후 추가 개정 여부는 확인하지 못함.
 *
 * - 무주택/1주택(처분조건부, 일반): 비규제 70%, 규제지역 40%
 *   (2025-09-07 대책: 규제지역 LTV 상한 50%→40%. 2025-10-15 대책으로 서울 전역 등에 확대 적용)
 * - 주택보유세대가 추가 주택 구입(다주택): 수도권·규제지역 0%(신규 주담대 불가), 그 외 60%
 *   (2025-10-15 대책: "기존 주택을 처분하지 않고 추가 취득하는 다주택자는 수도권·규제지역에서
 *   주택구입 목적 주담대 취급이 제한되어 LTV 0%". 비규제지역 60%는 이전에 확인한 은행업감독규정
 *   별표6 제5장 5호 수치를 그대로 유지 — 이 부분은 2026-12-09에 재검증하지 않았음)
 *
 * 정정 이력: 이전 버전은 "법제처 Open API로 은행업감독규정 2026-09-29 개정본을 직접 조회해
 * 규제지역 50%/다주택 30%로 확인했다"고 적어뒀으나, 2026-12-09 사용자 제보(경쟁 앱이 규제지역
 * LTV 40%로 표시)로 재조사한 결과 그런 개정이나 50%로의 완화를 뒷받침하는 공식 자료를 전혀
 * 찾지 못했습니다. 반대로 2026-08 공식 카드뉴스는 일관되게 40%/70%를 제시하고 있어, 이전 주석의
 * "조문 직접 조회" 근거는 실제로 확인되지 않았던 것(착오 또는 잘못된 기억)으로 판단해 40%/0%로
 * 정정합니다. 은행업감독규정 별표6 조문 원문은 이번에도 직접 확인하지 못했으므로, 다음에 다시
 * 점검할 때는 news/카드뉴스가 아니라 law.go.kr에서 별표6 원문을 직접 열어보는 걸 최우선으로.
 */
export function getLtvPercent(housingStatus: HousingStatusLike, area: LoanArea, firstTimeBuyer = false): number {
  if (housingStatus === "none" && firstTimeBuyer) return getFirstTimeBuyerLtvPercent(area);
  if (housingStatus === "multiple") return isLoanRestrictedArea(area) ? 0 : 0.6;
  return area.regulated ? 0.4 : 0.7;
}

/**
 * 2026-12-16 재검증. 이전 버전은 "은행업감독규정 별표6 조문 원문(법제처 Open API 2026-11-22
 * 조회)에는 지역 구분이 없다"는 이유로 규제지역/비규제지역 동일하게 80%를 적용했으나, 이번에
 * 다시 찾아보니 그 판단을 뒤집을 공식 근거가 충분함:
 *  - 금융위원회 2025-06-27 "가계부채 관리 강화 방안": 수도권·규제지역 생애최초 LTV를
 *    80%→70%로 인하(6개월 내 전입의무 부과), 디딤돌·보금자리론 등 정책대출도 동일 적용.
 *  - 2025-10-15 대책으로 일반 무주택자 규제지역 LTV가 70%→40%로 더 낮아졌을 때, 국토부·금융위가
 *    2025-10-17 공식 해명에서 "생애최초는 70% 그대로 유지"라고 재확인(일반 차주와 다르게
 *    예외 취급한다는 점을 정부가 직접 밝힘). 즉 규제지역 생애최초는 70%가 계속 현재 기준.
 *  - 비규제지역은 위 대책들이 손대지 않아 조문 원문 그대로 80%가 맞음.
 * 별표6 조문 자체가 문언상 지역 구분 없이 "80% 이내"라고 되어 있는 것은, 일반 LTV 규제와
 * 마찬가지로 금융위 대책·행정지도가 별표6 조문을 직접 고치지 않고 그 위에 지역별 상한을
 * 추가로 얹는 방식(스트레스DSR 가산금리와 동일한 구조)이라서 그런 것으로 판단함. 따라서
 * "조문 원문 우선" 원칙은 유지하되, 조문이 다루지 않는 지역별 차등은 대책·행정지도를 반영해야
 * 한다는 쪽으로 정정.
 */
/**
 * 생애최초 특례(LTV+취득세) 조문을 법제처 Open API로 직접 조회해 확인한 날짜. 조문 자체는
 * 수시로 개정될 수 있으므로, 이 날짜 이후 법령이 바뀌었다면 아래 수치들도 다시 확인해야 함.
 * QuestionFlow의 안내 문구와 ResultView의 출처 표기가 모두 이 상수를 같이 참조하도록 해서,
 * 날짜를 한 곳만 고치면 전체 화면에 일관되게 반영되게 함.
 */
export const FIRST_TIME_BUYER_RULES_CONFIRMED_DATE = "2026-11-22";
export const FIRST_TIME_BUYER_LTV_REGION_SPLIT_CONFIRMED_DATE = "2026-12-21";

export const FIRST_TIME_BUYER_LTV_PERCENT_RESTRICTED = 0.7; // 수도권·규제지역
export const FIRST_TIME_BUYER_LTV_PERCENT_OTHER = 0.8; // 비규제 지방
export const FIRST_TIME_BUYER_LOAN_CAP_WON = 600_000_000; // 6억원
export function getFirstTimeBuyerLtvPercent(area: LoanArea): number {
  return isLoanRestrictedArea(area) ? FIRST_TIME_BUYER_LTV_PERCENT_RESTRICTED : FIRST_TIME_BUYER_LTV_PERCENT_OTHER;
}
export const FIRST_TIME_BUYER_LTV_SOURCE =
  `은행업감독규정 별표6 제2장 2호바목(2)(법제처 Open API ${FIRST_TIME_BUYER_RULES_CONFIRMED_DATE} 조회, 2026-09-29 ` +
  `개정본) 기준 80% + 금융위원회 2025-06-27 가계부채 관리 강화 방안·2025-10-17 공식 해명(${FIRST_TIME_BUYER_LTV_REGION_SPLIT_CONFIRMED_DATE} ` +
  "재검증)에 따른 수도권·규제지역 70% 하향 적용";
export const FIRST_TIME_BUYER_LTV_CAVEAT =
  "실제 적용 비율은 은행·정책대출 상품마다 다를 수 있어요. 디딤돌대출 등은 규제지역에서도 " +
  "70%를 그대로 유지하지만, 일부 상품은 더 낮게 적용될 수 있으니 대출받을 은행에서 꼭 확인해주세요.";

/**
 * 출처: 은행업감독규정 별표6 제4장 4호가목 — "은행은 총대출액이 1억원을 초과하는 차주에 대해
 * 가계대출을 취급하는 경우, 총부채원리금상환비율이 40%를 초과하지 않는 범위 내에서 취급해야
 * 한다." 법제처 Open API로 2026-11-19 확인(행정규칙 발령일자 2026-09-29, 시행일자 2026-10-02).
 * TODO: 총대출액 1억원 이하인 차주에게는 이 40% 상한이 엄격히 적용되지 않을 수 있음 — 소액
 * 대출 시나리오는 현재 모델에 반영 안 함(대부분의 주택 매수 시나리오는 1억 초과라 영향 적음).
 */
export const DSR_RATE_BANK = 0.4;

/**
 * 출처: 금융위원회 행정지도 공고 제2026-362호 "스트레스 DSR 3단계 행정지도 변경시행 예고"
 * (의견제출 2026-06-18~28, 시행 2026-07-01, 2026-12-31까지 적용) — better.fsc.go.kr에서
 * 2026-11-19 직접 확인.
 * "수도권·규제지역 주택담보대출(오피스텔 포함)은 스트레스 금리 3.0% 이상, 그 밖의 대출은
 * 1.5% 이상 3.0% 이하 범위에서 적용하며, 수도권·규제지역 외 주택담보대출은 산출된
 * 스트레스 금리의 50%를 적용한다."
 * 스트레스 금리 자체는 매년 6월·12월 "과거 5년 최고금리와 현재금리 차이"로 재산정되는
 * 변동값이라 고정 숫자가 공고에 없습니다. 비수도권은 산출값의 50%(즉 1.5%보다 낮을 수 있음,
 * 예: 과거 산정 사례 0.75%)라서, 여기서 쓰는 고정 1.5%는 비수도권에는 다소 보수적인(낮게
 * 잡아 대출 가능액을 과소평가하는 안전한 방향) 상한값입니다.
 */
export function getStressDsrAddonPercent(area: LoanArea): number {
  return isLoanRestrictedArea(area) ? 3.0 : 1.5;
}

export const DEFAULT_INTEREST_RATE_PERCENT = 4.5;

/**
 * 시중 평균 주담대 금리 — 유료 리포트의 월 상환액·DSR 한도 계산에 쓴다.
 * 출처: 한국은행 ECOS 121Y006 "예금은행 대출금리(신규취급액 기준)" 주택담보대출(BECBLA0302), 2026-12-21 확인
 * (8월 4.66 → 9월 4.88 → 10월 4.98). 매달 25일쯤 다음 달 값이 나오므로 그때 고칠 것.
 */
export const MARKET_MORTGAGE_RATE = { percent: 4.98, monthLabel: "2026년 10월" };
export const DEFAULT_LOAN_YEARS = 30;

/**
 * 출처: 금융위원회 2025-10-14 보도자료 "주택가격 수준에 따른 주담대 여신한도 차등화"
 * (2025-10-16 시행). 수도권·규제지역에서 구입목적 주담대 최대한도를 시가 구간별로 차등:
 * 시가 15억 이하 6억 / 15~25억 4억 / 25억 초과 2억.
 * 수도권 전체(비규제 인천·경기 포함)와 규제지역에 적용. 가격 구간(15억/25억)은 "대출 포함 전체 매수가"를 기준으로 근사 적용.
 */
const RESTRICTED_AREA_PRICE_TIER_LOW_WON = 1_500_000_000; // 15억원
const RESTRICTED_AREA_PRICE_TIER_HIGH_WON = 2_500_000_000; // 25억원
const RESTRICTED_AREA_CAP_BELOW_15EOK = 600_000_000; // 6억원
const RESTRICTED_AREA_CAP_15_TO_25EOK = 400_000_000; // 4억원
const RESTRICTED_AREA_CAP_ABOVE_25EOK = 200_000_000; // 2억원

export function getRegionCapWon(regionCode: string, estimatedPriceWon: number): number | null {
  const region = getRegion(regionCode);
  if (!isLoanRestrictedArea(region)) return null;

  if (estimatedPriceWon <= RESTRICTED_AREA_PRICE_TIER_LOW_WON) return RESTRICTED_AREA_CAP_BELOW_15EOK;
  if (estimatedPriceWon <= RESTRICTED_AREA_PRICE_TIER_HIGH_WON) return RESTRICTED_AREA_CAP_15_TO_25EOK;
  return RESTRICTED_AREA_CAP_ABOVE_25EOK;
}

/**
 * 방공제(소액임차인 최우선변제금 차감): 은행이 주담대 LTV 한도를 잡을 때, 나중에 소액임차인이
 * 생겨 선순위로 최우선변제를 받아갈 수 있는 금액만큼을 담보가치에서 미리 빼고 대출해주는 관행.
 * 모기지신용보험(MCI)·모기지신용보증(MCG)에 가입하면 은행이 이 리스크를 보증기관에 넘기므로
 * 차감하지 않음.
 *
 * 금액 출처: 주택임대차보호법 시행령 제10조(최우선변제를 받을 보증금 중 일정액의 범위) —
 * 2023-02-21 개정 이후 현재까지 적용 중인 구간(2026-12-16 재확인 시점까지 추가 개정 확인 안 됨):
 *  - 서울특별시: 5,500만원
 *  - 「수도권정비계획법」과밀억제권역(서울 제외)·세종특별자치시·용인시·화성시·김포시: 4,800만원
 *  - 광역시(과밀억제권역 포함 지역·군 지역 제외)·안산시·광주시·파주시·이천시·평택시: 2,800만원
 *  - 그 밖의 지역: 2,500만원
 *
 * 이 앱의 REGIONS 목록은 시/군/구 단위까지만 과밀억제권역 여부를 세분화하지 않으므로, 아래
 * 매핑은 근사치입니다 — 특히 "그 외 경기도 지역"(고양·부천·군포·시흥·의정부 등 과밀억제권역과
 * 이천·평택 등 비과밀억제권역이 섞여 있음)과 인천은 안전한 방향(한도를 낮게, 즉 방공제를 더 많이
 * 떼는 방향)으로 과밀억제권역 구간(4,800만원)을 기본값으로 둡니다.
 */
export const BANGONGJE_SOURCE = "주택임대차보호법 시행령 제10조 (2023-02-21 개정 구간, 2026-12-16 재확인)";

const BANGONGJE_SEOUL_WON = 55_000_000;
const BANGONGJE_OVERCONCENTRATED_WON = 48_000_000;
const BANGONGJE_METRO_CITY_WON = 28_000_000;
const BANGONGJE_OTHER_WON = 25_000_000;

const BANGONGJE_OVERCONCENTRATED_REGION_CODES = new Set([
  "gyeonggi-gwacheon",
  "gyeonggi-gwangmyeong",
  "gyeonggi-seongnam-bundang",
  "gyeonggi-seongnam-sujeong",
  "gyeonggi-seongnam-jungwon",
  "gyeonggi-suwon-yeongtong",
  "gyeonggi-suwon-jangan",
  "gyeonggi-suwon-paldal",
  "gyeonggi-anyang-dongan",
  "gyeonggi-yongin-suji",
  "gyeonggi-yongin-giheung",
  "gyeonggi-uiwang",
  "gyeonggi-hanam",
  "gyeonggi-hwaseong-dongtan",
  "gyeonggi-guri",
  "gyeonggi-other", // 근사치: 과밀억제권역 쪽이 더 많이 섞여 있어 안전한 방향으로 선택
  "incheon",
  "sejong",
]);

const BANGONGJE_METRO_CITY_REGION_CODES = new Set(["busan", "daegu", "gwangju", "daejeon", "ulsan"]);

export function getBangongjeWon(regionCode: string): number {
  const region = getRegion(regionCode);
  if (region.provinceCode === "seoul") return BANGONGJE_SEOUL_WON;
  if (BANGONGJE_OVERCONCENTRATED_REGION_CODES.has(regionCode)) return BANGONGJE_OVERCONCENTRATED_WON;
  if (BANGONGJE_METRO_CITY_REGION_CODES.has(regionCode)) return BANGONGJE_METRO_CITY_WON;
  return BANGONGJE_OTHER_WON;
}

/**
 * 출처: 지방세법 제11조(부동산 취득의 세율), 제13조의2(법인의 주택 취득 등 중과), 제6조제19호(중과기준세율 정의)
 * 법제처 Open API(law.go.kr/DRF)로 2026-11-19 직접 조회해 확인한 현행 조문 기준입니다.
 * 조문시행일자: 2026-01-01
 */
export const ACQUISITION_TAX_SOURCE =
  "지방세법 제11조·제13조의2 (법제처 국가법령정보 Open API 확인, 조문시행일자 2026-01-01) + " +
  "제151조 지방교육세(2026-12-16 추가 반영, 농어촌특별세는 전용면적 미반영으로 제외)";

// 중과기준세율(지방세법 제6조제19호): 1천분의 20 = 2%
const HEAVY_TAX_BASE_RATE = 0.02;
// 제11조제1항제7호나목(농지 외의 것) 표준세율: 1천분의 40 = 4% — 제13조의2 중과세율 산정 기준
const STANDARD_NON_RESIDENTIAL_RATE = 0.04;
// 유상취득 주택의 일반 표준세율 산정 구간(지방세법 제11조제1항제8호)
const BRACKET_LOW_WON = 600_000_000; // 6억원
const BRACKET_HIGH_WON = 900_000_000; // 9억원

/** 무주택/1주택(일시적 2주택 포함) 기준 유상취득 주택 취득세율. 6억 이하 1%, 9억 초과 3%, 그 사이는 비례식. */
function getBaseAcquisitionTaxRate(priceWon: number): number {
  if (priceWon <= 0) return 0.01;
  if (priceWon <= BRACKET_LOW_WON) return 0.01;
  if (priceWon > BRACKET_HIGH_WON) return 0.03;
  // (해당 주택의 취득당시가액 × 2 / 3억원 − 3) × 1/100
  const rate = ((priceWon / 300_000_000) * 2 - 3) / 100;
  return Math.max(0.01, Math.min(0.03, rate));
}

/**
 * 다주택자 취득세율.
 * TODO: 현재 UI는 정확한 보유 주택 수(2주택/3주택/4주택 이상)를 구분하지 않아 근사치를 적용합니다.
 * 지방세법 제13조의2제1항: 조정대상지역 2주택·비규제지역 3주택 = 표준세율(4%)+중과기준세율×200%(8%),
 * 조정대상지역 3주택↑·비규제지역 4주택↑ = 표준세율(4%)+중과기준세율×400%(12%).
 * 보유 주택 수를 모르니, 규제지역은 더 높은 구간(12%)을, 비규제지역은 낮은 구간(8%)을
 * 기본값으로 둡니다 — 매수 가능가를 과대평가하지 않는 방향(세율을 더 높게 보는 쪽)입니다.
 */
const MULTI_HOUSE_NON_REGULATED_RATE = STANDARD_NON_RESIDENTIAL_RATE + HEAVY_TAX_BASE_RATE * 2; // 4% + 2%×2 = 8%
const MULTI_HOUSE_REGULATED_RATE = STANDARD_NON_RESIDENTIAL_RATE + HEAVY_TAX_BASE_RATE * 4; // 4% + 2%×4 = 12%

export function getAcquisitionTaxRate(
  housingStatus: HousingStatusLike,
  priceWon: number,
  regulated: boolean
): number {
  if (housingStatus === "multiple") return regulated ? MULTI_HOUSE_REGULATED_RATE : MULTI_HOUSE_NON_REGULATED_RATE;
  return getBaseAcquisitionTaxRate(priceWon);
}

/**
 * 출처: 지방세법 제151조(지방교육세 과세표준과 세율) 제1항제1호 — 법제처 Open API로 재확인하지
 * 않고, 공개된 여러 세무·부동산 자료(과세관청 안내자료·법령 해설 위키 등)가 일관되게 제시하는
 * 산출 결과값으로 반영함(2026-12-16). 공식 조문 원문(law.go.kr 제151조)은 아직 직접 열어보지
 * 못했으므로, 다음에 다시 점검할 때는 법제처 Open API로 제151조 원문부터 확인할 것.
 *  - 일반 유상취득 주택(취득세 1~3% 구간): 지방교육세 = 취득세율 × 10% (예: 1%→0.1%, 3%→0.3%)
 *  - 다주택자 중과(취득세 8%/12% 구간): 지방교육세는 "표준세율(4%) − 중과기준세율(2%)"를
 *    기준으로 산출돼 중과 배수와 무관하게 8%/12% 두 구간 모두 동일하게 0.4%.
 * 농어촌특별세(전용 85㎡ 초과 주택에 추가 부과, 일반 0.2%/다주택 중과 0.6~1.0%)는 이 앱이
 * 전용면적을 입력받지 않아 금액에 반영하지 않음 — 결과 화면에 안내 문구로만 고지.
 */
const GENERAL_LOCAL_EDU_TAX_MULTIPLIER = 0.1; // 일반 1~3% 구간: 취득세율의 10%
const MULTI_HOUSE_LOCAL_EDU_TAX_RATE = 0.004; // 다주택 중과(8%/12%) 구간: 고정 0.4%

export function getLocalEduTaxRate(housingStatus: HousingStatusLike, priceWon: number): number {
  if (housingStatus === "multiple") return MULTI_HOUSE_LOCAL_EDU_TAX_RATE;
  return getBaseAcquisitionTaxRate(priceWon) * GENERAL_LOCAL_EDU_TAX_MULTIPLIER;
}

export const LOCAL_EDU_TAX_CAVEAT =
  "전용면적 85㎡ 초과 주택은 농어촌특별세가 추가로 붙어요(일반 0.2%, 다주택 중과 0.6~1.0%). " +
  "이 계산에는 전용면적을 반영하지 않아 포함되지 않았어요.";

/**
 * 출처: 지방세특례제한법 제36조의3(생애최초 주택 구입에 대한 취득세 감면) — 법제처 Open API로
 * 2026-11-22 직접 조회한 현행 조문(법령일련번호 286607, 시행일자 2026-06-02) 원문 기준.
 * 요건: 취득일 현재 본인+배우자 모두 주택 소유 사실 없음, 거주목적 유상거래(부담부증여 제외),
 * 취득당시가액 12억원 이하, 취득자가 미성년자가 아닐 것. 소득 요건은 없음(제36조의2 신혼부부
 * 감면과 달리 소득 상한 조항이 없음).
 * 감면액(조문 제1항):
 *  1호 — 전용 60㎡ 이하 소형 공동주택(아파트 제외)·도시형생활주택·다가구 특정호, 또는
 *        인구감소지역 소재 주택: 산출세액 300만원 이하면 면제, 초과하면 300만원 공제
 *  2호 — 그 외 주택(대부분의 아파트 포함): 산출세액 200만원 이하면 면제, 초과하면 200만원 공제
 * 2인 이상 공동취득 시 총 감면액 한도는 동일(300만/200만). 3년 이내 매각·증여·임대전환 시
 * 추징된다는 조항(제4항)이 있으나 이 계산기는 반영하지 않음(1회성 추정이라 가정).
 *
 * 이 앱은 전용면적·주택유형(아파트 여부)·인구감소지역 여부를 입력받지 않으므로, 가장 흔한
 * 케이스(일반 아파트 등)에 해당하는 2호(200만원 공제)를 기본으로 적용한다. 실제로 60㎡ 이하
 * 다가구·연립주택이거나 인구감소지역 소재라면 300만원까지 공제될 수 있다는 점을 결과 화면에
 * 안내한다.
 */
export const FIRST_TIME_BUYER_TAX_RELIEF_CAP_WON = 2_000_000; // 2호(일반 주택) 기준
export const FIRST_TIME_BUYER_TAX_PRICE_LIMIT_WON = 1_200_000_000; // 12억원
export const FIRST_TIME_BUYER_TAX_SOURCE =
  `지방세특례제한법 제36조의3 (법제처 국가법령정보 Open API ${FIRST_TIME_BUYER_RULES_CONFIRMED_DATE} 조회, 시행일자 2026-06-02)`;
export const FIRST_TIME_BUYER_TAX_CAVEAT =
  "전용 60㎡ 이하 소형 다가구·연립주택이거나 인구감소지역 소재 주택이면 최대 300만원까지 " +
  "감면될 수 있어요(일반 아파트 등은 200만원 기준으로 계산했어요). 3년 이내 매각·증여·임대 " +
  "전환 시 감면된 세액이 추징될 수 있어요.";

/**
 * QuestionFlow의 생애최초 서브질문 아래 짧은 안내 문구에서 쓰는 요약 캡션. 숫자는 위
 * 상수(FIRST_TIME_BUYER_LTV_PERCENT 등)에서 직접 가져다 쓰고, 여기서는 "언제 기준 조문인지"와
 * "달라질 수 있다"는 점만 간단히 덧붙인다 — 세부 출처·예외 조건은 결과 화면에 이미 있으므로
 * 중복 기재하지 않는다.
 */
export const FIRST_TIME_BUYER_HINT_CAVEAT =
  `${FIRST_TIME_BUYER_RULES_CONFIRMED_DATE} 확인한 법령 조문 기준이며, 법령 개정 시점이나 ` +
  "은행별 내규, 주택 유형·지역에 따라 실제 적용은 달라질 수 있어요. 자세한 내용은 결과 화면에서 확인하세요.";

export function getFirstTimeBuyerTaxReliefWon(priceWon: number, baseTaxWon: number): number {
  if (priceWon <= 0 || priceWon > FIRST_TIME_BUYER_TAX_PRICE_LIMIT_WON) return 0;
  return Math.min(Math.max(0, baseTaxWon), FIRST_TIME_BUYER_TAX_RELIEF_CAP_WON);
}

/**
 * 출처: 공인중개사법 시행규칙 [별표 1] 주택 중개보수 상한요율(제20조제1항 관련, 매매ㆍ교환 기준).
 * 법제처 Open API(law.go.kr/DRF)로 2026-11-19 확인(시행일자 2026-08-28, 국토교통부령).
 * "상한요율"이라 실제로는 중개사와 협의해 더 낮게 정해지기도 하지만, 과소추정보다 과대추정이
 * 안전하다고 보고 상한요율을 그대로 적용합니다. 지자체 조례로 소폭 다를 수 있어 TODO 유지.
 */
function getBrokerageFeeRate(priceWon: number): number {
  if (priceWon < 50_000_000) return 0.006;
  if (priceWon < 200_000_000) return 0.005;
  if (priceWon < 900_000_000) return 0.004;
  if (priceWon < 1_200_000_000) return 0.005;
  if (priceWon < 1_500_000_000) return 0.006;
  return 0.007;
}

function getBrokerageFeeCapWon(priceWon: number): number | null {
  if (priceWon < 50_000_000) return 250_000;
  if (priceWon < 200_000_000) return 800_000;
  return null; // 2억 이상 구간은 한도액 없이 상한요율만 적용
}

export function getBrokerageFeeWon(priceWon: number): number {
  if (priceWon <= 0) return 0;
  const raw = priceWon * getBrokerageFeeRate(priceWon);
  const cap = getBrokerageFeeCapWon(priceWon);
  return cap !== null ? Math.min(raw, cap) : raw;
}

/**
 * TODO: 공식 고정 수치가 아닙니다. 이사비·법무사 등기비·국민주택채권 매입(할인)·인지세 등은
 * 평수·지역·가액·이사 거리에 따라 천차만별이라 우선 보수적인 추정 상수를 씁니다.
 * 실제 견적과는 차이가 날 수 있다는 점을 결과 화면에 반드시 같이 안내해야 합니다.
 */
export const ESTIMATED_MOVING_COST_WON = 1_500_000;
export const ESTIMATED_MISC_COST_WON = 1_000_000; // 법무사 보수, 국민주택채권, 인지세 등 합산 추정

/**
 * 출처: 한국주택금융공사(HF) 공식 홈페이지 "일반전세자금보증" 상품 안내
 * (hf.go.kr/ko/sub02/sub02_01_02.do, 2026-11-19 직접 확인).
 *
 * - 자격: 본인+배우자 합산 주택보유수 1주택 이내(다주택자는 대상 자체가 아님).
 *   임차보증금이 수도권(서울·경기·인천) 7억원 이하, 그 외 지역 5억원 이하.
 * - 보증비율: 대출금액의 90%(수도권·규제지역은 80%) — 이건 은행이 떠안는 리스크 비율이라
 *   차주의 한도 자체를 바로 정하는 수치는 아니라서 아래 한도식에는 직접 쓰지 않습니다.
 * - 보증한도: 아래 ①②③ 중 가장 작은 금액. 수도권·규제지역은 그 결과의 8/9만 인정.
 *   ① 보증과목별: 4억원(1주택자는 수도권·규제지역 1.8억원, 그 외 지역 2억원)
 *   ② 소요자금별: 임차보증금의 80%
 *   ③ 상환능력별: 연간인정소득 − 연간부채상환 예상액 + 상환방식별 우대금액 (※ "인정소득"과
 *      "우대금액"의 정확한 산정식이 공개 페이지에 없어 여기서는 반영하지 않습니다 — 즉 이
 *      계산기는 ③ 상환능력별 한도가 ①②보다 더 낮게 나오는 저소득 케이스를 놓칠 수 있다는
 *      뜻입니다. 기존 전세자금보증 잔액 차감도 0으로 가정합니다(기존 보증이 없다고 가정).)
 * - HUG·SGI 등 다른 보증기관은 한도가 더 높은 경우가 많다고 알려져 있으나(미검증), 여기서는
 *   HF 기준만 반영합니다. 실제로는 여러 기관·은행을 비교해보는 게 좋습니다.
 */
export const JEONSE_GUARANTEE_SOURCE =
  "한국주택금융공사(HF) 일반전세자금보증 (hf.go.kr 공식 페이지 확인, 2026-11-19)";

const JEONSE_MAX_DEPOSIT_METRO_WON = 700_000_000; // 수도권(서울·경기·인천) 임차보증금 상한 7억원
const JEONSE_MAX_DEPOSIT_NON_METRO_WON = 500_000_000; // 그 외 지역 5억원

const JEONSE_PRODUCT_LIMIT_NONE_WON = 400_000_000; // 무주택자 보증과목별 한도 4억원
const JEONSE_PRODUCT_LIMIT_ONE_REGULATED_WON = 180_000_000; // 1주택자·수도권/규제지역 1.8억원
const JEONSE_PRODUCT_LIMIT_ONE_NON_REGULATED_WON = 200_000_000; // 1주택자·그 외 지역 2억원

const JEONSE_FUND_LIMIT_RATE = 0.8; // 소요자금별 한도: 임차보증금의 80%
const JEONSE_REGULATED_RECOGNITION_RATE = 8 / 9; // 수도권·규제지역은 산출결과의 8/9만 인정

export function getJeonseMaxDepositWon(metro: boolean): number {
  return metro ? JEONSE_MAX_DEPOSIT_METRO_WON : JEONSE_MAX_DEPOSIT_NON_METRO_WON;
}

/**
 * 전세자금보증 가능 여부와 한도를 구합니다. 다주택자는 자격 자체가 안 되므로 null을 반환하고,
 * 호출하는 쪽에서 "불가" 처리를 해야 합니다.
 */
export function getJeonseGuaranteeLimitWon(
  housingStatus: HousingStatusLike,
  regulated: boolean,
  depositWon: number
): number | null {
  if (housingStatus === "multiple") return null;

  const productLimit =
    housingStatus === "one"
      ? regulated
        ? JEONSE_PRODUCT_LIMIT_ONE_REGULATED_WON
        : JEONSE_PRODUCT_LIMIT_ONE_NON_REGULATED_WON
      : JEONSE_PRODUCT_LIMIT_NONE_WON;

  const fundLimit = Math.max(0, depositWon) * JEONSE_FUND_LIMIT_RATE;

  let limit = Math.min(productLimit, fundLimit);
  if (regulated) limit *= JEONSE_REGULATED_RECOGNITION_RATE;

  return Math.max(0, limit);
}
