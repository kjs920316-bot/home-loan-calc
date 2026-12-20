import { RtmsItem } from "./types";
import { extractHeader, parseRtmsItems } from "./parseXml";

const BASE_URL = "https://apis.data.go.kr/1613000/RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev";

/** totalCount가 numOfRows보다 많을 때 몇 페이지를 더 받아야 하는지 계산. 순수 함수라 네트워크 없이 테스트 가능. */
export function computePageCount(totalCount: number, numOfRows: number): number {
  if (numOfRows <= 0) return 0;
  return Math.max(1, Math.ceil(totalCount / numOfRows));
}

async function fetchRtmsPage(params: {
  apiKey: string;
  lawdCd: string;
  dealYmd: string;
  pageNo: number;
  numOfRows: number;
}): Promise<string> {
  const query = new URLSearchParams({
    serviceKey: params.apiKey,
    LAWD_CD: params.lawdCd,
    DEAL_YMD: params.dealYmd,
    pageNo: String(params.pageNo),
    numOfRows: String(params.numOfRows),
  });
  const res = await fetch(`${BASE_URL}?${query.toString()}`);
  if (!res.ok) {
    throw new Error(`API 호출 실패: ${res.status} ${res.statusText}`);
  }
  return res.text();
}

/**
 * totalCount만큼 전체 페이지를 순회해서 모든 RtmsItem을 모아옵니다.
 * 운영에선 월별 거래량이 아무리 많아도 수백~수천 건 수준이라 과도한 페이지 수에 대한
 * 안전장치로 maxPages(기본 50 = 최대 5,000건)를 둡니다 — 이 이상이면 응답 이상으로 보고 멈춥니다.
 */
export async function fetchAllRtmsItems(params: {
  apiKey: string;
  lawdCd: string;
  dealYmd: string;
  numOfRows?: number;
  maxPages?: number;
}): Promise<{ items: RtmsItem[]; totalCount: number; pagesFetched: number }> {
  // 100은 실제 응답으로 동작이 확인된 값. 더 큰 numOfRows가 허용되는지는 문서로 확인 못 해서
  // 보수적으로 이 값을 기본값으로 둠 — 필요하면 호출 쪽에서 늘려서 써도 됨.
  const numOfRows = params.numOfRows ?? 100;
  const maxPages = params.maxPages ?? 50;

  const firstPageXml = await fetchRtmsPage({ ...params, pageNo: 1, numOfRows });
  const header = extractHeader(firstPageXml);
  if (header.resultCode && header.resultCode !== "000" && header.resultCode !== "00") {
    throw new Error(`[API 오류] resultCode=${header.resultCode} resultMsg=${header.resultMsg}`);
  }

  const items = parseRtmsItems(firstPageXml);
  const pageCount = Math.min(computePageCount(header.totalCount, numOfRows), maxPages);

  for (let pageNo = 2; pageNo <= pageCount; pageNo++) {
    const xml = await fetchRtmsPage({ ...params, pageNo, numOfRows });
    items.push(...parseRtmsItems(xml));
  }

  return { items, totalCount: header.totalCount, pagesFetched: pageCount };
}
