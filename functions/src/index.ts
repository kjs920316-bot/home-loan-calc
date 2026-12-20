import { initializeApp } from "firebase-admin/app";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineSecret } from "firebase-functions/params";
import { GoogleGenAI } from "@google/genai";
import { buildReportPrompt } from "./lib/premium/report";
import { RankedComplex } from "./lib/premium/score";
import { PremiumAnswers, PriorityTag } from "./lib/premium/types";
import { fetchAllJusoRecords, fetchJusoRecordsForLawdCd } from "./jusoStorage";
import { RTMS_SNAPSHOT_PATH, RtmsSnapshotFile, runRtmsBatch } from "./rtmsBatch";
import { getStorage } from "firebase-admin/storage";
import { joinKaptToRtms } from "./lib/kapt/join";
import { KAPT_CACHE_PATH, KaptCacheFile, runKaptBatch } from "./kaptBatch";
import { fetchAllAcademyItems } from "./lib/academy/client";
import { buildRoadAddressIndex, countExamPrepByDong } from "./lib/academy/aggregate";
import { JusoRegionKey } from "./lib/geo/jusoRegion";
import { KakaoApiError, LngLat, fetchTransitRoute, summarizeTransit } from "./lib/transit/kakao";

initializeApp();

/**
 * 배포 파이프라인 자체가 제대로 동작하는지 먼저 확인하기 위한 최소 함수.
 * 실제 "부동산 매매진단 플러스" 분석 로직(국토부 API 호출, 스코어링 등)은
 * 이 ping이 정상 배포/호출되는 걸 확인한 뒤에 별도 함수로 추가합니다.
 */
export const ping = onCall(() => {
  return { ok: true, message: "pong", receivedAt: new Date().toISOString() };
});

const geminiApiKey = defineSecret("GEMINI_API_KEY");

// Google의 모델 세대 교체가 잦으므로(2026-12-18 기준 gemini-3.8-flash가 공식 문서상 Stable),
// 실제 배포 전에 https://ai.google.dev/gemini-api/docs/models 에서 최신 모델명을 재확인할 것.
const GEMINI_MODEL = "gemini-3.8-flash";

interface GenerateReportRequest {
  answers: PremiumAnswers;
  ranked: RankedComplex[];
  excludedTags: PriorityTag[];
  dataAsOfLabel: string;
}

/**
 * 스코어링까지 끝난 단지 목록 + 사용자 입력으로 프롬프트를 조립해 Gemini에 보내고
 * 리포트 텍스트를 반환합니다. 국토부 API 호출/위치정보요약DB 매칭/스코어링은
 * 아직 이 함수 바깥(클라이언트 또는 별도 함수)에서 이뤄진다고 가정 — 그 파이프라인은
 * juso.go.kr 데이터 신청이 아직 처리 중이라 실데이터 연결 전 단계.
 */
export const generateReport = onCall({ secrets: [geminiApiKey] }, async (request) => {
  const data = request.data as GenerateReportRequest;
  if (!data?.answers || !Array.isArray(data.ranked)) {
    throw new HttpsError("invalid-argument", "answers와 ranked가 필요합니다.");
  }

  const prompt = buildReportPrompt({
    answers: data.answers,
    ranked: data.ranked,
    excludedTags: data.excludedTags ?? [],
    dataAsOfLabel: data.dataAsOfLabel,
  });

  const ai = new GoogleGenAI({ apiKey: geminiApiKey.value() });
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
  });

  const text = response.text;
  if (!text) {
    throw new HttpsError("internal", "리포트 생성에 실패했습니다.");
  }

  return { report: text };
});

/**
 * Cloud Storage에 올려둔 juso.go.kr 파일을 실제로 내려받아 필터링하는 로직을
 * 배포 환경에서 검증하기 위한 테스트 전용 함수. 전체 레코드를 반환하면 응답이
 * 너무 커지므로 개수와 앞부분 샘플만 반환한다. 검증이 끝나면 제거할 것.
 */
export const testJusoFetch = onCall(
  { memory: "512MiB" },
  async (request) => {
    const lawdCd = (request.data as { lawdCd?: string })?.lawdCd;
    if (!lawdCd) {
      throw new HttpsError("invalid-argument", "lawdCd가 필요합니다.");
    }

    const records = await fetchJusoRecordsForLawdCd(lawdCd);
    return {
      count: records.length,
      sample: records.slice(0, 5),
    };
  }
);

const neisApiKey = defineSecret("NEIS_API_KEY");

