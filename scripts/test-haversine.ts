import { haversineDistanceMeters } from "../src/lib/geo/haversine";

type Case = { name: string; a: { lat: number; lng: number }; b: { lat: number; lng: number }; expectedMeters: number; toleranceMeters: number };

const cases: Case[] = [
  {
    name: "같은 지점 -> 거리 0",
    a: { lat: 37.5665, lng: 126.978 },
    b: { lat: 37.5665, lng: 126.978 },
    expectedMeters: 0,
    toleranceMeters: 1,
  },
  {
    name: "위도 1도 차이(적도 포함 어디서나 약 111.32km) -> 약 111,320m",
    a: { lat: 0, lng: 0 },
    b: { lat: 1, lng: 0 },
    expectedMeters: 111_320,
    toleranceMeters: 200,
  },
  {
    name: "적도상 경도 1도 차이 -> 약 111,320m",
    a: { lat: 0, lng: 0 },
    b: { lat: 0, lng: 1 },
    expectedMeters: 111_320,
    toleranceMeters: 200,
  },
  {
    // 서울시청 -> 강남역, 실제 직선거리로 알려진 값(약 9.0~9.3km)과 대조
    name: "서울시청 -> 강남역 직선거리 -> 약 9.0~9.3km",
    a: { lat: 37.5663, lng: 126.9779 }, // 서울시청
    b: { lat: 37.4979, lng: 127.0276 }, // 강남역
    expectedMeters: 9_100,
    toleranceMeters: 400,
  },
];

let failures = 0;
for (const c of cases) {
  const actual = haversineDistanceMeters(c.a, c.b);
  const diff = Math.abs(actual - c.expectedMeters);
  if (diff > c.toleranceMeters) {
    failures += 1;
    console.error(
      `[FAIL] ${c.name} -> 실제=${actual.toFixed(1)}m, 기대=${c.expectedMeters}m (오차허용 ${c.toleranceMeters}m, 실제오차 ${diff.toFixed(1)}m)`
    );
  } else {
    console.log(`[OK] ${c.name} -> ${actual.toFixed(1)}m`);
  }
}

console.log(`\n총 ${cases.length}개 케이스 중 실패 ${failures}개`);
if (failures > 0) process.exit(1);
