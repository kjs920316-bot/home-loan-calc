/**
 * 유료 리포트(부동산 매매진단 플러스)의 화면 데이터 형식 — 가안(2026-12-20).
 *
 * 원칙:
 *  - 서술보다 숫자: 단지마다 한 줄 요약 + 약점 한 줄, 나머지는 지표 카드.
 *  - 자금 묶음 안에서 이용자가 고른 우선순위 기준 "적합도 순위"를 매긴다(사용자 결정 2026-12-22).
 *    가중치 ±20%에 순위가 바뀌는 수준이라(수치검증 2026-12-19) 점수 차가 작으면 "거의 같음"으로 밝힌다.
 *  - 과거 통계만. 가격 전망·"추천"·특정 매물 연결 표현 금지(법률 검증 전제).
 *  - 전세가율·2금융권 기준은 넣지 않는다(사용자 결정 2026-12-20).
 *  - 1차 필터는 사용자가 입력한 매수 희망 가격대(A안). 부족분은 숨기지 않고 단지마다 보여준다.
 */

import type { FundingAtPrice } from "./funding";

/**
 * A안(2026-12-20): 사용자가 입력한 매수 희망 가격대로 단지를 거르고, 가격대 상단 기준 자금 사정을
 * 규제/비규제 지역별로 요약한다(같은 가격이어도 LTV가 달라 대출이 다름).
 */
export interface FundingOverview {
  /** 예: "서울·규제지역 경기", "비규제지역 (경기 일부·인천)" */
  regionLabel: string;
  regulated: boolean;
  /** 희망 가격대 상단 가격에서의 자금 계산 */
  atMaxPrice: FundingAtPrice;
  /** 한도를 정한 이유를 풀어 쓴 한 줄(예: "규제지역 LTV 40% − 방공제 5,500만") */
  explanation: string;
}

export interface ReportComplex {
  name: string;
  /** "남양주시 다산동"처럼 시군구 + 법정동 */
  dongLabel: string;
  /** 사용자가 고른 희망 동네 안에 있는 단지 */
  inPreferredArea: boolean;
  households: number;
  buildYear: number;
  /** 이 리포트에서 기준으로 본 전용면적(㎡) */
  exclusiveAreaM2: number;

  price: {
    /** 표시 가격 — 최근 3개월 월평균 가중평균(0.4/0.3/0.3), 3개월 거래 없으면 6개월 중앙값 */
    priceWon: number;
    /** 가격 계산에 쓴 거래 건수(해제 제외) */
    dealCount: number;
    /** 박스플롯(IQR) 기준으로 뺀 거래 건수 */
    outlierCount: number;
    method: "weighted3m" | "median6m";
    /** 가격 계산에 쓴 거래의 최저·최고가. 없으면 null */
    lowWon: number | null;
    highWon: number | null;
    /** 표본 수·가격 흩어짐으로 본 가격 신뢰도(손바뀜과는 별개) */
    confidence: PriceConfidence;
  };

  /** 자금 묶음 안 적합도 순위(1부터). 희망 동네 단지가 먼저 온다 */
  rank: number;
  /** 0~100 적합도 점수(이용자 우선순위 비중) */
  fitScore: number;
  /** 바로 위 순위와 점수 차가 작아 사실상 같은 수준 */
  closeToAbove: boolean;
  /** 점수에 가장 크게 기여한 조건(최대 2개, 숫자 포함) */
  reasons: string[];
  /** 바로 위 순위 단지와 비교(2위부터). 예: "1위보다 통근 8분 더 걸리지만 학원은 40개 많아요" */
  versusAbove: string | null;
  /** 월 상환액이 실수령액에서 차지하는 비율. 주담대·소득이 없으면 null */
  burden: MonthlyBurden | null;

  /** 이 단지 중앙가 기준 자금 계산표(주담대·보유현금·부족분) — calc.ts와 같은 로직 */
  funding: FundingAtPrice;

  /** 직장까지 대중교통(카카오 경로 조회) — 직장 미입력이면 null */
  commute: {
    destinationLabel: string;
    minutes: number;
    transfers: number;
  } | null;

  /** 단지 반경 3km 입시·검정 및 보습 학원 수와 서울·경기·인천 색인 단지 중 백분위. 좌표가 없으면 null */
  academy: {
    count: number;
    /** 상위 몇 %인지(작을수록 많음). 예: 0.3 → 상위 0.3% */
    topPercent: number;
  } | null;

  /** 연 거래건수 ÷ 세대수. 세대수 매칭 실패 시 null */
  /** newBuild: 준공 2년 이내라 손바뀜으로 판단하지 않음(점수는 후보 평균, #89) */
  turnover: { annualRatePercent: number; newBuild?: boolean } | null;

  /** 같은 단지·같은 평형끼리 최근 6개월 vs 직전 6개월 중앙가 비교(정의C) */
  priceTrend: {
    /** 자료 없으면 null */
    changePercent: number | null;
    /** 비교한 지역 이름. 거래가 적으면 시군구 값과 섞거나(예: "송도동·연수구") 시군구 값으로 대신한다("연수구") */
    areaLabel: string;
  };

  /** 숫자로 드러나는 약점. 비어 있으면 화면에서 생략하지 않고 "특이 약점 없음"으로 표시 */
  weaknesses: string[];
}

export type PriceConfidence = "high" | "medium" | "low";

export interface MonthlyBurden {
  /** 세전 연소득으로 추정한 월 실수령액 */
  monthlyNetWon: number;
  /** 원리금균등 월 상환액 */
  paymentWon: number;
  paymentPercent: number;
  /** 첫 달 이자 */
  interestWon: number;
  interestPercent: number;
}

export interface PremiumReport {
  generatedAt: string;
  /** 입력값 요약(예: "보유현금 3억 · 연소득 7,000만 · 무주택 생애최초") */
  inputSummary: string;
  /** 우선순위 태그 표시용(예: ["직주근접", "학군"]) */
  priorityLabels: string[];
  /** 실제로 찾은 가격대(좁으면 넓힌 값) */
  desiredPriceMinWon: number;
  desiredPriceMaxWon: number;
  /** 현금+주담대로 살 수 있는 최대 집값(맨 위 요약용). 현금이 0이면 null */
  buyingPower: { regulatedMaxWon: number; otherMaxWon: number } | null;
  fundingOverviews: FundingOverview[];
  /** 통근 필터 기준(분). 직장 미입력이면 null */
  commuteLimitMinutes: number | null;
  /** 희망 가격대 + 필터 통과. "지금 자금으로 가능"(부족분 0)이 먼저, 그다음 "추가 자금 필요". 묶음 안은 적합도 순위순 */
  complexes: ReportComplex[];
  /** 단계별로 남은 단지 수(사용자 결정 2026-12-22, #87: 숫자만 보여주고 산출식은 넣지 않는다) */
  funnel: { label: string; count: number }[];
  /** 통근 조회 전 후보 수(자금 묶음별) */
  candidateCounts: { affordable: number; needsExtra: number };
  /** 희망 가격대가 너무 좁아 넓혀 찾았을 때 안내. 없으면 null */
  priceNotice: string | null;
  /** 준공 조건 때문에 결과가 적을 때 안내. 없으면 null */
  ageNotice: string | null;
  /** 희망 동네에서 몇 곳이 나왔는지, 없으면 어느 조건에서 빠졌는지. 희망 동네를 안 골랐으면 null */
  areaNotice: string | null;
  /** 후보가 적어 300세대까지 넓힌 결과가 섞였을 때 안내. 없으면 null */
  householdNotice: string | null;
  caveats: string[];
  sources: string[];
}
