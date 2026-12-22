/**
 * 단지 색인 — 요청 시점에 쓸 단지별 데이터를 주 1회 미리 합쳐 두는 순수 함수 모음.
 *
 * 합치는 것:
 *  - RTMS 스냅샷(단지·면적 칸별 가격, 12개월 거래건수, 동/시군구 가격흐름)
 *  - K-apt 세대수(지번 연결, src/lib/kapt/join.ts)
 *  - 좌표: K-apt 도로명주소 → juso 위치정보요약DB 도로명+건물번호(학원 동 매칭과 같은 방식).
 *    이름 매칭(서울 78%·분당 68%)보다 정확해서 이쪽을 씀. 출입구 여러 개면 평균.
 *  - 학원: 단지 반경 3km 입시·보습 학원 수 + 서울·경기·인천 색인 단지 중 백분위(2026-12-21, 이전엔 법정동 단위)
 *  - 규제지역 코드(regulations.ts) — 자금 계산표용
 *
 * 카카오 통근시간은 여기 넣지 않는다(저장·캐시 금지 약관).
 */

import type { JusoRawRecord } from "../geo/jusoParser";
import { tm5179ToWgs84 } from "../geo/tm5179";
import { REGIONS } from "../regulations";
import type { AreaStat, SigunguSnapshot } from "../rtms/batch";
import { resolveDongTrend } from "../rtms/batch";
import { joinKaptToRtms, type KaptJoinInput } from "../kapt/join";
import { roadAddressKey } from "../academy/aggregate";

export interface KaptIndexInput extends KaptJoinInput {
  doroJuso: string;
  /** "reb-fill"이면 2차 연결에만 씀(kapt/seed.ts rebFillRowsToSeed) */
  source?: string;
  /** 파일 seed 좌표(WGS84) — juso 매칭 실패 시 대체 */
  lat?: number;
  lng?: number;
}

export interface ComplexIndexEntry {
  aptSeq: string;
  name: string;
  sggCd: string;
  sggNm: string;
  umdNm: string;
  /** regulations.ts REGIONS code */
  regionCode: string;
  regulated: boolean;
  households: number;
  buildYear: number | null;
  /** 좌표 매칭 실패면 null — 통근 계산 불가 */
  lat: number | null;
  lng: number | null;
  /** 최근 12개월 거래건수 — 세대수와 같은 단위(K-apt 단지 전체). 실거래 단지 여럿이 한 K-apt 단지면 합계(#29) */
  deals12m: number;
  /** 합계와 다를 때만: 이 실거래 단지(aptSeq) 자체의 거래건수 */
  ownDeals12m?: number;
  areas: AreaStat[];
  trend: ReturnType<typeof resolveDongTrend>;
  /** 반경 3km 입시·보습 학원 수와 색인 단지 중 상위 % — 단지 좌표가 없으면 null */
  academy: { count: number; topPercent: number } | null;
}

export interface ComplexIndexFile {
  generatedAt: string;
  rtmsGeneratedAt: string;
  months: string[];
  recentMonths: string[];
  complexes: ComplexIndexEntry[];
  stats: {
    rtmsComplexes: number;
    joinedHouseholds: number;
    withCoords: number;
    withAcademy: number;
    /** 부동산원 서울·경기 보충분으로 2차 연결된 실거래 단지 수 */
    joinedViaRebFill?: number;
    /** 거래건수를 같은 K-apt 단지끼리 합친 실거래 단지 수(#29) */
    dealsMerged?: number;
  };
}

/** juso 레코드 → 도로명주소 키별 평균 좌표(WGS84). 키 형식은 academy roadAddressKey와 같음. */
export function buildCoordIndex(records: JusoRawRecord[]): Map<string, { lat: number; lng: number }> {
  const acc = new Map<string, { x: number; y: number; n: number }>();
  for (const r of records) {
    const key = `${r.sigunguNm.split(" ")[0]}|${r.roadNm}|${r.buildingMainNo}|${r.buildingSubNo}`;
    const a = acc.get(key);
    if (a) {
      a.x += r.x;
      a.y += r.y;
      a.n++;
    } else acc.set(key, { x: r.x, y: r.y, n: 1 });
  }
  const out = new Map<string, { lat: number; lng: number }>();
  for (const [k, a] of acc) out.set(k, tm5179ToWgs84(a.x / a.n, a.y / a.n));
  return out;
}

/** K-apt doroJuso("서울특별시 강남구 삼성로 212") → 좌표. 형식이 다르거나 없으면 null. */
export function coordForDoroJuso(
  doroJuso: string,
  index: Map<string, { lat: number; lng: number }>
): { lat: number; lng: number } | null {
  const key = roadAddressKey(doroJuso);
  return key ? (index.get(key) ?? null) : null;
}

/**
 * 시군구명(juso 형식: "강남구", "성남시 분당구", "화성시 동탄구", "가평군") → REGIONS code.
 * 서울은 구 이름, 경기는 규제지역 목록의 이름과 같으면 그 코드, 시 전체 지정(과천·광명 등)은 시 이름으로,
 * 나머지는 "그 외 경기도 지역"(비규제). 인천은 구분 없이 "인천광역시"(비규제).
 */
export function regionCodeForSigungu(sggCd: string, sggNm: string): string {
  if (sggCd.startsWith("11")) {
    const r = REGIONS.find((x) => x.provinceCode === "seoul" && x.name === `서울 ${sggNm}`);
    if (r) return r.code;
    throw new Error(`서울 구 이름을 REGIONS에서 못 찾음: ${sggNm}`);
  }
  if (sggCd.startsWith("28")) return "incheon";
  const gg = REGIONS.filter((x) => x.provinceCode === "gyeonggi" && x.code !== "gyeonggi-other");
  const exact = gg.find((x) => x.name === sggNm);
  if (exact) return exact.code;
  const city = sggNm.split(" ")[0];
  const wholeCity = gg.find((x) => x.name === city);
  if (wholeCity) return wholeCity.code;
  return "gyeonggi-other";
}

