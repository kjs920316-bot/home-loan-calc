import { getStorage } from "firebase-admin/storage";
import { fetchAllJusoRecords } from "./jusoStorage";
import { fetchAllAcademyItems } from "./lib/academy/client";
import { examPrepPoints, makeRadiusCounter, type LatLng } from "./lib/academy/radius";
import { JusoRegionKey } from "./lib/geo/jusoRegion";
import {
  ComplexIndexEntry,
  ComplexIndexFile,
  buildComplexIndex,
  buildCoordIndex,
} from "./lib/premium/complexIndex";
import { RTMS_SNAPSHOT_PATH, RtmsSnapshotFile } from "./rtmsBatch";
import { INCHEON_OLD_GU } from "./lib/kapt/seed";
import { loadMergedKapt } from "./kaptSeed";

/**
 * 주 1회 단지 색인 생성: RTMS 스냅샷 + K-apt 세대수 + juso 좌표 + NEIS 학원(반경 3km)을 합쳐
 * cache/index/latest.json 하나로 저장. 요청 시엔 이 파일만 읽는다.
 * 메모리: juso 경기 103만 행 처리 때 1.1GB(2026-12-19 실측) → 시도별로 순서대로 처리하고 4GiB로 둠.
 */
export const COMPLEX_INDEX_PATH = "cache/index/latest.json";

const REGIONS: { juso: JusoRegionKey; atpt: string; oldGu?: Record<string, string[]> }[] = [
  { juso: "seoul", atpt: "B10" },
  { juso: "gyunggi", atpt: "J10" },
  { juso: "incheon", atpt: "E10", oldGu: INCHEON_OLD_GU },
];

async function readJson<T>(path: string): Promise<T> {
  const [buf] = await getStorage().bucket().file(path).download();
  return JSON.parse(buf.toString("utf8")) as T;
}

export async function runComplexIndexBatch(neisApiKey: string, now = new Date()) {
  const startedAt = Date.now();
  const snap = await readJson<RtmsSnapshotFile>(RTMS_SNAPSHOT_PATH);
  const kmerged = await loadMergedKapt();

  const coordIndex = new Map<string, { lat: number; lng: number }>();
  const academyPoints: LatLng[] = [];
  let academyUnresolved = 0;
  let neisCalls = 0;
  const academyByRegion: Record<string, { points: number; unresolved: number }> = {};
  for (const r of REGIONS) {
    // 시도 하나씩: 다 쓰고 나면 records 참조를 놓아 GC되게 함
    const records = await fetchAllJusoRecords(r.juso);
    for (const [k, v] of buildCoordIndex(records)) coordIndex.set(k, v);
    const { items, pagesFetched } = await fetchAllAcademyItems({ apiKey: neisApiKey, atptCode: r.atpt });
    neisCalls += pagesFetched;
    const { points, unresolved } = examPrepPoints(items, coordIndex, r.oldGu);
    for (const p of points) academyPoints.push(p);
    academyUnresolved += unresolved;
    academyByRegion[r.juso] = { points: points.length, unresolved };
  }

  const { complexes, stats } = buildComplexIndex({
    sigungu: snap.sigungu,
    kapt: kmerged.kapt,
    coordIndex,
    countAcademies: makeRadiusCounter(academyPoints),
  });
  const file: ComplexIndexFile = {
    generatedAt: now.toISOString(),
    rtmsGeneratedAt: snap.generatedAt,
    months: snap.months,
    recentMonths: snap.recentMonths,
    complexes,
    stats,
  };
  const json = JSON.stringify(file);
  await getStorage().bucket().file(COMPLEX_INDEX_PATH).save(json, { contentType: "application/json" });
  return {
    ...stats,
    kaptTotal: kmerged.kapt.length,
    kaptFromApi: kmerged.fromApi,
    kaptFromSeed: kmerged.fromSeed,
    kaptListCount: kmerged.listCount,
    households500plus: complexes.filter((c) => c.households >= 500).length,
    academyPoints: academyPoints.length,
    academyUnresolved,
    neisCalls,
    academyByRegion,
    incheon: complexes.filter((c) => c.regionCode === "incheon").length,
    incheon500plus: complexes.filter((c) => c.regionCode === "incheon" && c.households >= 500).length,
    sizeMb: Math.round((json.length / 1024 / 1024) * 100) / 100,
    memoryRssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    elapsedMs: Date.now() - startedAt,
  };
}

// 요청 함수용: 인스턴스가 살아 있는 동안 10분간 재사용
let cached: { at: number; entries: ComplexIndexEntry[]; file: ComplexIndexFile } | null = null;
export async function loadComplexIndex(): Promise<ComplexIndexFile> {
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.file;
  const file = await readJson<ComplexIndexFile>(COMPLEX_INDEX_PATH);
  cached = { at: Date.now(), entries: file.complexes, file };
  return file;
}
