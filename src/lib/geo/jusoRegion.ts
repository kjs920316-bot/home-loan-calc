/**
 * juso.go.kr 위치정보요약DB는 시도별로 파일이 나뉘어 있고(entrc_<region>.txt), 전체(17개 시도) 합치면
 * 877MB라 한 번에 다루기 부담스럽습니다. 베타는 매매 수요가 실제로 몰려있는 **서울/경기/인천만** 지원하고(인천은 2026-12-21 추가),
 * 수요가 확인되면 이 매핑에 지역을 추가하는 식으로 확장하기로 결정했습니다(plan 파일 참고, 2026-12-18).
 */
export type JusoRegionKey = "seoul" | "gyunggi" | "incheon";

// 법정동코드/시군구코드(LAWD_CD) 앞 2자리 = 시도 코드.
const SIDO_PREFIX_TO_REGION: Record<string, JusoRegionKey> = {
  "11": "seoul",
  "41": "gyunggi",
  "28": "incheon",
};

/** 해당 LAWD_CD(5자리 시군구코드)가 베타에서 지원하는 지역이면 region key를, 아니면 null을 반환합니다. */
export function resolveJusoRegion(lawdCd: string): JusoRegionKey | null {
  return SIDO_PREFIX_TO_REGION[lawdCd.slice(0, 2)] ?? null;
}

/** juso.go.kr에서 받은 원본 파일명 그대로 사용합니다(Cloud Storage에 같은 이름으로 올려둘 것). */
export function jusoFileName(region: JusoRegionKey): string {
  return `entrc_${region}.txt`;
}
