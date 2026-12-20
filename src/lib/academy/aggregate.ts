import { JusoRawRecord } from "../geo/jusoParser";
import { AcademyItem } from "./types";

// 학군 지표로는 입시·보습 학원만 셈(예능·체육 등 제외) — 사용자 결정(2026-12-19).
export const EXAM_PREP_REALM = "입시.검정 및 보습";

const AMBIGUOUS = "\u0000";

/**
 * juso 건물 레코드로 만든 도로명주소 → 현재 법정동 색인.
 * 키의 시군구는 첫 토큰만 씀("성남시") — 학원 주소엔 부천·화성처럼 구가 빠진 옛 형식이 섞여 있어서
 * (2026-12-19 실데이터) 구까지 키에 넣으면 매칭이 안 됨. 값엔 juso의 현재 시군구명 전체를 담음.
 */
export type RoadAddressIndex = {
  byRoad: Map<string, string>; // "성남시|정자일로|95|0" -> "성남시 분당구|정자동" (모호하면 AMBIGUOUS)
  byDong: Map<string, string>; // "성남시 정자동" -> "성남시 분당구" (모호하면 AMBIGUOUS)
};

function cityOf(sigunguNm: string): string {
  return sigunguNm.split(" ")[0];
}

function setOrMarkAmbiguous(map: Map<string, string>, key: string, value: string) {
  const existing = map.get(key);
  if (existing === undefined) map.set(key, value);
  else if (existing !== value) map.set(key, AMBIGUOUS);
}

export function buildRoadAddressIndex(records: JusoRawRecord[]): RoadAddressIndex {
  const byRoad = new Map<string, string>();
  const byDong = new Map<string, string>();
  for (const r of records) {
    const city = cityOf(r.sigunguNm);
    setOrMarkAmbiguous(byRoad, `${city}|${r.roadNm}|${r.buildingMainNo}|${r.buildingSubNo}`, `${r.sigunguNm}|${r.umdNm}`);
    setOrMarkAmbiguous(byDong, `${city} ${r.umdNm}`, r.sigunguNm);
  }
  return { byRoad, byDong };
}

/**
 * 학원 도로명주소("경기도 성남시 분당구 정자일로 95", "경기도 가평군 가평읍 문화로 1",
 * "서울특별시 중구 세종대로 지하 2")에서 색인 키를 만듭니다. 형식이 다르면 null.
 */
export function roadAddressKey(roadAddress: string): string | null {
  const t = roadAddress.trim().split(/\s+/);
  if (t.length < 4) return null;
  const city = t[1];
  let i = 2;
  if (city.endsWith("시") && t[i]?.endsWith("구")) i++;
  if (/(읍|면)$/.test(t[i] ?? "")) i++;
  const road = t[i++];
  if (t[i] === "지하") i++;
  const m = (t[i] ?? "").match(/^(\d+)(?:-(\d+))?/);
  if (!road || !m) return null;
  return `${city}|${road}|${Number(m[1])}|${Number(m[2] ?? 0)}`;
}

/**
 * 상세주소 괄호(참고항목)의 법정동 — 도로명 매칭이 안 될 때만 쓰는 보조 수단.
 * "(개포동, 삼성빌딩)", "115호(일원동,상록수아파트단지내상가동)". 읍·면 지역은 주소 본문에서.
 * 괄호엔 "상가동"처럼 건물 동이나 개편 전 옛 동 이름도 나오므로 호출 쪽에서 juso로 검증해야 함.
 */
export function dongFromAddress(roadAddress: string, roadAddressDetail: string): string | null {
  const tokens = roadAddress.trim().split(/\s+/);
  for (const t of tokens.slice(2, 4)) {
    if (/(읍|면)$/.test(t)) return t;
  }
  const m = roadAddressDetail.match(/\(\s*([가-힣0-9]+(?:동|가|로))\s*[,)]/);
  return m ? m[1] : null;
}

/**
 * 학원의 현재 법정동을 "시군구명 동" 형태("성남시 분당구 수내동", "강남구 대치동")로 돌려줍니다.
 * 1순위: 도로명주소를 juso와 매칭 — 학원 주소의 괄호는 동 경계 조정 전 옛 이름인 경우가 있어서
 *   juso(현재)가 더 정확함(2026-12-19 실데이터: 둘 다 있는 건 중 서울 99.8%·경기 99.6% 일치,
 *   불일치는 강일동→상일동, 방화동→마곡동처럼 경계 조정 지역).
 * 2순위: 괄호의 동 이름이 juso에 실제로 있는 법정동일 때만 사용.
 */
export function resolveAcademyDong(item: AcademyItem, index: RoadAddressIndex): string | null {
  const key = roadAddressKey(item.roadAddress);
  const hit = key ? index.byRoad.get(key) : undefined;
  if (hit && hit !== AMBIGUOUS) {
    const [sigunguNm, dong] = hit.split("|");
    return `${sigunguNm} ${dong}`;
  }

  const city = item.roadAddress.trim().split(/\s+/)[1];
  const dong = dongFromAddress(item.roadAddress, item.roadAddressDetail);
  if (!city || !dong) return null;
  const sigunguNm = index.byDong.get(`${city} ${dong}`);
  if (!sigunguNm || sigunguNm === AMBIGUOUS) return null;
  return `${sigunguNm} ${dong}`;
}

/** 법정동별 입시·보습 학원 수 + 동을 못 정한 학원 목록(규칙 재검토용). */
export function countExamPrepByDong(
  items: AcademyItem[],
  index: RoadAddressIndex
): { counts: Record<string, number>; unresolved: AcademyItem[] } {
  const counts: Record<string, number> = {};
  const unresolved: AcademyItem[] = [];
  for (const item of items) {
    if (item.realmScNm !== EXAM_PREP_REALM) continue;
    const key = resolveAcademyDong(item, index);
    if (!key) {
      unresolved.push(item);
      continue;
    }
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return { counts, unresolved };
}