// NEIS 시도교육청코드 → juso 시도 파일. 베타는 서울·경기만.
const ATPT_TO_JUSO_REGION: Record<string, JusoRegionKey> = { B10: "seoul", J10: "gyunggi" };

/**
 * NEIS 학원교습소정보 + juso 도로명 매칭으로 법정동별 입시·보습 학원 수를 내는 테스트 함수.
 * 배치 캐시로 옮기기 전에 배포 환경(메모리·시간)에서 끝까지 도는지 확인하는 용도. 검증이 끝나면 제거할 것.
 */
export const testAcademyFetch = onCall(
  // 1GiB에서 경기가 메모리 초과(1,050MiB 사용, 2026-12-19 로그) — juso 103만 행 + 색인 + 학원 39k건.
  { secrets: [neisApiKey], timeoutSeconds: 540, memory: "2GiB" },
  async (request) => {
    const atptCode = (request.data as { atptCode?: string })?.atptCode;
    const region = atptCode ? ATPT_TO_JUSO_REGION[atptCode] : undefined;
    if (!atptCode || !region) {
      throw new HttpsError("invalid-argument", "atptCode는 B10(서울) 또는 J10(경기)이어야 합니다.");
    }

    const startedAt = Date.now();
    const [{ items, totalCount }, jusoRecords] = await Promise.all([
      fetchAllAcademyItems({ apiKey: neisApiKey.value(), atptCode }),
      fetchAllJusoRecords(region),
    ]);
    const index = buildRoadAddressIndex(jusoRecords);
    const { counts, unresolved } = countExamPrepByDong(items, index);
    const resolved = Object.values(counts).reduce((a, b) => a + b, 0);

    return {
      totalCount,
      elapsedMs: Date.now() - startedAt,
      jusoRecords: jusoRecords.length,
      examPrepResolved: resolved,
      examPrepUnresolved: unresolved.length,
      unresolvedSamples: unresolved.slice(0, 15).map((i) => `${i.roadAddress} | ${i.roadAddressDetail}`),
      dongCount: Object.keys(counts).length,
      top10: Object.entries(counts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10),
      memoryRssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    };
  }
);

const kakaoRestApiKey = defineSecret("KAKAO_REST_API_KEY");

/**
 * 테스트 전용: 여러 출발지 → 한 도착지 대중교통 소요시간. 응답은 저장하지 않고 바로 반환만 한다
 * (카카오 FAQ: 저장·재사용·AI 분석 입력 금지). 검증 끝나면 삭제할 것.
 */
export const testKakaoTransit = onCall({ secrets: [kakaoRestApiKey], timeoutSeconds: 60 }, async (request) => {
  const data = request.data as { to?: LngLat & { name?: string }; from?: (LngLat & { name?: string })[] };
  if (!data?.to || !Array.isArray(data.from) || data.from.length === 0 || data.from.length > 10) {
    throw new HttpsError("invalid-argument", "to 1개와 from 1~10개가 필요합니다.");
  }
  const to = data.to;
  const results = [];
  for (const from of data.from) {
    try {
      const raw = await fetchTransitRoute(kakaoRestApiKey.value(), from, to);
      results.push({ name: from.name ?? "", ...summarizeTransit(raw) });
    } catch (e) {
      if (e instanceof KakaoApiError) {
        results.push({ name: from.name ?? "", error: { httpStatus: e.httpStatus, body: e.body.slice(0, 300) } });
      } else {
        results.push({ name: from.name ?? "", error: { message: String(e) } });
      }
    }
  }
  return { to: to.name ?? "", results };
});

const molitRtmsApiKey = defineSecret("MOLIT_RTMS_API_KEY");

/**
 * 매주 월요일 06:00(KST) 실거래 스냅샷 갱신(사용자 결정 2026-12-20: 실거래는 매주 월요일 업데이트).
 * 72개 시군구 × 12개월 ≈ 864회 호출.
 */
export const weeklyRtmsSnapshot = onSchedule(
  {
    schedule: "every monday 06:00",
    timeZone: "Asia/Seoul",
    secrets: [molitRtmsApiKey],
    timeoutSeconds: 1800,
    memory: "1GiB",
  },
  async () => {
    const result = await runRtmsBatch(molitRtmsApiKey.value());
    console.log("[weeklyRtmsSnapshot]", JSON.stringify(result));
  }
);

