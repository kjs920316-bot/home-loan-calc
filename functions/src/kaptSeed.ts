import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getStorage } from "firebase-admin/storage";
import type { KaptBasic } from "./lib/kapt/client";
import { mergeSeed, type SeedBasic } from "./lib/kapt/seed";
import { KAPT_CACHE_PATH, type KaptCacheFile } from "./kaptBatch";

/** 공개 파일로 만든 세대수 seed. 만드는 법: scripts/build-kapt-seed.ts. functions/data는 배포 패키지에 그대로 포함된다. */
const SEED_PATH = join(__dirname, "..", "data", "kapt-seed.json");

interface SeedFile {
  generatedAt: string;
  sources: Record<string, { rows: number; used: number; latest: string }>;
  complexes: SeedBasic[];
}

let cached: Map<string, SeedBasic> | null = null;

export function loadKaptSeed(): Map<string, SeedBasic> {
  if (cached) return cached;
  const file = JSON.parse(readFileSync(SEED_PATH, "utf8")) as SeedFile;
  cached = new Map(file.complexes.map((c) => [c.kaptCode, c]));
  console.log(`[kaptSeed] ${cached.size} complexes, generated ${file.generatedAt}, ${JSON.stringify(file.sources)}`);
  return cached;
}

/** API 캐시 + seed를 합친 단지 기본정보(색인·연결용). 캐시 파일이 옛 형식(list 없음)이면 seed와 캐시 코드 전체를 목록으로 쓴다. */
export async function loadMergedKapt(): Promise<{ kapt: KaptBasic[]; listCount: number; fromApi: number; fromSeed: number }> {
  const [buf] = await getStorage().bucket().file(KAPT_CACHE_PATH).download();
  const cache = JSON.parse(buf.toString("utf8")) as KaptCacheFile;
  const seed = loadKaptSeed();
  const list = cache.list ?? [
    ...new Map([...seed.values(), ...Object.values(cache.complexes)].map((c) => [c.kaptCode, { kaptCode: c.kaptCode, bjdCode: c.bjdCode }])).values(),
  ];
  const { merged, fromApi, fromSeed } = mergeSeed(list, cache.complexes, seed);
  return { kapt: Object.values(merged), listCount: list.length, fromApi, fromSeed };
}