/**
 * 학원 수 백분위 → "상위 몇 %"(작을수록 많음). 모집단은 counts의 키 + extraKeys(0개로 침).
 * 동점은 중간 순위(수치검증반 정의: P=(미만+0.5×동점)/N).
 */
export function academyTopPercents(
  counts: Record<string, number>,
  extraKeys: Iterable<string>
): Map<string, { count: number; topPercent: number }> {
  const keys = new Set(extraKeys);
  for (const k of Object.keys(counts)) keys.add(k);
  const values = [...keys].map((k) => counts[k] ?? 0).sort((a, b) => a - b);
  const n = values.length;
  const out = new Map<string, { count: number; topPercent: number }>();
  for (const k of keys) {
    const c = counts[k] ?? 0;
    const below = lowerBound(values, c);
    const ties = lowerBound(values, c + 1) - below;
    const p = (below + 0.5 * ties) / n; // 백분위(0~1, 클수록 많음)
    out.set(k, { count: c, topPercent: Math.max(0.1, Math.round((1 - p) * 1000) / 10) });
  }
  return out;
}

function lowerBound(sorted: number[], v: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function buildComplexIndex(params: {
  sigungu: SigunguSnapshot[];
  kapt: KaptIndexInput[];
  coordIndex: Map<string, { lat: number; lng: number }>;
  /** 좌표 → 반경 안 입시·보습 학원 수 */
  countAcademies: (p: { lat: number; lng: number }) => number;
}): { complexes: ComplexIndexEntry[]; stats: ComplexIndexFile["stats"] } {
  const { sigungu, kapt, coordIndex, countAcademies } = params;
  const rtms = sigungu.flatMap((s) => s.complexes);
  // 1차: K-apt(서울·경기 파일, API, 인천 부동산원). 2차: 1차에서 안 붙은 단지만 부동산원 서울·경기 보충분(#30·#42)
  const primary = kapt.filter((k) => k.source !== "reb-fill");
  const fill = kapt.filter((k) => k.source === "reb-fill");
  const joined = joinKaptToRtms(rtms, primary);
  const viaFill = fill.length
    ? joinKaptToRtms(
        rtms.filter((r) => !joined.has(r.aptSeq)),
        fill,
        { requireName: true }
      )
    : new Map();
  for (const [seq, j] of viaFill) joined.set(seq, j);
  const kaptByCode = new Map(kapt.map((k) => [k.kaptCode, k]));
  // #29: 실거래에선 여러 단지(aptSeq — "상계주공1(고층)"/"(저층)")인데 세대수는 한 단지 전체인 경우 → 거래건수를 합쳐 회전율에 씀
  const dealsByKapt = new Map<string, number>();
  for (const r of rtms) {
    const j = joined.get(r.aptSeq);
    if (j) dealsByKapt.set(j.kaptCode, (dealsByKapt.get(j.kaptCode) ?? 0) + r.deals12m);
  }

  const complexes: ComplexIndexEntry[] = [];
  let withCoords = 0;
  let withAcademy = 0;
  for (const s of sigungu) {
    const regionCode = regionCodeForSigungu(s.sggCd, s.sggNm);
    const regulated = REGIONS.find((r) => r.code === regionCode)?.regulated ?? false;
    const dongTrend = new Map(s.dongTrends.map((d) => [d.umdNm, d]));
    for (const c of s.complexes) {
      const j = joined.get(c.aptSeq);
      if (!j || j.households <= 0) continue; // 세대수 모르면 500세대 필터·회전율 불가 → 제외
      const k = kaptByCode.get(j.kaptCode);
      const coord =
        (k ? coordForDoroJuso(k.doroJuso, coordIndex) : null) ??
        (k?.lat && k?.lng ? { lat: k.lat, lng: k.lng } : null);
      const ac = coord ? { count: countAcademies(coord), topPercent: 0 } : null; // topPercent는 전체를 다 센 뒤 채움
      if (coord) withCoords++;
      if (ac) withAcademy++;
      complexes.push({
        aptSeq: c.aptSeq,
        name: c.aptNm,
        sggCd: s.sggCd,
        sggNm: s.sggNm,
        umdNm: c.umdNm,
        regionCode,
        regulated,
        households: j.households,
        buildYear: c.buildYear,
        lat: coord?.lat ?? null,
        lng: coord?.lng ?? null,
        deals12m: dealsByKapt.get(j.kaptCode) ?? c.deals12m,
        ...(dealsByKapt.get(j.kaptCode) !== c.deals12m ? { ownDeals12m: c.deals12m } : {}),
        areas: c.areas,
        trend: resolveDongTrend(dongTrend.get(c.umdNm), s.sigunguTrend),
        academy: ac,
      });
    }
  }
  const tops = academyTopPercents(
    Object.fromEntries(complexes.filter((c) => c.academy).map((c) => [c.aptSeq, c.academy!.count])),
    []
  );
  for (const c of complexes) if (c.academy) c.academy.topPercent = tops.get(c.aptSeq)!.topPercent;
  return {
    complexes,
    stats: {
      rtmsComplexes: rtms.length,
      joinedHouseholds: complexes.length,
      withCoords,
      withAcademy,
      joinedViaRebFill: viaFill.size,
      dealsMerged: complexes.filter((c) => c.ownDeals12m !== undefined).length,
    },
  };
}
