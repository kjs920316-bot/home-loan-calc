import { getStorage } from "firebase-admin/storage";
import { fetchAllRtmsItems } from "./lib/rtms/client";
import { normalizeItem } from "./lib/rtms/parseXml";
import { RtmsParsedItem } from "./lib/rtms/types";
import { SigunguSnapshot, buildSigunguSnapshot, computeMonthWindow } from "./lib/rtms/batch";
import { BETA_SIGUNGU_CODES, SigunguCode } from "./lib/rtms/sigunguCodes";

/**
 * 매주 월요일 실거래 스냅샷 생성 — 서울·경기·인천 83개 시군구 × 12개월을 받아 단지·면적 칸 단위로 집계해
 * Cloud Storage에 JSON으로 저장한다. 실거래가는 공공데이터(이용허락 제한 없음)라 캐시 저장 가능
 * (카카오 경로 응답과 다름).
 */
export const RTMS_SNAPSHOT_PATH = "cache/rtms/latest.json";

const CONCURRENCY = 4;
// 1회 5,000건까지 한 페이지로 받아짐(2026-12-20 동탄구 2026-06 2,021건으로 실측).
const NUM_OF_ROWS = 5000;

export interface RtmsSnapshotFile {
  generatedAt: string;
  months: string[];
  recentMonths: string[];
  priorMonths: string[];
  sigungu: SigunguSnapshot[];
  failures: { sggCd: string; dealYmd: string; error: string }[];
  stats: { calls: number; rawItems: number; complexes: number; elapsedMs: number };
}

async function fetchMonthWithRetry(apiKey: string, lawdCd: string, dealYmd: string, onRequest: () => void) {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      onRequest();
      return await fetchAllRtmsItems({ apiKey, lawdCd, dealYmd, numOfRows: NUM_OF_ROWS, maxPages: 5 });
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
  }
  throw lastErr;
}

export async function runRtmsBatch(
  apiKey: string,
  /** 재시도까지 포함한 누적 요청 수를 알려준다(일일 한도 계산용) */
  onProgress: (requests: number) => void = () => {},
  now = new Date(),
  codes: SigunguCode[] = BETA_SIGUNGU_CODES
) {
  const startedAt = Date.now();
  const window = computeMonthWindow(now);
  const failures: RtmsSnapshotFile["failures"] = [];
  const sigungu: SigunguSnapshot[] = [];
  let calls = 0;
  let requests = 0;
  let rawItems = 0;

  const queue = [...codes];
  async function worker() {
    for (let code = queue.shift(); code; code = queue.shift()) {
      const items: RtmsParsedItem[] = [];
      for (const dealYmd of window.months) {
        try {
          calls++;
          const r = await fetchMonthWithRetry(apiKey, code.sggCd, dealYmd, () => onProgress(++requests));
          items.push(...r.items.map(normalizeItem));
        } catch (e) {
          failures.push({ sggCd: code.sggCd, dealYmd, error: String(e).slice(0, 200) });
        }
      }
      rawItems += items.length;
      sigungu.push(buildSigunguSnapshot(code.sggCd, code.sggNm, items, window));
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  sigungu.sort((a, b) => a.sggCd.localeCompare(b.sggCd));

  const file: RtmsSnapshotFile = {
    generatedAt: now.toISOString(),
    months: window.months,
    recentMonths: window.recentMonths,
    priorMonths: window.priorMonths,
    sigungu,
    failures,
    stats: {
      calls,
      rawItems,
      complexes: sigungu.reduce((n, s) => n + s.complexes.length, 0),
      elapsedMs: Date.now() - startedAt,
    },
  };

  const body = JSON.stringify(file);
  const bucket = getStorage().bucket();
  // 실패가 너무 많으면(10% 초과) latest를 덮어쓰지 않는다 — 지난주 스냅샷을 유지하는 게 낫다.
  const failureRate = failures.length / Math.max(1, calls);
  const dated = `cache/rtms/${now.toISOString().slice(0, 10)}.json`;
  await bucket.file(dated).save(body, { contentType: "application/json" });
  if (failureRate <= 0.1) {
    await bucket.file(RTMS_SNAPSHOT_PATH).save(body, { contentType: "application/json" });
  }
  return { ...file.stats, failures: failures.length, failureRate, bytes: body.length, savedLatest: failureRate <= 0.1, dated };
}
