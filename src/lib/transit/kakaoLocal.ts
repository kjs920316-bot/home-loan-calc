/**
 * 직장 "가장 가까운 역" 검색 — 카카오 로컬 키워드 검색, 카테고리 SW8(지하철역).
 * 공식 쿼터(developers.kakao.com 쿼터 문서, 2026-12-20 확인): 키워드 검색 일 100,000건 무료, 초과 2원/건.
 * 로컬 API 결과는 저장해 재사용 금지(데브톡 FAQ) → 검색 결과는 사용자에게 보여주고 고른 좌표는
 * 그 리포트 요청에만 쓴다.
 *
 * 공공 표준데이터(전국도시철도역사정보, 국가철도공단)는 신분당선·별내선·GTX-A·공항철도 등이
 * 빠져 있고 기준일이 2019~2021년이라(2026-12-20 직접 내려받아 확인) 쓰지 않았다.
 */

export interface StationOption {
  /** "강남역 2호선" */
  name: string;
  /** "서울 강남구 역삼동 858" */
  address: string;
  lat: number;
  lng: number;
}

interface KakaoKeywordDoc {
  place_name: string;
  address_name: string;
  category_group_code: string;
  x: string;
  y: string;
}

/** 베타 범위(서울·경기) + 인천(경기 직장인이 인천 직장인 경우가 있어 역은 허용) */
const ALLOWED_PREFIX = ["서울", "경기", "인천"];

export function parseStationResults(docs: KakaoKeywordDoc[]): StationOption[] {
  const out: StationOption[] = [];
  const seen = new Set<string>();
  for (const d of docs) {
    if (d.category_group_code !== "SW8") continue;
    if (!ALLOWED_PREFIX.some((p) => d.address_name.startsWith(p))) continue;
    const lat = Number(d.y);
    const lng = Number(d.x);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (seen.has(d.place_name)) continue;
    seen.add(d.place_name);
    out.push({ name: d.place_name, address: d.address_name, lat, lng });
  }
  return out;
}

export async function searchSubwayStations(apiKey: string, query: string): Promise<StationOption[]> {
  const q = new URLSearchParams({ query, category_group_code: "SW8", size: "15" });
  const url = `https://dapi.kakao.com/v2/local/search/keyword.json?${q.toString()}`;
  // 연결 실패·시간 초과만 1번 더 시도(카카오가 오류로 답하면 바로 실패)
  let res: Response;
  let text: string;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(url, { headers: { Authorization: `KakaoAK ${apiKey}` }, signal: AbortSignal.timeout(5000) });
      text = await res.text();
      break;
    } catch (e) {
      if (attempt >= 1) throw e;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  if (!res.ok) throw new Error(`Kakao local ${res.status}: ${text.slice(0, 200)}`);
  return parseStationResults((JSON.parse(text) as { documents: KakaoKeywordDoc[] }).documents ?? []);
}
