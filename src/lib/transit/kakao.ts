/**
 * 카카오맵 REST API "대중교통 경로 조회" 클라이언트.
 * 명세(2026-12-20, developers.kakao.com/docs/ko/kakaomap/rest-api 확인):
 *  GET https://dapi.kakao.com/v2/routing/publictraffic, 헤더 Authorization: KakaoAK {REST_API_KEY}
 *  start_x/end_x = 경도, start_y/end_y = 위도(WGS84 기본). 출발 시각·정렬 옵션 없음.
 *  응답 routes[].properties.totalTime(초), transfers, totalDistance(m), type, fare.value.
 *
 * 이용 조건(카카오 데브톡 FAQ, 2026-12-16 갱신 — 공식 문서 본문은 아님):
 *  - 응답은 필요한 시점에 실시간 조회해서 써야 하고, 별도 저장 후 재사용 금지(캐시 포함).
 *  - 응답을 AI 분석이나 타사 API 입력값으로 쓰는 것 금지 → 통근시간을 Gemini 프롬프트에 넣지 말 것.
 *    리포트 화면에 숫자로만 직접 표시한다.
 * 무료 쿼터: 대중교통 경로 일 1,000건(첫 활성화 앱), 초과 시 -10 에러(자동 유료 전환 없음).
 */

export interface LngLat {
  lng: number;
  lat: number;
}

export type TransitStatus = "OK" | "STARTNODES_NULL" | "ENDNODES_NULL" | "EQUAL_POINTS" | "INVALID_REQUEST" | "NO_RESULTS";

export interface KakaoTransitRouteProps {
  type: "BUS" | "SUBWAY" | "BUS_AND_SUBWAY";
  totalDistance: number;
  totalTime: number;
  transfers: number;
  fare?: { value?: number };
}

export interface KakaoTransitResponse {
  status: TransitStatus;
  routes?: { properties: KakaoTransitRouteProps }[];
}

export interface TransitSummary {
  status: TransitStatus;
  /** 가장 빠른 경로의 총 소요시간(분, 반올림). OK가 아니면 null */
  minutes: number | null;
  transfers: number | null;
  routeType: KakaoTransitRouteProps["type"] | null;
  distanceKm: number | null;
  routeCount: number;
}

/** 응답에서 가장 빠른 경로를 고른다(순수 함수 — 테스트 가능). */
export function summarizeTransit(res: KakaoTransitResponse): TransitSummary {
  const routes = res.status === "OK" ? (res.routes ?? []) : [];
  if (routes.length === 0) {
    return { status: res.status, minutes: null, transfers: null, routeType: null, distanceKm: null, routeCount: 0 };
  }
  const fastest = routes.reduce((a, b) => (b.properties.totalTime < a.properties.totalTime ? b : a)).properties;
  return {
    status: res.status,
    minutes: Math.round(fastest.totalTime / 60),
    transfers: fastest.transfers,
    routeType: fastest.type,
    distanceKm: Math.round(fastest.totalDistance / 100) / 10,
    routeCount: routes.length,
  };
}

export class KakaoApiError extends Error {
  constructor(public httpStatus: number, public body: string) {
    super(`Kakao API ${httpStatus}: ${body.slice(0, 300)}`);
  }
}

/** 연결 실패·시간 초과(응답을 못 받은 경우)만 2번까지 다시 시도한다. 카카오가 오류로 답한 경우(한도 초과 등)는 바로 실패. */
export async function fetchTransitRoute(apiKey: string, from: LngLat, to: LngLat, onAttempt?: () => void): Promise<KakaoTransitResponse> {
  const params = new URLSearchParams({
    start_x: String(from.lng),
    start_y: String(from.lat),
    end_x: String(to.lng),
    end_y: String(to.lat),
  });
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    let text: string;
    onAttempt?.();
    try {
      res = await fetch(`https://dapi.kakao.com/v2/routing/publictraffic?${params.toString()}`, {
        headers: { Authorization: `KakaoAK ${apiKey}` },
        signal: AbortSignal.timeout(8000),
      });
      text = await res.text();
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      continue;
    }
    if (!res.ok) throw new KakaoApiError(res.status, text);
    return JSON.parse(text) as KakaoTransitResponse;
  }
}
