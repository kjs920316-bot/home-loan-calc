/**
 * 취득세율/LTV/DSR은 모두 법제처 Open API로 원문(지방세법, 은행업감독규정)을 직접 조회해
 * 검증했습니다(2026-11-19). 스트레스 DSR 가산금리는 금융위원회 2025-10-14 보도자료가
 * 출처인데, 같은 보도자료의 LTV 수치(40%)가 1년 뒤 현행 규정(50%)과 달라져 있던 걸 발견한
 * 뒤라 이것도 100% 최신이라고 장담은 못 합니다 — 2026-11-19 뉴스로 "수도권 3단계(3.0%p)
 * 유지, 지방 2단계 연장"까지는 교차 확인했습니다.
 * 규제지역 목록(REGIONS)은 여전히 시/도 단위 근사치입니다 — 아래 주석 참고.
 */

export const DATA_AS_OF =
  "LTV·DSR: 은행업감독규정 별표6(법제처 Open API, 2026-09-29 개정본) 확인. " +
  "스트레스DSR: 금융위원회 2025-10-14 보도자료 + 2026-11-19 뉴스 교차확인. " +
  "규제지역 시군구 세부 목록은 여전히 수동 확인 중인 임시값.";

export type RegionOption = {
  code: string;
  name: string;
  regulated: boolean;
  /** 금융위 2025-10-14 대책의 "수도권·규제지역" 추가 규제(주담대 가격구간별 한도 차등)가 적용되는 권역인지 */
  metro: boolean;
};

/**
 * TODO: 전국 시/도 단위 임시 리스트이며, 실제 규제지역 지정은 시/군/구 단위입니다.
 * 확인된 사실(2025-11-19 기준, 공식 고시 원문은 못 찾고 금융위 보도자료·언론보도로 교차 확인):
 *  - 2025-10-15 대책: 서울 25개 구 전역 + 경기 12개 시/군(한강 이남 중심, 분당·과천·하남 등)이
 *    조정대상지역·투기과열지구·토지거래허가구역으로 신규 지정 (2025-10-16/20 시행)
 *  - 2026-06-30: 화성 동탄, 용인 기흥, 구리 추가 지정
 *  - 즉, "경기도 전역"이 규제지역인 것이 아니라 일부 시/군만 해당 — 아래 regulated:true는
 *    과대추정(더 엄격하게 적용되는 방향의 단순화)입니다. 금융 조언 도구에서 한도를 과대평가하는
 *    것보다 안전하다고 판단해 일부러 이 방향으로 단순화했습니다. 정확한 시군구 판정은 Phase 2.
 *  - 국토교통부가 구조화된 Open API(지정 현황을 기계판독 가능한 형태)로 제공하는지 법제처
 *    Open API, 공공데이터포털, 한국부동산원 R-ONE, VWorld, 토지이음을 모두 찾아봤지만
 *    확인하지 못했습니다. 규제지역 지정이 수시 행정 고시(관보·보도자료)로 이루어지기 때문으로
 *    보이며, 지금 단계에서는 사람이 직접 보도자료를 보고 갱신하는 방법밖에 없습니다.
 */
export const REGIONS: RegionOption[] = [
  { code: "seoul", name: "서울특별시", regulated: true, metro: true },
  { code: "gyeonggi", name: "경기도", regulated: true, metro: true },
  { code: "incheon", name: "인천광역시", regulated: false, metro: true },
  { code: "busan", name: "부산광역시", regulated: false, metro: false },
  { code: "daegu", name: "대구광역시", regulated: false, metro: false },
  { code: "gwangju", name: "광주광역시", regulated: false, metro: false },
  { code: "daejeon", name: "대전광역시", regulated: false, metro: false },
  { code: "ulsan", name: "울산광역시", regulated: false, metro: false },
  { code: "sejong", name: "세종특별자치시", regulated: true, metro: false },
  { code: "gangwon", name: "강원특별자치도", regulated: false, metro: false },
  { code: "chungbuk", name: "충청북도", regulated: false, metro: false },
  { code: "chungnam", name: "충청남도", regulated: false, metro: false },
  { code: "jeonbuk", name: "전북특별자치도", regulated: false, metro: false },
  { code: "jeonnam", name: "전라남도", regulated: false, metro: false },
  { code: "gyeongbuk", name: "경상북도", regulated: false, metro: false },
  { code: "gyeongnam", name: "경상남도", regulated: false, metro: false },
  { code: "jeju", name: "제주특별자치도", regulated: false, metro: false },
];

export function getRegion(regionCode: string): RegionOption {
  return REGIONS.find((r) => r.code === regionCode) ?? REGIONS[0];
}

type HousingStatusLike = "none" | "one" | "multiple";

