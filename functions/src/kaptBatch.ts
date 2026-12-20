import { getStorage } from "firebase-admin/storage";
import { KaptApiError, KaptBasic, fetchKaptBasic, fetchSidoKaptList } from "./lib/kapt/client";

/**
 * 서울·경기 K-apt 단지 세대수 캐시(월 1회). 단지 수만큼(약 9,100건) 기본정보를 호출해야 하는데
 * 개발계정 일일 트래픽 한도를 아직 확인하지 못해서, 쿼터 오류가 나면 거기서 멈추고 지금까지 받은 것을
 * 저장한다. 다음 실행은 캐시에 없는 단지부터 이어서 받는다(이어받기).
 */
export const KAPT_CACHE_PATH = "cache/kapt/latest.json";

interface CachedBasic extends KaptBasic {
  fetchedAt: string;
}

export interface KaptCacheFile {
  updatedAt: string;
  complexes: Record<string, CachedBasic>;
  listCount: number;
}

const CONCURRENCY = 2;
/**
 * 호출 간격. 기본정보 API 일일 한도는 5,000건(data.go.kr 활용신청 상세, 2026-12-20 확인)이고
 * 실패한 호출도 한도에서 빠지는 것으로 보임(2026-12-20: 5,000호출 중 성공 61건 후 일일 한도 도달).
 * 초당 한도 공식 수치는 미확인 → 초당 2회로 시작하고, 초당 한도에 걸리면 간격을 두 배로 늘린다.
 */
const START_INTERVAL_MS = 500;
const MAX_INTERVAL_MS = 4000;
/** 일일 한도 5,000 중 목록 조회·수동 테스트 여유분을 남긴다 */
export const KAPT_DAILY_CALL_BUDGET = 4800;
/** 함수 timeout(1800s) 전에 멈추고 저장 */
const TIME_BUDGET_MS = 1500_000;
const SAVE_EVERY = 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const REFRESH_AFTER_DAYS = 30;

async function loadCache(): Promise<KaptCacheFile | null> {
  const file = getStorage().bucket().file(KAPT_CACHE_PATH);
  const [exists] = await file.exists();
  if (!exists) return null;
  const [buf] = await file.download();
  return JSON.parse(buf.toString("utf8")) as KaptCacheFile;
}

export async function runKaptBatch(apiKey: string, maxCalls = KAPT_DAILY_CALL_BUDGET, now = new Date()) {
  const startedAt = Date.now();
  const list = [...(await fetchSidoKaptList(apiKey, "11")), ...(await fetchSidoKaptList(apiKey, "41"))];
  const prev = await loadCache();
  const complexes: Record<string, CachedBasic> = {};
  const listed = new Set(list.map((l) => l.kaptCode));
  for (const [code, c] of Object.entries(prev?.complexes ?? {})) if (listed.has(code)) complexes[code] = c;

  const staleMs = REFRESH_AFTER_DAYS * 86400_000;
  // 캐시에 없는 단지 먼저, 그다음 오래된 순
  const todo = list
    .map((l) => l.kaptCode)
    .filter((code) => !complexes[code] || now.getTime() - Date.parse(complexes[code].fetchedAt) > staleMs)
    .sort((a, b) => (complexes[a] ? Date.parse(complexes[a].fetchedAt) : 0) - (complexes[b] ? Date.parse(complexes[b].fetchedAt) : 0))
    .slice(0, maxCalls);

  let calls = 0;
  let errors = 0;
  let throttled = 0;
  const errorKinds: Record<string, number> = {};
  const errorSamples: string[] = [];
  let stoppedBy: string | null = null;
  const queue = [...todo];
  const retries = new Map<string, number>();
  // 초당 요청 한도가 있어서(첫 실행에서 8동시로 429 발생) 호출 시작 간격을 전역으로 띄운다.
  let nextSlot = 0;
  let intervalMs = START_INTERVAL_MS;
  async function waitSlot() {
    const t = Math.max(Date.now(), nextSlot);
    nextSlot = t + intervalMs;
    const d = t - Date.now();
    if (d > 0) await sleep(d);
  }
  async function save() {
    const file: KaptCacheFile = { updatedAt: now.toISOString(), complexes, listCount: list.length };
    await getStorage().bucket().file(KAPT_CACHE_PATH).save(JSON.stringify(file), { contentType: "application/json" });
  }
  let sinceSave = 0;
  async function worker() {
    for (let code = queue.shift(); code && !stoppedBy; code = queue.shift()) {
      if (Date.now() - startedAt > TIME_BUDGET_MS) {
        stoppedBy = "time budget";
        break;
      }
      await waitSlot();
      try {
        calls++;
        const b = await fetchKaptBasic(apiKey, code);
        complexes[code] = { ...b, fetchedAt: now.toISOString() };
        if (++sinceSave >= SAVE_EVERY) {
          sinceSave = 0;
          await save();
        }
      } catch (e) {
        const perSecond = e instanceof KaptApiError && /PER_SECOND|초당/.test(e.message);
        const kind = e instanceof KaptApiError ? `api:${e.resultCode}` : `other:${(e as Error)?.name}`;
        errorKinds[kind] = (errorKinds[kind] ?? 0) + 1;
        if (errorSamples.length < 5) errorSamples.push(String((e as Error)?.message ?? e).slice(0, 200));
        if (perSecond && (retries.get(code) ?? 0) < 2) {
          // 초당 한도: 잠깐 쉬고 다시 줄 세운다(일일 한도와 다름)
          throttled++;
          retries.set(code, (retries.get(code) ?? 0) + 1);
          intervalMs = Math.min(intervalMs * 2, MAX_INTERVAL_MS);
          nextSlot = Math.max(nextSlot, Date.now() + 2000);
          queue.push(code);
          continue;
        }
        errors++;
        // 22 = 일일 트래픽 초과 — 더 호출해도 실패하니 멈추고 다음 실행에서 이어감
        if (e instanceof KaptApiError && (e.resultCode === "22" || (e.resultCode === "429" && !perSecond) || /일일/.test(e.message))) stoppedBy = e.message;
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await save();

  return {
    listCount: list.length,
    cached: Object.keys(complexes).length,
    remaining: list.length - Object.keys(complexes).length,
    calls,
    errors,
    throttled,
    finalIntervalMs: intervalMs,
    errorKinds,
    errorSamples,
    stoppedBy,
    elapsedMs: Date.now() - startedAt,
  };
}
