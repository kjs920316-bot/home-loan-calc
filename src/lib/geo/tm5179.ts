import proj4 from "proj4";

/**
 * juso.go.kr(행정안전부 주소기반산업지원서비스) "위치정보요약DB"의 X/Y 좌표계 변환.
 *
 * 출처: juso.go.kr 위치정보요약DB 상세 페이지에 "좌표계(ITRF2000), 기준타원체(GRS80)"라고
 * 명시돼 있음. 여기에 더해, 같은 페이지의 공식 샘플 행(세종시 반곡동, X=983296.17,
 * Y=1833330.97)의 좌표값 자릿수를 EPSG:5179(Korea 2000 / Unified CS — lat_0=38,
 * lon_0=127.5, k=0.9996, x_0=1,000,000, y_0=2,000,000, GRS80) 정의로 역산하면 실제
 * 세종시 반곡동 위경도(약 36.48N, 127.29E)와 맞아떨어짐 — 추측이 아니라 공식 명세 문구와
 * EPSG 공식 정의를 교차검증한 결과. (옛 "중부원점" 3·4계 좌표계(EPSG:5174/5181 등)는
 * false_easting/northing이 훨씬 작아서(보통 20만대) 이 정도 자릿수(98만대)가 나올 수 없음.)
 *
 * Korea 2000(=KGD2002) 측지계는 ITRF 기반이라 WGS84와 실용상 거의 일치(수 cm 이내 차이)해서
 * 별도 datum shift(towgs84) 없이 타원체만 맞춰 변환해도 이 용도(동네 단위 직선거리 비교)엔
 * 충분히 정확합니다.
 */
const EPSG_5179 =
  "+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +units=m +no_defs";
const WGS84 = "+proj=longlat +datum=WGS84 +no_defs";

export function tm5179ToWgs84(x: number, y: number): { lat: number; lng: number } {
  const [lng, lat] = proj4(EPSG_5179, WGS84, [x, y]);
  return { lat, lng };
}
