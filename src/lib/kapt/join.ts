/**
 * RTMS 단지(aptSeq) ↔ K-apt 단지(kaptCode) 연결. 세대수(회전율·500세대 필터)를 붙이기 위한 것.
 *
 * 순서(앞에서 정해지면 뒤는 안 봄):
 *  1. 시군구코드 + 법정동 + 지번 완전일치, 후보가 1개일 때
 *  2. 같은 키에 후보가 여러 개면 이름으로 하나를 고름
 *  3. 시군구코드 + 법정동 + 지번 본번(“-” 앞)일치, 후보 1개
 *  4. 시군구코드 + 법정동 + 이름 일치, 후보 1개
 * 이름 비교는 공백·끝 괄호·“아파트”만 지운다. 차수(“1차”)는 지우지 않는다 —
 * 세대수는 단지마다 달라서, 다른 차수를 합치면 세대수가 틀린 값으로 붙기 때문.
 */

export interface KaptJoinInput {
  kaptCode: string;
  kaptName: string;
  bjdCode: string;
  households: number;
  umdNm: string;
  jibun: string;
}

export interface RtmsJoinInput {
  aptSeq: string;
  sggCd: string;
  aptNm: string;
  umdNm: string;
  jibun: string;
}

export type JoinMethod = "jibun" | "jibun+name" | "mainJibun" | "name";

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
  return s.replace(/아파트$/, "");
}

function mainJibun(jibun: string): string {
  return jibun.split("-")[0];
}

function pushMap<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const arr = m.get(k);
  if (arr) arr.push(v);
  else m.set(k, [v]);
}

export function joinKaptToRtms(rtms: RtmsJoinInput[], kapt: KaptJoinInput[]): Map<string, JoinResult> {
  const byJibun = new Map<string, KaptJoinInput[]>();
  const byMain = new Map<string, KaptJoinInput[]>();
  const byName = new Map<string, KaptJoinInput[]>();
  for (const k of kapt) {
    if (!k.umdNm) continue;
    const sgg = k.bjdCode.slice(0, 5);
    if (k.jibun) {
      pushMap(byJibun, `${sgg}|${k.umdNm}|${k.jibun}`, k);
      pushMap(byMain, `${sgg}|${k.umdNm}|${mainJibun(k.jibun)}`, k);
    }
    pushMap(byName, `${sgg}|${k.umdNm}|${joinName(k.kaptName)}`, k);
  }

  const out = new Map<string, JoinResult>();
  const hit = (r: RtmsJoinInput, k: KaptJoinInput, method: JoinMethod) =>
    out.set(r.aptSeq, { kaptCode: k.kaptCode, households: k.households, method });

  for (const r of rtms) {
    const name = joinName(r.aptNm);
    const exact = r.jibun ? byJibun.get(`${r.sggCd}|${r.umdNm}|${r.jibun}`) : undefined;
    if (exact?.length === 1) {
      hit(r, exact[0], "jibun");
      continue;
    }
    if (exact && exact.length > 1) {
      const named = exact.filter((k) => joinName(k.kaptName) === name);
      if (named.length === 1) {
        hit(r, named[0], "jibun+name");
        continue;
      }
    }
    const main = r.jibun ? byMain.get(`${r.sggCd}|${r.umdNm}|${mainJibun(r.jibun)}`) : undefined;
    if (main?.length === 1) {
      hit(r, main[0], "mainJibun");
      continue;
    }
    const byNm = byName.get(`${r.sggCd}|${r.umdNm}|${name}`);
    if (byNm?.length === 1) hit(r, byNm[0], "name");
  }
  return out;
}
