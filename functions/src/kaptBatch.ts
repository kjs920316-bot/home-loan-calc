import { getStorage } from "firebase-admin/storage";
import { KaptApiError, KaptBasic, KaptListItem, fetchKaptBasic, fetchSidoKaptList } from "./lib/kapt/client";
import { loadKaptSeed } from "./kaptSeed";

/**
 * 서울·경기 K-apt 단지 세대수 캐시(API로 받은 것만). 2026-12-21부터 대부분은 공개 파일 seed(kaptSeed.ts)로 채우고
 * API는 seed에 없는 단지만 조회한다. 색인은 loadMergedKapt()로 둘을 합쳐 쓴다. 단지 수만큼(약 9,100건) 기본정보를 호출해야 하는데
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
  /** 최근 실행의 K-apt 서울·경기 목록(단지코드·법정동코드) — seed와 합칠 때 씀 */
  list?: Pick<KaptListItem, "kaptCode" | "bjdCode">[];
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
/**
 * `04 HTTP_ERROR` 차단 대응(2026-12-21): 실행마다 성공 41~44건 뒤 나머지 전부 04였음 — 짧은 시간에 약 40건을 넘기면
 * 서버가 한동안 막는 것으로 추정(미확인). 04가 연속 BLOCK_STREAK건이면 쉬었다가(1분부터 2배씩, 최대 16분)
 * 1건으로 확인하고, 쉬는 횟수가 MAX_COOLDOWNS를 넘으면 한도를 아끼려고 멈춘다.
 */
const BLOCK_STREAK = 5;
const FIRST_COOLDOWN_MS = 60_000;
const MAX_COOLDOWN_MS = 16 * 60_000;
const MAX_COOLDOWNS = 8;
const REFRESH_AFTER_DAYS = 30;

async function loadCache(): Promise<KaptCacheFile | null> {
  const file = getStorage().bucket().file(KAPT_CACHE_PATH);
  const [exists] = await file.exists();
  if (!exists) return null;
  const [buf] = await file.download();
  return JSON.parse(buf.toString("utf8")) as KaptCacheFile;
}

/** 목록 조회는 연결 시간 초과가 난 적이 있어(2026-12-21) 3번까지 시도하고, 그래도 안 되면 지난 실행의 목록을 쓴다. */
async function fetchListWithRetry(apiKey: string, prev: KaptCacheFile | null): Promise<Pick<KaptListItem, "kaptCode" | "bjdCode">[]> {
  for (let attempt = 1; ; attempt++) {
    try {
      return [...(await fetchSidoKaptList(apiKey, "11")), ...(await fetchSidoKaptList(apiKey, "41"))];
    } catch (e) {
      console.warn(`[kaptBatch] 목록 조회 실패 ${attempt}회: ${String((e as Error)?.message ?? e).slice(0, 200)}`);
      if (attempt >= 3) {
        if (prev?.list?.length) return prev.list;
        throw e;
      }
      await sleep(attempt * 10_000);
    }
  }
}

export async function runKaptBatch(apiKey: string, maxCalls = KAPT_DAILY_CALL_BUDGET, now = new Date()) {
  const startedAt = Date.now();
  const prev = await loadCache();
  const list = await fetchListWithRetry(apiKey, prev);
  const complexes: Record<string, CachedBasic> = {};
  const listed = new Set(list.map((l) => l.kaptCode));
  for (const [code, c] of Object.entries(prev?.complexes ?? {})) if (listed.has(code)) complexes[code] = c;

  const staleMs = REFRESH_AFTER_DAYS * 86400_000;
  const seed = loadKaptSeed();
  // seed에 없고 캐시에도 없는 단지 먼저, 그다음 오래된 순. seed에 있는 단지는 API로 다시 받지 않는다.
  const todo = list
    .map((l) => l.kaptCode)
    .filter((code) => !seed.has(code) || complexes[code])
    .filter((code) => !complexes[code] || now.getTime() - Date.parse(complexes[code].fetchedAt) > staleMs)
    .sort((a, b) => (complexes[a] ? Date.parse(complexes[a].fetchedAt) : 0) - (complexes[b] ? Date.parse(complexes[b].fetchedAt) : 0))
    .slice(0, maxCalls);

  let calls = 0;
  let errors = 0;
  let throttled = 0;
  const errorKinds: Record<string, number> = {};
  const errorSamples: string[] = [];
  let stoppedBy: string | null = null;
  // 진단용: 분 단위 성공/04 기록, 쉬기 기록
  const timeline: Record<number, { ok: number; e04: number }> = {};
  const cooldowns: { atSec: number; ms: number; afterOk: number }[] = [];
  let streak04 = 0;
  let cooldownMs = FIRST_COOLDOWN_MS;
  let okTotal = 0;
  const mark = (k: "ok" | "e04") => {
    const m = Math.floor((Date.now() - startedAt) / 60_000);
    (timeline[m] ??= { ok: 0, e04: 0 })[k]++;
  };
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
    const file: KaptCacheFile = {
      updatedAt: now.toISOString(),
      complexes,
      listCount: list.length,
      list: list.map(({ kaptCode, bjdCode }) => ({ kaptCode, bjdCode })),
    };
    await getStorage().bucket().file(KAPT_CACHE_PATH).save(JSON.stringify(file), { contentType: "application/json" });
  }
  let sinceSave = 0;
  async function worker() {
    for (let code = queue.shift(); code && !stoppedBy; code = queue.shift()) {
      if (Date.now() - startedAt > TIME_BUDGET_MS) {
        stoppedBy = "time budget";
        break;
      }
      if (calls >= maxCalls) {
        stoppedBy = "call budget";
        break;
      }
      await waitSlot();
      try {
        calls++;
        const b = await fetchKaptBasic(apiKey, code);
        complexes[code] = { ...b, fetchedAt: now.toISOString() };
        mark("ok");
        okTotal++;
        streak04 = 0;
        cooldownMs = FIRST_COOLDOWN_MS;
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
        if (e instanceof KaptApiError && e.resultCode === "04") {
          mark("e04");
          queue.push(code); // 단지 문제가 아니라 차단이므로 다시 줄 세움(캐시 안 된 단지는 다음 실행에서도 다시 시도됨)
          if (++streak04 >= BLOCK_STREAK) {
            if (cooldowns.length >= MAX_COOLDOWNS) {
              stoppedBy = `04 차단 지속(쉬기 ${cooldowns.length}회 후에도 실패)`;
              continue;
            }
            if (Date.now() + cooldownMs > startedAt + TIME_BUDGET_MS) {
              stoppedBy = "time budget(차단 쉬기 중)";
              continue;
            }
            cooldowns.push({ atSec: Math.round((Date.now() - startedAt) / 1000), ms: cooldownMs, afterOk: okTotal });
            nextSlot = Date.now() + cooldownMs;
            cooldownMs = Math.min(cooldownMs * 2, MAX_COOLDOWN_MS);
            streak04 = 0;
          }
          continue;
        }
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
    seeded: list.filter((l) => seed.has(l.kaptCode)).length,
    /** seed에도 API 캐시에도 없는 단지 */
    remaining: list.filter((l) => !seed.has(l.kaptCode) && !complexes[l.kaptCode]).length,
    calls,
    errors,
    throttled,
    finalIntervalMs: intervalMs,
    errorKinds,
    errorSamples,
    stoppedBy,
    okTotal,
    cooldowns,
    timeline,
    elapsedMs: Date.now() - startedAt,
  };
}
