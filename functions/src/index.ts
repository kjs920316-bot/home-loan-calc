import { initializeApp } from "firebase-admin/app";
import { createHash, timingSafeEqual } from "node:crypto";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineSecret } from "firebase-functions/params";
import { GoogleGenAI } from "@google/genai";
import { buildReportPrompt } from "./lib/premium/report";
import { RankedComplex } from "./lib/premium/score";
import { DEFAULT_PREMIUM_ANSWERS, MAX_PREFERRED_AREAS, PremiumAnswers, PriorityTag } from "./lib/premium/types";
import { fetchAllJusoRecords, fetchJusoRecordsForLawdCd } from "./jusoStorage";
import { RTMS_SNAPSHOT_PATH, RtmsSnapshotFile, runRtmsBatch } from "./rtmsBatch";
import { getStorage } from "firebase-admin/storage";
import { joinKaptToRtms } from "./lib/kapt/join";
import { loadComplexIndex, runComplexIndexBatch } from "./complexIndexBatch";
import { MIN_HOUSEHOLDS, runPremiumPipeline, Workplace } from "./lib/premium/pipeline";
import { AreaOption, buildAreaOptions, searchAreas } from "./lib/premium/area";
import { runKaptBatch } from "./kaptBatch";
import { loadMergedKapt } from "./kaptSeed";
import { fetchAllAcademyItems } from "./lib/academy/client";
import { buildRoadAddressIndex, countExamPrepByDong } from "./lib/academy/aggregate";
import { JusoRegionKey } from "./lib/geo/jusoRegion";
import { KakaoApiError, LngLat, fetchTransitRoute, summarizeTransit } from "./lib/transit/kakao";
import { adminPageHtml } from "./adminPage";
import { mailSecrets, sendAlertMail } from "./mailer";
import { loadAdminSummary, track } from "./stats";
import { searchSubwayStations } from "./lib/transit/kakaoLocal";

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
export const generateReport = onCall({ secrets: [geminiApiKey, ...mailSecrets] }, async (request) => {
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
  const text = await track("gemini", async (c) => {
    const response = await ai.models.generateContent({ model: GEMINI_MODEL, contents: prompt });
    c.tokens = response.usageMetadata?.totalTokenCount ?? 0;
    if (!response.text) throw new HttpsError("internal", "리포트 생성에 실패했습니다.");
    return response.text;
  });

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

// NEIS 시도교육청코드 → juso 시도 파일. 베타는 서울·경기·인천.
const ATPT_TO_JUSO_REGION: Record<string, JusoRegionKey> = { B10: "seoul", J10: "gyunggi", E10: "incheon" };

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
      throw new HttpsError("invalid-argument", "atptCode는 B10(서울)·J10(경기)·E10(인천) 중 하나여야 합니다.");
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
export const testKakaoTransit = onCall({ secrets: [kakaoRestApiKey, ...mailSecrets], timeoutSeconds: 60 }, async (request) => {
  const data = request.data as { to?: LngLat & { name?: string }; from?: (LngLat & { name?: string })[] };
  if (!data?.to || !Array.isArray(data.from) || data.from.length === 0 || data.from.length > 10) {
    throw new HttpsError("invalid-argument", "to 1개와 from 1~10개가 필요합니다.");
  }
  const to = data.to;
  const from10 = data.from;
  const results: unknown[] = [];
  await track("kakaoTest", async (c) => {
  for (const from of from10) {
    c.kakao = (c.kakao ?? 0) + 1;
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
  });
  return { to: to.name ?? "", results };
});

const molitRtmsApiKey = defineSecret("MOLIT_RTMS_API_KEY");

const rtmsJob = () =>
  track("rtms", async (c) => {
    const r = await runRtmsBatch(molitRtmsApiKey.value(), (n) => (c.rtms = n));
    c.note = `${r.complexes.toLocaleString("ko-KR")}단지, 실패 ${r.failures}건`;
    // 실패가 10%를 넘으면 새 자료로 바꾸지 않는다 → 대시보드에 실패로 보이게 함
    if (!r.savedLatest) throw new Error(`실패율 ${Math.round(r.failureRate * 100)}% — 지난 자료 유지`);
    return r;
  });
const kaptJob = () =>
  track("kapt", async (c) => {
    const r = await runKaptBatch(molitRtmsApiKey.value());
    c.kapt = r.calls;
    c.note = `성공 ${r.okTotal}건, 남은 단지 ${r.remaining}곳`;
    return r;
  });
const indexJob = () =>
  track("index", async (c) => {
    const r = await runComplexIndexBatch(neisApiKey.value());
    c.neis = r.neisCalls;
    c.note = `${r.joinedHouseholds.toLocaleString("ko-KR")}단지`;
    return r;
  });

/**
 * 매주 월요일 06:00(KST) 실거래 스냅샷 갱신(사용자 결정 2026-12-20: 실거래는 매주 월요일 업데이트).
 * 72개 시군구 × 12개월 ≈ 864회 호출.
 */
export const weeklyRtmsSnapshot = onSchedule(
  {
    schedule: "every monday 06:00",
    timeZone: "Asia/Seoul",
    secrets: [molitRtmsApiKey, ...mailSecrets],
    timeoutSeconds: 1800,
    memory: "1GiB",
  },
  async () => {
    const result = await rtmsJob();
    console.log("[weeklyRtmsSnapshot]", JSON.stringify(result));
  }
);

/** 테스트 전용: 배치를 지금 바로 돌린다(첫 스냅샷 생성·검증용). 검증 후 삭제할 것. */
export const testRtmsBatchNow = onCall(
  { secrets: [molitRtmsApiKey, ...mailSecrets], timeoutSeconds: 1800, memory: "1GiB" },
  async () => rtmsJob()
);

/** 매일 05:00: 캐시에 없거나 30일 지난 단지만 조회. 일일 한도에 걸리면 부분 저장 후 다음 날 이어감 → 캐시가 차면 목록 2회 호출만 함. */
/**
 * K-apt는 서울 리전에서 실행한다: us-central1에선 기본정보 호출 99%가 `04 HTTP_ERROR`(2026-12-21 05:00 실행
 * 2,948호출 중 성공 42), 같은 시각 국내 IP·asia-northeast3에선 전부 성공 → 해외 IP 차단으로 판단.
 */
const KAPT_REGION = "asia-northeast3";

export const dailyKaptCache = onSchedule(
  { region: KAPT_REGION, schedule: "every day 05:00", timeZone: "Asia/Seoul", secrets: [molitRtmsApiKey, ...mailSecrets], timeoutSeconds: 1800, memory: "512MiB" },
  async () => {
    const result = await kaptJob();
    console.log("[dailyKaptCache]", JSON.stringify(result));
  }
);

/** 테스트 전용: K-apt 캐시를 지금 바로 채운다. 검증 후 삭제할 것. */
export const testKaptBatchNow = onCall(
  { region: KAPT_REGION, secrets: [molitRtmsApiKey, ...mailSecrets], timeoutSeconds: 1800, memory: "512MiB" },
  async () => kaptJob()
);

/** 테스트 전용: RTMS 스냅샷 ↔ K-apt 캐시 연결률 실측. 검증 후 삭제할 것. */
export const testKaptJoin = onCall({ timeoutSeconds: 300, memory: "1GiB" }, async () => {
  const bucket = getStorage().bucket();
  const [rBuf] = await bucket.file(RTMS_SNAPSHOT_PATH).download();
  const snap = JSON.parse(rBuf.toString("utf8")) as RtmsSnapshotFile;
  const { kapt, fromApi, fromSeed } = await loadMergedKapt();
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
    kaptTotal: kapt.length,
    fromApi,
    fromSeed,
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

/**
 * 매일 07:00 — 05:00 K-apt 세대수, (월요일) 06:00 실거래 스냅샷 뒤에 단지 색인을 다시 만든다.
 * 세대수 캐시가 며칠에 걸쳐 차므로 매일 돌려야 리포트에 바로 반영된다(약 5분, 4GiB).
 */
export const dailyComplexIndex = onSchedule(
  { schedule: "every day 07:00", timeZone: "Asia/Seoul", secrets: [neisApiKey, ...mailSecrets], timeoutSeconds: 1800, memory: "4GiB" },
  async () => {
    const result = await indexJob();
    console.log("[dailyComplexIndex]", JSON.stringify(result));
  }
);

/** 테스트 전용: 단지 색인을 지금 만든다. 검증 후 삭제할 것. */
export const testComplexIndexNow = onCall(
  { secrets: [neisApiKey, ...mailSecrets], timeoutSeconds: 1800, memory: "4GiB" },
  async () => indexJob()
);

/**
 * 매매진단 플러스 리포트(가안). 결제 검증(RevenueCat)·App Check 붙기 전이라 누구나 호출 가능 —
 * 카카오는 무료 쿼터 초과 시 자동 과금되지 않아 비용 위험은 제한적이지만 출시 전 반드시 막을 것.
 * 반환값엔 카카오 통근시간이 들어 있으므로 Gemini 등 AI 입력으로 넘기지 않는다.
 */
export const diagnosePlus = onCall(
  { secrets: [kakaoRestApiKey, ...mailSecrets], timeoutSeconds: 120, memory: "1GiB" },
  async (request) => {
    const data = request.data as { answers?: PremiumAnswers };
    const a = data?.answers;
    if (
      !a ||
      !(a.desiredPriceMaxWon > 0) ||
      a.desiredPriceMinWon > a.desiredPriceMaxWon ||
      !(a.cashWon >= 0) ||
      !(a.annualGrossIncomeWon >= 0) ||
      (a.maxAgeYears != null && !(a.maxAgeYears > 0)) ||
      (a.minAgeYears != null && !(a.minAgeYears >= 0 && a.minAgeYears < (a.maxAgeYears ?? Infinity))) ||
      (a.areaMinM2 != null && !(a.areaMinM2 >= 0)) ||
      (a.areaMaxM2 != null && !(a.areaMaxM2 >= (a.areaMinM2 ?? 0))) ||
      (a.preferredAreas != null &&
        !(
          Array.isArray(a.preferredAreas) &&
          a.preferredAreas.length <= MAX_PREFERRED_AREAS &&
          a.preferredAreas.every((x) => typeof x?.label === "string" && x.label.length <= 40 && typeof x.sido === "string" && /^\d{2}$/.test(x.sido))
        ))
    ) {
      throw new HttpsError("invalid-argument", "answers(보유현금·세전소득·희망 가격대)가 올바르지 않습니다.");
    }
    const st = a.commuteNotNeeded ? null : (a.workplaceStation ?? null);
    if (st && !(Math.abs(st.lat - 37.5) < 1.5 && Math.abs(st.lng - 127) < 1.5)) {
      throw new HttpsError("invalid-argument", "직장 역 좌표가 수도권 범위 밖입니다.");
    }
    const wp: Workplace | null = st ? { lat: st.lat, lng: st.lng, label: st.name } : null;
    const limit = wp ? Math.min(Math.max(Number(a.commuteLimitMinutes) || 60, 20), 120) : null;

    return track("report", async (c) => {
    const index = await loadComplexIndex();
    const key = kakaoRestApiKey.value();
    let kakaoErrors = 0;
    const report = await runPremiumPipeline(
      index.complexes,
      {
        answers: { ...DEFAULT_PREMIUM_ANSWERS, ...a },
        workplace: wp,
        commuteLimitMinutes: limit,
        getCommute: async (from, to) => {
          if (kakaoErrors >= 3) return { minutes: null, transfers: null };
          try {
            const s = summarizeTransit(await fetchTransitRoute(key, from, to, () => (c.kakao = (c.kakao ?? 0) + 1)));
            return { minutes: s.minutes, transfers: s.transfers };
          } catch (e) {
            kakaoErrors++;
            c.kakaoErr = kakaoErrors;
            console.warn("[diagnosePlus] kakao", e instanceof KakaoApiError ? e.httpStatus : String(e));
            return { minutes: null, transfers: null };
          }
        },
      }
    );
    // 조회가 끊긴 채로 "통근 가능한 곳 없음"이라고 잘못 알리지 않도록, 조회를 포기했으면 리포트를 내지 않는다
    if (kakaoErrors >= 3) {
      throw new HttpsError("unavailable", "통근시간 조회가 원활하지 않아 리포트를 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
    c.shown = report.complexes.length;
    return { report, indexGeneratedAt: index.generatedAt, rtmsGeneratedAt: index.rtmsGeneratedAt, kakaoErrors };
    });
  }
);

/** 직장 "가장 가까운 역" 검색(카카오 로컬, 지하철역만). 결과는 저장하지 않고 그대로 돌려준다. */
export const searchStation = onCall({ secrets: [kakaoRestApiKey], timeoutSeconds: 15, memory: "256MiB" }, async (request) => {
  const query = String((request.data as { query?: string })?.query ?? "").trim();
  if (query.length < 1 || query.length > 30) throw new HttpsError("invalid-argument", "역 이름을 1~30자로 입력해 주세요.");
  try {
    return { stations: await searchSubwayStations(kakaoRestApiKey.value(), query) };
  } catch (e) {
    console.warn("[searchStation]", String(e));
    throw new HttpsError("unavailable", "역 검색에 실패했어요. 잠시 후 다시 시도해 주세요.");
  }
});

/** 희망 동네(시·구·동) 검색 — 단지 색인에 있는 지역만. 외부 API 호출 없음. */
let areaCache: { generatedAt: string; options: AreaOption[] } | null = null;
export const searchArea = onCall({ timeoutSeconds: 30, memory: "1GiB" }, async (request) => {
  const query = String((request.data as { query?: string })?.query ?? "").trim();
  if (query.length < 1 || query.length > 30) throw new HttpsError("invalid-argument", "동네 이름을 1~30자로 입력해 주세요.");
  const index = await loadComplexIndex();
  if (areaCache?.generatedAt !== index.generatedAt) {
    areaCache = { generatedAt: index.generatedAt, options: buildAreaOptions(index.complexes, MIN_HOUSEHOLDS) };
  }
  return { areas: searchAreas(areaCache!.options, query) };
});

const adminDashboardKey = defineSecret("ADMIN_DASHBOARD_KEY");
const sha = (s: string) => createHash("sha256").update(s).digest();

/**
 * 관리자 운영 화면. GET = 화면(숫자 없음), POST + 비밀번호 헤더 = 집계 자료.
 * 비밀번호는 사용자가 직접 등록한 시크릿이고 16자 미만이면 열어주지 않는다(추측 방지).
 */
export const admin = onRequest(
  { secrets: [adminDashboardKey, ...mailSecrets], memory: "256MiB", timeoutSeconds: 30, maxInstances: 2 },
  async (req, res) => {
    res.set({ "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
    if (req.method === "GET") {
      res.type("html").send(adminPageHtml());
      return;
    }
    if (req.method !== "POST") {
      res.status(405).end();
      return;
    }
    const want = adminDashboardKey.value().trim();
    let got = "";
    try {
      got = decodeURIComponent(req.get("x-admin-key") ?? "").trim();
    } catch {
      // 형식이 틀린 값은 불일치로 처리
    }
    // 등록된 비밀번호가 짧으면 무엇을 넣어도 열리지 않으므로, 틀린 것과 구분해서 알려준다
    if (want.length < 16) {
      res.status(503).end();
      return;
    }
    if (!timingSafeEqual(sha(got), sha(want))) {
      await new Promise((r) => setTimeout(r, 1000));
      res.status(401).end();
      return;
    }
    if (req.get("x-action") === "testmail") {
      try {
        await sendAlertMail("알림 시험", "이 메일이 보이면 운영 알림이 정상으로 연결된 것입니다.");
        res.json({ sent: true });
      } catch (e) {
        // 메일 서버 응답 코드만 알려준다(계정 정보는 넣지 않음)
        const code = (e as { responseCode?: number; code?: string }).responseCode ?? (e as { code?: string }).code ?? "알 수 없음";
        console.warn("[admin] 시험 메일 실패", code);
        res.json({ sent: false, code: String(code) });
      }
      return;
    }
    try {
      res.json(await loadAdminSummary());
    } catch (e) {
      console.error("[admin]", e);
      res.status(500).end();
    }
  }
);
