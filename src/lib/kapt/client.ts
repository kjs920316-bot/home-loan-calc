/* eslint-disable @typescript-eslint/no-explicit-any -- data.go.kr 응답 JSON 구조가 API마다 달라 경계에서만 any로 받고 toKaptBasic에서 타입을 고정한다 */
/**
 * K-apt(공동주택관리정보시스템) 단지 목록·기본정보 — data.go.kr 15057332 / 15058453.
 * 2026-12-20 실호출로 확인(실거래가와 같은 data.go.kr 인증키로 동작):
 *  - 목록: GET https://apis.data.go.kr/1613000/AptListService4/getSidoAptList4?sidoCode=11|41
 *    응답 JSON items[]: kaptCode, kaptName, bjdCode(10자리), as1~as4. 서울 3,423 / 경기 5,694건,
 *    numOfRows=5000 한 번에 받아짐.
 *  - 기본정보: GET https://apis.data.go.kr/1613000/AptBasisInfoServiceV6/getAphusBassInfoV6?kaptCode=
 *    item: kaptdaCnt(세대수 — 은마 4,424·도곡렉슬 3,002로 실제와 일치), hoCnt(호수, 대부분 같음),
 *    kaptAddr("서울특별시 강남구 대치동 316 은마" — 법정동+지번), doroJuso, kaptUsedate(YYYYMMDD), bjdCode.
 *  - kaptdaCnt가 0인 단지가 있어(역삼동월드메르디앙: 0, hoCnt 93) 0이면 hoCnt로 대체.
 * K-apt는 의무관리대상 위주라 소규모 단지는 빠질 수 있음(500세대↑ 필터엔 영향 적음).
 */

export interface KaptListItem {
  kaptCode: string;
  kaptName: string;
  bjdCode: string;
}

export interface KaptBasic {
  kaptCode: string;
  kaptName: string;
  bjdCode: string;
  households: number;
  /** kaptAddr에서 뽑은 법정동명(예: "대치동", "봉담읍 상리"는 "상리"가 아니라 읍면 포함 원문 유지) */
  umdNm: string;
  /** kaptAddr에서 뽑은 지번(예: "316", "467-17") — 못 뽑으면 "" */
  jibun: string;
  doroJuso: string;
  useDate: string;
  /** 파일 seed에서 온 WGS84 좌표(서울시 파일만) — juso 좌표 매칭 실패 시 대체용 */
  lat?: number;
  lng?: number;
  /** 어디서 왔는지 — 없으면 K-apt API */
  source?: "api" | "seoul-file" | "gg-file" | "reb-file" | "reb-fill";
}

const LIST_URL = "https://apis.data.go.kr/1613000/AptListService4/getSidoAptList4";
const BASIC_URL = "https://apis.data.go.kr/1613000/AptBasisInfoServiceV6/getAphusBassInfoV6";

export class KaptApiError extends Error {
  constructor(public resultCode: string, message: string) {
    super(`K-apt API ${resultCode}: ${message}`);
  }
}

async function getJson(url: string): Promise<any> {
  const res = await fetch(url);
  const text = await res.text();
  if (text.trimStart().startsWith("<")) {
    // data.go.kr 게이트웨이 오류는 XML로 올 때가 있음
    const code = /<returnReasonCode>(\d+)</.exec(text)?.[1] ?? String(res.status);
    const msg = /<returnAuthMsg>([^<]*)</.exec(text)?.[1] ?? text.slice(0, 200);
    throw new KaptApiError(code, msg);
  }
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new KaptApiError(String(res.status), text.slice(0, 200));
  }
  // 게이트웨이 오류(쿼터·초당 한도)는 JSON "OpenAPI_ServiceResponse"로도 오고, HTTP 상태가 200일 수도 있음(추정 — 원인 확인 전)
  const gw = json?.OpenAPI_ServiceResponse?.cmmMsgHeader;
  if (gw) throw new KaptApiError(String(gw.returnReasonCode ?? res.status), `${gw.errMsg ?? ""} ${gw.returnAuthMsg ?? ""}`.trim());
  if (!res.ok) throw new KaptApiError(String(res.status), text.slice(0, 200));
  const header = json?.response?.header;
  if (header && header.resultCode !== "00") throw new KaptApiError(header.resultCode, header.resultMsg);
  return json;
}

export async function fetchSidoKaptList(apiKey: string, sidoCode: "11" | "41"): Promise<KaptListItem[]> {
  const q = new URLSearchParams({ serviceKey: apiKey, sidoCode, pageNo: "1", numOfRows: "10000" });
  const json = await getJson(`${LIST_URL}?${q.toString()}`);
  const items = (json.response.body.items ?? []) as any[];
  return items.map((i) => ({ kaptCode: i.kaptCode, kaptName: i.kaptName, bjdCode: i.bjdCode }));
}

/**
 * kaptAddr "서울특별시 강남구 대치동 316 은마" / "경기도 화성시 봉담읍 상리 123-4 OO" 에서
 * 법정동(읍면이면 "봉담읍 상리"처럼 RTMS umdNm 형식)과 지번을 뽑는다. 순수 함수.
 */
export function parseKaptAddr(addr: string): { umdNm: string; jibun: string } {
  const tokens = addr.trim().split(/\s+/);
  // "2073-"처럼 부번 없이 하이픈만 붙은 지번이 경기 자료에 305건 있음(2026-12-21) → 하이픈 무시
  const jibunIdx = tokens.findIndex((t, i) => i >= 2 && /^(산)?\d+(-\d*)?$/.test(t));
  if (jibunIdx < 1) return { umdNm: "", jibun: "" };
  const prev = tokens[jibunIdx - 1];
  const prev2 = tokens[jibunIdx - 2] ?? "";
  // 리(里) 앞에 읍/면이 있으면 RTMS처럼 "읍 리"로 묶는다
  const umdNm = /리$/.test(prev) && /[읍면]$/.test(prev2) ? `${prev2} ${prev}` : prev;
  return { umdNm, jibun: tokens[jibunIdx].replace(/-$/, "") };
}

export function toKaptBasic(item: any): KaptBasic {
  const { umdNm, jibun } = parseKaptAddr(String(item.kaptAddr ?? ""));
  const da = Number(item.kaptdaCnt) || 0;
  const ho = Number(item.hoCnt) || 0;
  return {
    kaptCode: item.kaptCode,
    kaptName: item.kaptName,
    bjdCode: String(item.bjdCode ?? ""),
    households: da > 0 ? da : ho,
    umdNm,
    jibun,
    doroJuso: String(item.doroJuso ?? ""),
    useDate: String(item.kaptUsedate ?? ""),
  };
}

export async function fetchKaptBasic(apiKey: string, kaptCode: string): Promise<KaptBasic> {
  const q = new URLSearchParams({ serviceKey: apiKey, kaptCode });
  const json = await getJson(`${BASIC_URL}?${q.toString()}`);
  const item = json?.response?.body?.item;
  if (!item) throw new KaptApiError("NO_ITEM", `kaptCode ${kaptCode} 응답에 item 없음`);
  return toKaptBasic(item);
}
