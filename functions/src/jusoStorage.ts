import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { getStorage } from "firebase-admin/storage";
import { JusoRawRecord, parseJusoBuffer } from "./lib/geo/jusoParser";
import { JusoRegionKey, jusoFileName, resolveJusoRegion } from "./lib/geo/jusoRegion";

// Cloud Storage 기본 버킷 안에서 juso 파일을 모아두는 경로. 올릴 때도 이 경로를 그대로 써야 함.
const STORAGE_PREFIX = "juso/";

/**
 * Cloud Storage에 올려둔 juso.go.kr 위치정보요약DB 파일(베타: 서울/경기/인천, jusoRegion.ts 참고)에서
 * 요청된 LAWD_CD(5자리 시군구코드)에 해당하는 레코드만 걸러서 반환합니다.
 *
 * 주의: 파일 전체(서울 71MB, 경기 140MB)를 매번 통째로 내려받아 디코딩합니다 — 호출량이 늘면
 * 메모리/응답시간 문제가 생길 수 있어 캐싱이 필요하지만, 990원짜리 저빈도 기능이라 지금은
 * 요청마다 새로 받는 단순한 방식으로 시작합니다. 이 함수를 호출하는 Cloud Function은 경기 파일
 * 기준 메모리 여유를 위해 기본 256Mi보다 큰 메모리 설정이 필요할 수 있습니다(실측 전까지는 추정).
 */
export async function fetchJusoRecordsForLawdCd(lawdCd: string): Promise<JusoRawRecord[]> {
  const region = resolveJusoRegion(lawdCd);
  if (!region) {
    throw new Error(`아직 지원하지 않는 지역입니다(LAWD_CD=${lawdCd}). 베타는 서울/경기/인천만 지원합니다.`);
  }

  const records = await fetchAllJusoRecords(region);
  return records.filter((r) => r.bjdCode.startsWith(lawdCd));
}

/** 시도 파일 하나의 전체 레코드. 경기(103만 행)는 메모리를 많이 쓰니 호출하는 함수의 메모리 설정에 주의. */
export async function fetchAllJusoRecords(region: JusoRegionKey): Promise<JusoRawRecord[]> {
  const path = `${STORAGE_PREFIX}${jusoFileName(region)}`;
  const file = getStorage().bucket().file(path);
  // Storage에 없고 배포 패키지에 압축본이 있으면(functions/data/<파일명>.gz, git 제외) 한 번 올려 두고 쓴다.
  const bundled = join(__dirname, "..", "data", `${jusoFileName(region)}.gz`);
  const [exists] = await file.exists();
  if (!exists && existsSync(bundled)) {
    await file.save(gunzipSync(readFileSync(bundled)), { contentType: "text/plain" });
    console.log(`[juso] ${path} 업로드(배포 패키지 압축본)`);
  }
  const [buffer] = await file.download();
  return parseJusoBuffer(buffer);
}
