/**
 * K-apt 세대수 seed — API 대신 공개 파일로 미리 채우는 단지 기본정보(2026-12-21).
 *
 * K-apt 기본정보 API는 하루 5,000건이고 실측상 약 40건마다 차단돼서(04 HTTP_ERROR) 9,100여 단지를
 * 다 받기 어렵다. 그래서 같은 K-apt 원천을 다시 공개한 파일 두 개로 대부분을 채운다:
 *  - 서울: 서울 열린데이터광장 "서울시 공동주택 아파트 정보"(OA-15818, 이용허락범위 제한 없음).
 *    apt_cd = K-apt 단지코드, tnohsh = 전체세대수, WGS84 좌표, 도로명주소. **지번 없음** → 도로명 연결.
 *  - 경기: "경기도_공동주택관련정보"(data.go.kr 15117911 / 경기데이터드림, 이용허락범위 제한 없음).
 *    단지코드·세대수·법정동주소(K-apt kaptAddr 형식, 지번 포함)·도로명주소. 월별 누적 → 단지별 최신 행.
 *  - 인천: 한국부동산원 단지 파일(data.go.kr 15106861, 전국, 이용허락범위 제한 없음). K-apt 코드가 없어
 *    자체 코드("REB-…")를 쓴다. 주소의 구는 2026-07 개편 전 이름이라 juso의 법정동으로 현재 구를 정한다.
 * 파일에 없거나 세대수가 0인 단지만 API로 받는다(functions/src/kaptBatch.ts).
 */
import { parseKaptAddr, type KaptBasic } from "./client";
import { BETA_SIGUNGU_CODES } from "../rtms/sigunguCodes";

export interface SeedBasic extends KaptBasic {
  /** 원본 파일 기준 시점(서울: 수정일 YYYY-MM-DD, 경기: 발생년월 YYYYMM, 인천: 빈 값) */
  sourceDate: string;
}

const SEOUL_SGG = new Map(BETA_SIGUNGU_CODES.filter((s) => s.sggCd.startsWith("11")).map((s) => [s.sggNm, s.sggCd]));

/** 서울시 파일 DATA 1행 → SeedBasic. 단지코드·세대수·시군구가 없으면 null */
export function seoulRowToSeed(r: Record<string, unknown>): SeedBasic | null {
  const code = String(r.apt_cd ?? "").trim();
  const households = Number(r.tnohsh) || 0;
  const sggCd = SEOUL_SGG.get(String(r.sgg_addr ?? "").trim());
  if (!code || households <= 0 || !sggCd) return null;
  const lat = Number(r.ycrd);
  const lng = Number(r.xcrd);
  const okCoord = Number.isFinite(lat) && Number.isFinite(lng) && lat > 33 && lat < 39 && lng > 124 && lng < 132;
  const modified = Number(r.mdfcn_ymd);
  const useAprv = Number(r.use_aprv_ymd);
  const ymd = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
  return {
    kaptCode: code,
    kaptName: String(r.apt_nm ?? ""),
    // 파일에 법정동코드가 없어서 시군구코드 + 0. 연결 코드는 앞 5자리(시군구)만 씀.
    bjdCode: `${sggCd}00000`,
    households,
    umdNm: String(r.emd_addr ?? "").trim(),
    jibun: "",
    doroJuso: String(r.apt_rdn_addr ?? "").trim(),
    useDate: Number.isFinite(useAprv) && useAprv > 0 ? ymd(useAprv).replace(/-/g, "") : "",
    ...(okCoord ? { lat, lng } : {}),
    source: "seoul-file",
    sourceDate: Number.isFinite(modified) && modified > 0 ? ymd(modified) : "",
  };
}

/** 경기 CSV 행들(헤더 이름 키) → 단지코드별 최신 발생년월 행 → SeedBasic */
export function ggRowsToSeed(rows: Record<string, string>[]): SeedBasic[] {
  const latest = new Map<string, Record<string, string>>();
  for (const r of rows) {
    const code = (r["단지코드"] ?? "").trim();
    if (!code) continue;
    const prev = latest.get(code);
    if (!prev || (r["발생년월"] ?? "") > (prev["발생년월"] ?? "")) latest.set(code, r);
  }
  const out: SeedBasic[] = [];
  for (const [code, r] of latest) {
    const households = Math.round(Number(r["세대수"]) || 0);
    const bjdCode = (r["법정동코드"] ?? "").trim();
    if (households <= 0 || !/^41\d{8}$/.test(bjdCode)) continue;
    const { umdNm, jibun } = parseKaptAddr(r["법정동주소"] ?? "");
    out.push({
      kaptCode: code,
      kaptName: (r["단지명"] ?? "").trim(),
      bjdCode,
      households,
      umdNm,
      jibun,
      doroJuso: (r["도로명주소"] ?? "").trim(),
      useDate: (r["사용승인일"] ?? "").trim(),
      source: "gg-file",
      sourceDate: (r["발생년월"] ?? "").trim(),
    });
  }
  return out;
}