/** 테스트 전용: 배치를 지금 바로 돌린다(첫 스냅샷 생성·검증용). 검증 후 삭제할 것. */
export const testRtmsBatchNow = onCall(
  { secrets: [molitRtmsApiKey], timeoutSeconds: 1800, memory: "1GiB" },
  async () => runRtmsBatch(molitRtmsApiKey.value())
);

/** 매일 05:00: 캐시에 없거나 30일 지난 단지만 조회. 일일 한도에 걸리면 부분 저장 후 다음 날 이어감 → 캐시가 차면 목록 2회 호출만 함. */
export const dailyKaptCache = onSchedule(
  { schedule: "every day 05:00", timeZone: "Asia/Seoul", secrets: [molitRtmsApiKey], timeoutSeconds: 1800, memory: "512MiB" },
  async () => {
    const result = await runKaptBatch(molitRtmsApiKey.value());
    console.log("[dailyKaptCache]", JSON.stringify(result));
  }
);

/** 테스트 전용: K-apt 캐시를 지금 바로 채운다. 검증 후 삭제할 것. */
export const testKaptBatchNow = onCall(
  { secrets: [molitRtmsApiKey], timeoutSeconds: 1800, memory: "512MiB" },
  async () => runKaptBatch(molitRtmsApiKey.value())
);

/** 테스트 전용: RTMS 스냅샷 ↔ K-apt 캐시 연결률 실측. 검증 후 삭제할 것. */
export const testKaptJoin = onCall({ timeoutSeconds: 300, memory: "1GiB" }, async () => {
  const bucket = getStorage().bucket();
  const [rBuf] = await bucket.file(RTMS_SNAPSHOT_PATH).download();
  const [kBuf] = await bucket.file(KAPT_CACHE_PATH).download();
  const snap = JSON.parse(rBuf.toString("utf8")) as RtmsSnapshotFile;
  const kcache = JSON.parse(kBuf.toString("utf8")) as KaptCacheFile;
  const kapt = Object.values(kcache.complexes);
  const rtms = snap.sigungu.flatMap((s) => s.complexes);
  const joined = joinKaptToRtms(rtms, kapt);

  const byMethod: Record<string, number> = {};
  for (const j of joined.values()) byMethod[j.method] = (byMethod[j.method] ?? 0) + 1;
  // 거래가 있는 단지 기준, 거래량 가중 연결률도 같이 본다(거래 많은 단지가 더 중요)
  const totalDeals = rtms.reduce((a, c) => a + c.deals12m, 0);
  const joinedDeals = rtms.filter((c) => joined.has(c.aptSeq)).reduce((a, c) => a + c.deals12m, 0);
  // kaptCode 하나에 RTMS 단지 여러 개가 붙은 경우(세대수 중복 위험)
  const perKapt = new Map<string, number>();
  for (const j of joined.values()) perKapt.set(j.kaptCode, (perKapt.get(j.kaptCode) ?? 0) + 1);
  const sharedKapt = [...perKapt.values()].filter((n) => n > 1).length;
  // 시군구별 연결률(하위 10개)
  const perSgg = snap.sigungu
    .map((s) => {
      const n = s.complexes.length;
      const m = s.complexes.filter((c) => joined.has(c.aptSeq)).length;
      return { sggCd: s.sggCd, sggNm: s.sggNm, complexes: n, joined: m, ratio: n ? Math.round((m / n) * 1000) / 10 : 0 };
    })
    .sort((a, b) => a.ratio - b.ratio)
    .slice(0, 10);
  // 거래 많은데 연결 못한 단지 상위 20개(원인 분석용)
  const topUnjoined = rtms
    .filter((c) => !joined.has(c.aptSeq))
    .sort((a, b) => b.deals12m - a.deals12m)
    .slice(0, 20)
    .map((c) => ({ sggNm: snap.sigungu.find((s) => s.sggCd === c.sggCd)?.sggNm, umdNm: c.umdNm, jibun: c.jibun, aptNm: c.aptNm, deals12m: c.deals12m }));
  const big = [...joined.values()].filter((j) => j.households >= 500).length;
  const kaptSggPrefixes = [...new Set(kapt.map((k) => k.bjdCode.slice(0, 5)))].sort();
  return {
    kaptCached: kapt.length,
    rtmsComplexes: rtms.length,
    joined: joined.size,
    joinRatio: Math.round((joined.size / rtms.length) * 1000) / 10,
    dealWeightedRatio: Math.round((joinedDeals / totalDeals) * 1000) / 10,
    byMethod,
    sharedKapt,
    joinedWith500Plus: big,
    worstSigungu: perSgg,
    topUnjoined,
    kaptSggPrefixes,
  };
});
