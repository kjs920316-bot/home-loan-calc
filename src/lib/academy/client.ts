import { AcademyItem } from "./types";

const BASE_URL = "https://open.neis.go.kr/hub/acaInsTiInfo";

/** totalCount가 pSize보다 많을 때 몇 페이지를 더 받아야 하는지 계산. 순수 함수라 네트워크 없이 테스트 가능. */
export function computeAcademyPageCount(totalCount: number, pSize: number): number {
  if (pSize <= 0) return 0;
  return Math.max(1, Math.ceil(totalCount / pSize));
}

type NeisRow = Record<string, unknown>;

// ADMST_ZONE_NM(행정구역명) 필터는 문서상 지원되지만, 2026-12-19 실제 발급 키로 호출하면
// 어떤 값을 넣어도 0건(INFO-200)이 나옴(키 없는 샘플 모드에선 동작). 그래서 시도교육청 단위로
// 전부 받아서 클라이언트에서 집계함 — aggregate.ts의 countByZone 참고.
async function fetchAcademyPage(params: {
  apiKey: string;
  atptCode: string;
  pIndex: number;
  pSize: number;
}): Promise<{ items: AcademyItem[]; totalCount: number }> {
  const query = new URLSearchParams({
    KEY: params.apiKey,
    Type: "json",
    pIndex: String(params.pIndex),
    pSize: String(params.pSize),
    ATPT_OFCDC_SC_CODE: params.atptCode,
  });

  const res = await fetch(`${BASE_URL}?${query.toString()}`);
  if (!res.ok) {
    throw new Error(`NEIS API 호출 실패: ${res.status} ${res.statusText}`);
  }
  const json = (await res.json()) as {
    acaInsTiInfo?: [{ head: [{ list_total_count: number }, unknown] }, { row: NeisRow[] }];
    RESULT?: { CODE: string; MESSAGE: string };
  };

  // 조회 결과가 0건이면 "acaInsTiInfo" 키 없이 최상위 "RESULT"만 옴(코드 INFO-200).
  // 그 외 RESULT가 있으면 실제 오류(인증키 오류 등)이므로 던짐.
  if (!json.acaInsTiInfo) {
    if (json.RESULT && json.RESULT.CODE !== "INFO-200") {
      throw new Error(`[NEIS API 오류] ${json.RESULT.CODE} ${json.RESULT.MESSAGE}`);
    }
    return { items: [], totalCount: 0 };
  }

  const [headBlock, rowBlock] = json.acaInsTiInfo;
  const totalCount = headBlock.head[0].list_total_count;
  const rows = rowBlock?.row ?? [];

  const items: AcademyItem[] = rows.map((r) => ({
    admstZoneNm: String(r.ADMST_ZONE_NM ?? ""),
    acaAsnum: String(r.ACA_ASNUM ?? ""),
    acaNm: String(r.ACA_NM ?? ""),
    regSttusNm: String(r.REG_STTUS_NM ?? ""),
    realmScNm: String(r.REALM_SC_NM ?? ""),
    roadAddress: String(r.FA_RDNMA ?? ""),
    roadAddressDetail: String(r.FA_RDNDA ?? ""),
  }));

  return { items, totalCount };
}

/**
 * 시도교육청 하나의 전체 레코드를 페이지 단위로 전부 받아옵니다. 등록상태(개원/폐원 등)와
 * 무관하게 다 오므로, 운영중인 학원만 세려면 받아온 뒤 regSttusNm으로 걸러야 합니다.
 */
export async function fetchAllAcademyItems(params: {
  apiKey: string;
  atptCode: string;
  pSize?: number;
  maxPages?: number;
}): Promise<{ items: AcademyItem[]; totalCount: number; pagesFetched: number }> {
  const pSize = params.pSize ?? 1000;
  // 서울 전체가 25,508건(2026-12-19 확인). 경기는 더 많을 걸로 보고 10만 건을 안전 상한으로 둠.
  const maxPages = params.maxPages ?? 100;

  const first = await fetchAcademyPage({ ...params, pIndex: 1, pSize });
  const items = [...first.items];
  const pageCount = Math.min(computeAcademyPageCount(first.totalCount, pSize), maxPages);

  for (let pIndex = 2; pIndex <= pageCount; pIndex++) {
    const page = await fetchAcademyPage({ ...params, pIndex, pSize });
    items.push(...page.items);
  }

  return { items, totalCount: first.totalCount, pagesFetched: pageCount };
}
