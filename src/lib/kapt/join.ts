/**
 * RTMS 단지(aptSeq) ↔ K-apt 단지(kaptCode) 연결. 세대수(회전율·500세대 필터)를 붙이기 위한 것.
 *
 * 순서(앞에서 정해지면 뒤는 안 봄):
 *  0. 도로명주소(시군구코드|도로명|본번|부번) 일치 — RTMS 단지의 거래 도로명 키 중 하나라도 맞으면.
 *     서울시 공동주택 파일은 지번이 없어서 이 단계가 사실상 유일한 주소 연결(2026-12-21).
 *     같은 주소에 분양·임대가 코드 2개로 따로 있는 경우가 많아(남산타운 분양 3,118/임대 2,034)
 *     임대로 보이는 이름은 빼고 고른다 — 실거래는 분양분에서 일어남.
 *  1. 시군구코드 + 법정동 + 지번 완전일치, 후보가 1개일 때
 *  2. 같은 키에 후보가 여러 개면 이름으로 하나를 고름
 *  3. 시군구코드 + 법정동 + 지번 본번(“-” 앞)일치, 후보 1개
 *  4. 시군구코드 + 법정동 + 이름 일치, 후보 1개
 * 이름 비교는 공백·끝 괄호·“아파트”만 지우고 끝의 “N단지”를 “N”으로 맞춘다(“상계주공7단지” = “상계주공7”).
 * 이름 부분일치는 쓰지 않는다 — 실측에서 “신내두산”↔“신내대림” 같은 오연결이 나옴. 차수(“1차”)는 지우지 않는다 —
 * 세대수는 단지마다 달라서, 다른 차수를 합치면 세대수가 틀린 값으로 붙기 때문.
 */

export interface KaptJoinInput {
  kaptCode: string;
  kaptName: string;
  bjdCode: string;
  households: number;
  umdNm: string;
  jibun: string;
  /** 도로명주소 전체("서울특별시 동작구 서달로 83") — 없으면 도로명 단계 생략 */
  doroJuso?: string;
}

export interface RtmsJoinInput {
  aptSeq: string;
  sggCd: string;
  aptNm: string;
  umdNm: string;
  jibun: string;
  roadKeys?: string[];
}

export type JoinMethod = "road" | "jibun" | "jibun+name" | "mainJibun" | "name";

export interface JoinResult {
  kaptCode: string;
  households: number;
  method: JoinMethod;
}

export function joinName(name: string): string {
  let s = name.replace(/\s+/g, "");
  let prev: string;
  do {
    prev = s;
    s = s.replace(/\([^)]*\)$/, "");
  } while (s !== prev);
  return s.replace(/아파트$/, "").replace(/(\d+)단지$/, "$1");
}

const RENTAL_NAME = /임대|^SH|국민임대|행복주택|청년주택|공공지원/;
export function isRentalName(name: string): boolean {
  return RENTAL_NAME.test(name.replace(/\s+/g, ""));
}

/**
 * 도로명주소 → 연결 키 "시군구코드|도로명|본번|부번". 형식은 rtms/parseXml.ts rtmsRoadKey와 같아야 한다.
 * 주소 안의 마지막 “…로/길 + 번호”를 쓴다(“서울특별시 영등포구 양평동1가 선유서로24길 6” → 선유서로24길 6).
 */
export function roadKeyFromAddress(sggCd: string, address: string | undefined): string {
  if (!sggCd || !address) return "";
  const ms = [...address.matchAll(/(\S+(?:로|길))\s+(\d+)(?:-(\d+))?/g)];
  if (!ms.length) return "";
  const m = ms[ms.length - 1];
  return `${sggCd}|${m[1]}|${parseInt(m[2], 10)}|${m[3] ? parseInt(m[3], 10) : 0}`;
}

/** 같은 주소 후보 여럿 → 임대 제외 → 하나면 그것, 아니면 이름 완전일치 하나 */
function pickByAddress(cands: KaptJoinInput[], name: string): KaptJoinInput | null {
  if (cands.length === 1) return cands[0];
  const sale = cands.filter((k) => !isRentalName(k.kaptName));
  const pool = sale.length ? sale : cands;
  if (pool.length === 1) return pool[0];
  const named = pool.filter((k) => joinName(k.kaptName) === name);
  return named.length === 1 ? named[0] : null;
}