/** 2026-07-01 인천 개편: 옛 구 이름 → 현재 구 후보. 나머지 구는 이름이 그대로다. */
export const INCHEON_OLD_GU: Record<string, string[]> = {
  중구: ["제물포구", "영종구"],
  동구: ["제물포구"],
  서구: ["서해구", "검단구"],
  남구: ["미추홀구"],
};

/**
 * 부동산원 단지 행 → 인천 아파트 SeedBasic. dongs = juso 인천의 "법정동(또는 읍면)" → 현재 구 목록.
 * 같은 동 이름이 두 구에 있으면(금곡동·오류동) 옛 구 이름으로 고르고, 그래도 하나로 안 정해지면 버린다.
 */
export function incheonRowsToSeed(
  rows: Record<string, string>[],
  dongs: Map<string, { sggCd: string; sggNm: string }[]>
): SeedBasic[] {
  const out: SeedBasic[] = [];
  for (const r of rows) {
    const addr = (r["주소"] ?? "").trim();
    const households = Number(r["세대수"]) || 0;
    if (!addr.startsWith("인천") || (r["단지종류"] ?? "").trim() !== "1" || households <= 0) continue;
    const { umdNm, jibun } = parseKaptAddr(addr);
    if (!umdNm) continue;
    let cands = dongs.get(umdNm.split(" ")[0]) ?? [];
    if (cands.length > 1) {
      const gu = addr.split(/\s+/)[1];
      const now = INCHEON_OLD_GU[gu] ?? [gu];
      cands = cands.filter((c) => now.includes(c.sggNm));
    }
    if (cands.length !== 1) continue;
    const road = (r["도로명주소"] ?? "").trim();
    out.push({
      kaptCode: `REB-${(r["단지고유번호"] ?? "").trim()}`,
      kaptName: (r["단지명_공시가격"] || r["단지명_건축물대장"] || r["단지명_도로명주소"] || "").trim(),
      bjdCode: `${cands[0].sggCd}00000`,
      households,
      umdNm,
      jibun,
      doroJuso: road ? `인천광역시 ${cands[0].sggNm} ${road}` : "",
      useDate: (r["사용승인일"] ?? "").replace(/-/g, "").trim(),
      source: "reb-file",
      sourceDate: "",
    });
  }
  return out;
}

/** 따옴표 있는 CSV까지 처리하는 최소 파서(경기 CSV용). 첫 줄 = 헤더 */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else q = false;
      } else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows;
  if (!header) return [];
  const h = header.map((x) => x.replace(/^\uFEFF/, "").trim());
  return body.map((cells) => Object.fromEntries(h.map((k, i) => [k, cells[i] ?? ""])));
}

/**
 * seed + API 캐시 + 현재 K-apt 목록 → 쓸 기본정보. API 값이 있으면 API 우선(지번이 있고 더 최신).
 * 목록의 bjdCode가 있으면 그걸로 덮는다 — 화성시처럼 행정구역이 바뀐 곳은 파일(2026-05) 코드가 옛 코드일 수 있음.
 * 목록에 없는 코드는 버린다(폐지·통합 단지). 단 부동산원 단지(인천)는 K-apt 목록과 무관하므로 항상 넣는다.
 */
export function mergeSeed<T extends KaptBasic>(
  list: { kaptCode: string; bjdCode: string }[],
  api: Record<string, T>,
  seed: Map<string, SeedBasic>
): { merged: Record<string, KaptBasic>; fromApi: number; fromSeed: number } {
  const merged: Record<string, KaptBasic> = {};
  let fromApi = 0;
  let fromSeed = 0;
  for (const l of list) {
    const a = api[l.kaptCode];
    const s = seed.get(l.kaptCode);
    if (a && a.households > 0) {
      // API에 도로명이 없으면 seed 값으로 보충, 좌표도 보충
      merged[l.kaptCode] = { ...a, doroJuso: a.doroJuso || s?.doroJuso || "", ...(s?.lat ? { lat: s.lat, lng: s.lng } : {}) };
      fromApi++;
    } else if (s) {
      merged[l.kaptCode] = { ...s, bjdCode: l.bjdCode && l.bjdCode.length === 10 ? l.bjdCode : s.bjdCode };
      fromSeed++;
    } else if (a) merged[l.kaptCode] = a;
  }
  for (const s of seed.values()) {
    if (s.source !== "reb-file" || merged[s.kaptCode]) continue;
    merged[s.kaptCode] = s;
    fromSeed++;
  }
  return { merged, fromApi, fromSeed };
}
