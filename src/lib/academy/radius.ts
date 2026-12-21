import { EXAM_PREP_REALM, roadAddressKey } from "./aggregate";
import type { AcademyItem } from "./types";

/**
 * 단지 반경 안 입시·보습 학원 수(사용자 결정 2026-12-21: 학원 차량으로 다니므로 동 단위는 좁고, 구 전체는 넓이 차가 큼).
 * 주간 색인 배치에서 단지마다 한 번만 세어 저장하므로 리포트 요청 때는 계산이 없다.
 */
export const ACADEMY_RADIUS_KM = 3;

export interface LatLng {
  lat: number;
  lng: number;
}

/** 입시·보습 학원의 좌표. 도로명 키로 못 찾은 학원 수도 돌려준다.
 * oldGu: 개편 전 구 이름 → 현재 구 후보(인천). 있으면 옛 이름으로는 찾지 않는다 — "중구"가 서울 중구와 겹치기 때문. */
export function examPrepPoints(items: AcademyItem[], coordIndex: Map<string, LatLng>, oldGu: Record<string, string[]> = {}): { points: LatLng[]; unresolved: number } {
  const points: LatLng[] = [];
  let unresolved = 0;
  for (const it of items) {
    if (it.realmScNm !== EXAM_PREP_REALM) continue;
    const key = roadAddressKey(it.roadAddress);
    const gu = key?.split("|")[0] ?? "";
    const keys = !key ? [] : oldGu[gu] ? oldGu[gu].map((g) => g + key.slice(gu.length)) : [key];
    const p = keys.map((k) => coordIndex.get(k)).find(Boolean);
    if (p) points.push(p);
    else unresolved++;
  }
  return { points, unresolved };
}

const KM_PER_LAT = 111.2;

/** 격자로 나눠 주변 칸만 보는 반경 카운터(직선거리, 수도권 범위에서 평면 근사). */
export function makeRadiusCounter(points: LatLng[], radiusKm = ACADEMY_RADIUS_KM): (p: LatLng) => number {
  const kmPerLng = KM_PER_LAT * Math.cos((37.5 * Math.PI) / 180);
  const grid = new Map<string, { x: number; y: number }[]>();
  const xy = (p: LatLng) => ({ x: p.lng * kmPerLng, y: p.lat * KM_PER_LAT });
  for (const p of points) {
    const q = xy(p);
    const k = `${Math.floor(q.x / radiusKm)}|${Math.floor(q.y / radiusKm)}`;
    const arr = grid.get(k);
    if (arr) arr.push(q);
    else grid.set(k, [q]);
  }
  const r2 = radiusKm * radiusKm;
  return (p) => {
    const q = xy(p);
    const cx = Math.floor(q.x / radiusKm);
    const cy = Math.floor(q.y / radiusKm);
    let n = 0;
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cy - 1; j <= cy + 1; j++)
        for (const a of grid.get(`${i}|${j}`) ?? []) if ((a.x - q.x) ** 2 + (a.y - q.y) ** 2 <= r2) n++;
    return n;
  };
}