function mainJibun(jibun: string): string {
  return jibun.split("-")[0];
}

function pushMap<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const arr = m.get(k);
  if (arr) arr.push(v);
  else m.set(k, [v]);
}

/**
 * opts.requireName: 어느 단계로 찾든 이름(joinName)이 같을 때만 연결하고 임대 이름은 뺀다.
 * 부동산원 보충분(2차 연결)용 — 부동산원은 한 필지의 여러 단지를 한 단지로 묶어 둔 경우가 있어
 * (월계동 미성·미륭·삼호3 → "미성" 하나) 지번만 맞으면 다른 단지 세대수가 붙는다(2026-12-22 실측).
 */
export function joinKaptToRtms(
  rtms: RtmsJoinInput[],
  kapt: KaptJoinInput[],
  opts: { requireName?: boolean } = {}
): Map<string, JoinResult> {
  if (opts.requireName) kapt = kapt.filter((k) => !isRentalName(k.kaptName));
  const byJibun = new Map<string, KaptJoinInput[]>();
  const byMain = new Map<string, KaptJoinInput[]>();
  const byName = new Map<string, KaptJoinInput[]>();
  const byRoad = new Map<string, KaptJoinInput[]>();
  for (const k of kapt) {
    const sgg = k.bjdCode.slice(0, 5);
    const rk = roadKeyFromAddress(sgg, k.doroJuso);
    if (rk) pushMap(byRoad, rk, k);
    if (!k.umdNm) continue;
    if (k.jibun) {
      pushMap(byJibun, `${sgg}|${k.umdNm}|${k.jibun}`, k);
      pushMap(byMain, `${sgg}|${k.umdNm}|${mainJibun(k.jibun)}`, k);
    }
    pushMap(byName, `${sgg}|${k.umdNm}|${joinName(k.kaptName)}`, k);
  }

  const out = new Map<string, JoinResult>();
  const hit = (r: RtmsJoinInput, k: KaptJoinInput, method: JoinMethod): boolean => {
    if (opts.requireName && joinName(k.kaptName) !== joinName(r.aptNm)) return false;
    out.set(r.aptSeq, { kaptCode: k.kaptCode, households: k.households, method });
    return true;
  };

  for (const r of rtms) {
    const name = joinName(r.aptNm);
    let roadHit: KaptJoinInput | null = null;
    for (const rk of r.roadKeys ?? []) {
      const cands = byRoad.get(rk);
      const k = cands ? pickByAddress(cands, name) : null;
      if (k) {
        roadHit = k;
        break;
      }
    }
    if (roadHit && hit(r, roadHit, "road")) continue;
    const exact = r.jibun ? byJibun.get(`${r.sggCd}|${r.umdNm}|${r.jibun}`) : undefined;
    if (exact?.length === 1 && hit(r, exact[0], "jibun")) continue;
    if (exact && exact.length > 1) {
      const named = exact.filter((k) => joinName(k.kaptName) === name);
      if (named.length === 1 && hit(r, named[0], "jibun+name")) continue;
    }
    const main = r.jibun ? byMain.get(`${r.sggCd}|${r.umdNm}|${mainJibun(r.jibun)}`) : undefined;
    if (main?.length === 1 && hit(r, main[0], "mainJibun")) continue;
    const byNm = byName.get(`${r.sggCd}|${r.umdNm}|${name}`);
    if (byNm?.length === 1) hit(r, byNm[0], "name");
    else if (byNm && byNm.length > 1) {
      // 같은 이름이 분양·임대로 갈린 경우("DMC래미안클라시스" / "…(분양)")
      const sale = byNm.filter((k) => !isRentalName(k.kaptName));
      const tagged = sale.filter((k) => /분양/.test(k.kaptName));
      const one = sale.length === 1 ? sale[0] : tagged.length === 1 ? tagged[0] : null;
      if (one) hit(r, one, "name");
    }
  }
  return out;
}