/**
 * 출처: 은행업감독규정(금융위원회 고시) 별표6 "주택 관련 담보대출 등에 대한 리스크관리기준"
 * 제2장 2호가목·바목(3), 제5장 5호 — 법제처 Open API(law.go.kr/DRF, target=admrul)로
 * 2026-11-19 직접 조회한 현행 조문 기준(행정규칙 발령일자 2026-09-29, 시행일자 2026-10-02).
 *
 * - 무주택/1주택(일반): 비규제 70%, 규제지역 50%
 * - 주택보유세대가 추가 주택 구입(다주택): 기타지역(비규제) 60%, 규제지역 30%
 *   (제5장 5호: "주택을 보유하고 있는 세대에 대해 주택을 추가 구입할 목적으로 주택담보대출을
 *   취급하는 경우에는 담보인정비율을 60%(규제지역의 경우 30%) 이내에서 취급하여야 한다")
 *
 * 과거에는 "다주택자+규제지역 = 신규 주담대 전면 금지"로 알고 있었는데, 위 조문을 직접
 * 읽어보니 전면 금지 조항은 없고 LTV가 30%로 축소되는 것이 전부였습니다. 이전 버전의
 * isBlocked()/BLOCKED_REASON()은 근거가 없어 제거했습니다 — 아래 2025-10-14 보도자료 기준
 * "강화LTV 40%"도 마찬가지로, 2026-09-29 개정(현행 50%)으로 이미 완화되어 더 이상 유효하지
 * 않았던 것으로 확인됩니다. (이번 일로, 보도자료보다 "현행" 행정규칙 원문을 우선 신뢰하기로.)
 */
export function getLtvPercent(housingStatus: HousingStatusLike, regulated: boolean): number {
  if (housingStatus === "multiple") return regulated ? 0.3 : 0.6;
  return regulated ? 0.5 : 0.7;
}

/**
 * 출처: 은행업감독규정 별표6 제4장 4호가목 — "은행은 총대출액이 1억원을 초과하는 차주에 대해
 * 가계대출을 취급하는 경우, 총부채원리금상환비율이 40%를 초과하지 않는 범위 내에서 취급해야
 * 한다." 법제처 Open API로 2026-11-19 확인(행정규칙 발령일자 2026-09-29, 시행일자 2026-10-02).
 * TODO: 총대출액 1억원 이하인 차주에게는 이 40% 상한이 엄격히 적용되지 않을 수 있음 — 소액
 * 대출 시나리오는 현재 모델에 반영 안 함(대부분의 주택 매수 시나리오는 1억 초과라 영향 적음).
 */
export const DSR_RATE_BANK = 0.4;

/**
 * 출처: 금융위원회 2025-10-14 보도자료 "스트레스 금리 하한 상향 조정"
 * — "현재 차주별 대출금리에 가산되는 스트레스 금리 하한 1.5%를 수도권·규제지역 내
 * 주담대에 한해 3%로 상향 조정" (2025-10-16 시행). 비규제지역은 기존 하한 1.5%(~상한 3.0%) 유지.
 * TODO: 지방 주담대는 0.75% 별도 적용이라는 내용도 있으나 지역을 metro 단위로만 구분하는
 * 현재 모델에서는 반영하지 않고 "비규제지역=1.5%"로 단순화함.
 */
export function getStressDsrAddonPercent(regulated: boolean): number {
  return regulated ? 3.0 : 1.5;
}

export const DEFAULT_INTEREST_RATE_PERCENT = 4.5;
export const DEFAULT_LOAN_YEARS = 30;

/**
 * 출처: 금융위원회 2025-10-14 보도자료 "주택가격 수준에 따른 주담대 여신한도 차등화"
 * (2025-10-16 시행). 수도권·규제지역에서 구입목적 주담대 최대한도를 시가 구간별로 차등:
 * 시가 15억 이하 6억 / 15~25억 4억 / 25억 초과 2억.
 * region.metro && region.regulated 인 지역에만 적용 (수도권 규제지역 기준이라 세종 등 비수도권
 * 규제지역은 제외). 가격 구간(15억/25억)은 "대출 포함 전체 매수가"를 기준으로 근사 적용.
 */
const METRO_REGULATED_PRICE_TIER_LOW_WON = 1_500_000_000; // 15억원
const METRO_REGULATED_PRICE_TIER_HIGH_WON = 2_500_000_000; // 25억원
const METRO_REGULATED_CAP_BELOW_15EOK = 600_000_000; // 6억원
const METRO_REGULATED_CAP_15_TO_25EOK = 400_000_000; // 4억원
const METRO_REGULATED_CAP_ABOVE_25EOK = 200_000_000; // 2억원

export function getRegionCapWon(regionCode: string, estimatedPriceWon: number): number | null {
  const region = getRegion(regionCode);
  if (!region.metro || !region.regulated) return null;

  if (estimatedPriceWon <= METRO_REGULATED_PRICE_TIER_LOW_WON) return METRO_REGULATED_CAP_BELOW_15EOK;
  if (estimatedPriceWon <= METRO_REGULATED_PRICE_TIER_HIGH_WON) return METRO_REGULATED_CAP_15_TO_25EOK;
  return METRO_REGULATED_CAP_ABOVE_25EOK;
}

/**
 * 출처: 지방세법 제11조(부동산 취득의 세율), 제13조의2(법인의 주택 취득 등 중과), 제6조제19호(중과기준세율 정의)
 * 법제처 Open API(law.go.kr/DRF)로 2026-11-19 직접 조회해 확인한 현행 조문 기준입니다.
 * 조문시행일자: 2026-01-01
 */
export const ACQUISITION_TAX_SOURCE =
  "지방세법 제11조·제13조의2 (법제처 국가법령정보 Open API 확인, 조문시행일자 2026-01-01)";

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
