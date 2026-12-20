// 두 위경도 좌표 사이의 직선거리(대권거리)를 구하는 Haversine 공식.
// 정밀한 경로가 아니라 "비교용 근접도"가 목적이라 길찾기 API 없이 이걸로 충분하다고 판단했습니다.
const EARTH_RADIUS_METERS = 6_371_000;

export type LatLng = { lat: number; lng: number };

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));

  return EARTH_RADIUS_METERS * c;
}
