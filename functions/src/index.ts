import { initializeApp } from "firebase-admin/app";
import { createHash, timingSafeEqual } from "node:crypto";
import { FunctionsErrorCode, HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { defineSecret } from "firebase-functions/params";
import { DEFAULT_PREMIUM_ANSWERS, MAX_PREFERRED_AREAS, PremiumAnswers } from "./lib/premium/types";
import { runRtmsBatch } from "./rtmsBatch";
import { loadComplexIndex, runComplexIndexBatch } from "./complexIndexBatch";
import { MAX_COMMUTE_CALLS, MIN_HOUSEHOLDS, countCandidates, runPremiumPipeline, Workplace } from "./lib/premium/pipeline";
import { AreaOption, buildAreaOptions, searchAreas } from "./lib/premium/area";
import { runKaptBatch } from "./kaptBatch";
import { KakaoApiError, fetchTransitRoute, summarizeTransit } from "./lib/transit/kakao";
import { adminPageHtml } from "./adminPage";
import { mailSecrets, sendAlertMail } from "./mailer";
import { googleSub, linkedCustomer, unlinkCustomer } from "./account";
import { deleteOldPaidLogs, storagePaidLog } from "./paidLog";
import { GOOGLE_WEB_CLIENT_ID, PAYMENT_READY, RC_ANDROID_PUBLIC_KEY, currentLedger, paymentSecrets } from "./payment";
import { PaymentError, paidKey, runPaid } from "./paymentRules";
import { loadAdminSummary, track } from "./stats";
import { searchSubwayStations } from "./lib/transit/kakaoLocal";
import { noteNetworkFailure, noteNetworkOk } from "./selfHeal";

initializeApp();

const neisApiKey = defineSecret("NEIS_API_KEY");

const kakaoRestApiKey = defineSecret("KAKAO_REST_API_KEY");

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

/**
 * 매일 07:00 — 05:00 K-apt 세대수, (월요일) 06:00 실거래 스냅샷 뒤에 단지 색인을 다시 만든다.
 * 세대수 캐시가 며칠에 걸쳐 차므로 매일 돌려야 리포트에 바로 반영된다(약 5분, 4GiB).
 */
export const dailyComplexIndex = onSchedule(
  { schedule: "every day 07:00", timeZone: "Asia/Seoul", secrets: [neisApiKey, ...mailSecrets], timeoutSeconds: 1800, memory: "4GiB" },
  async () => {
    const result = await indexJob();
    console.log("[dailyComplexIndex]", JSON.stringify(result));
    await deleteOldPaidLogs().catch((e) => console.warn("[paidLog] 정리 실패", String(e).slice(0, 100)));
  }
);

function parseAnswers(data: unknown): { answers: PremiumAnswers; workplace: Workplace | null; commuteLimitMinutes: number | null } {
  const a = (data as { answers?: PremiumAnswers } | null)?.answers;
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
  return { answers: { ...DEFAULT_PREMIUM_ANSWERS, ...a }, workplace: wp, commuteLimitMinutes: limit };
}

const PAYMENT_MESSAGES: Record<PaymentError["code"], [FunctionsErrorCode, string]> = {
  "no-credit": ["failed-precondition", "남은 이용권이 없어요."],
  "reopen-limit": ["resource-exhausted", "이 리포트는 이미 다시 보기를 썼어요. 새로 만들려면 이용권이 필요해요."],
  unavailable: ["unavailable", "이용권을 확인하지 못했어요. 잠시 후 다시 시도해 주세요. 다시 시도해도 두 번 차감되지 않아요."],
};

/**
 * 매매진단 플러스 리포트. PAYMENT_READY면 이용권이 있는 고객만 만들 수 있다(차감 규칙은 payment.ts).
 * customerId는 RevenueCat이 기기마다 만든 추측 불가능한 값이라 열쇠 역할도 한다 → 로그에 남기지 않는다.
 * 반환값엔 카카오 통근시간이 들어 있으므로 Gemini 등 AI 입력으로 넘기지 않는다.
 */
export const diagnosePlus = onCall(
  { secrets: [kakaoRestApiKey, ...mailSecrets, ...paymentSecrets], timeoutSeconds: 120, memory: "1GiB", maxInstances: 5 },
  async (request) => {
    const { answers, workplace, commuteLimitMinutes } = parseAnswers(request.data);
    const make = (picks: string[] | null) => track("report", async (c) => {
    const index = await loadComplexIndex();
    const key = kakaoRestApiKey.value();
    let kakaoErrors = 0;
    let shownIds: string[] = [];
    const report = await runPremiumPipeline(
      index.complexes,
      {
        answers,
        workplace,
        commuteLimitMinutes,
        only: picks ?? undefined,
        onPicked: (ids) => (shownIds = ids),
        getCommute: async (from, to) => {
          if (kakaoErrors >= 3) return { minutes: null, transfers: null };
          try {
            const s = summarizeTransit(await fetchTransitRoute(key, from, to, () => (c.kakao = (c.kakao ?? 0) + 1)));
            noteNetworkOk();
            return { minutes: s.minutes, transfers: s.transfers };
          } catch (e) {
            kakaoErrors++;
            if (!(e instanceof KakaoApiError)) noteNetworkFailure("diagnosePlus");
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
    return { report, picks: shownIds };
    });
    if (!PAYMENT_READY) {
      // 오픈 베타: 하루 무료 OPEN_BETA_DAILY건. 동시에 들어오면 한두 건 넘을 수 있음(카카오 한도 안이라 허용)
      if ((await openBetaLeft()) <= 0)
        throw new HttpsError("resource-exhausted", `오늘 무료 리포트 ${OPEN_BETA_DAILY}건이 모두 마감됐어요. 내일 0시에 다시 열려요.`);
      return { report: (await make(null)).report, charged: false };
    }

    const { customerId, requestId, answers: raw } = request.data as { customerId?: unknown; requestId?: unknown; answers: unknown };
    if (typeof customerId !== "string" || customerId.length < 20 || customerId.length > 100 || typeof requestId !== "string" || !/^[\w-]{20,64}$/.test(requestId)) {
      throw new HttpsError("failed-precondition", "이용권을 확인할 수 없어요. 안드로이드 앱에서 이용해 주세요.");
    }
    try {
      const { result, charged } = await runPaid({
        customerId,
        key: paidKey(customerId, requestId, raw),
        ledger: currentLedger(),
        log: storagePaidLog,
        make,
        picksOf: (r) => r.picks,
      });
      return { report: result.report, charged };
    } catch (e) {
      if (e instanceof PaymentError) throw new HttpsError(...PAYMENT_MESSAGES[e.code]);
      throw e;
    }
  }
);

/** 결제를 켜기 전(오픈 베타) 하루 무료 리포트 수. 카카오 무료 1,000건 ÷ 리포트당 최대 30건 = 33건 안쪽 */
const OPEN_BETA_DAILY = 30;
const openBetaLeft = async (): Promise<number> =>
  Math.max(0, OPEN_BETA_DAILY - (await loadAdminSummary(new Date(), 1)).todayStats.reports);

/** 결제 전에 보여주는 무료 후보 개수. 카카오는 부르지 않고, 오늘 통근 조회 한도가 남았는지도 같이 알려준다(돈만 받고 못 만드는 일 방지). */
export const previewPlus = onCall({ timeoutSeconds: 30, memory: "1GiB", maxInstances: 5 }, async (request) => {
  const { answers, workplace, commuteLimitMinutes } = parseAnswers(request.data);
  const [index, summary] = await Promise.all([loadComplexIndex(), loadAdminSummary(new Date(), 1)]);
  const kakaoLeft = workplace ? (summary.quotas.find((q) => q.key === "kakao")?.remaining ?? Infinity) : Infinity;
  return {
    candidates: await countCandidates(index.complexes, { answers, workplace, commuteLimitMinutes }),
    // 동시에 만드는 사람이 있어도 모자라지 않게 2건치 여유
    canMakeToday: kakaoLeft >= MAX_COMMUTE_CALLS * 2,
    payment: PAYMENT_READY ? { androidKey: RC_ANDROID_PUBLIC_KEY, googleClientId: GOOGLE_WEB_CLIENT_ID || null } : null,
    // 결제가 꺼져 있는 동안은 오픈 베타(무료, 하루 한도)
    beta: PAYMENT_READY ? null : { limit: OPEN_BETA_DAILY, remaining: Math.max(0, OPEN_BETA_DAILY - summary.todayStats.reports) },
  };
});

const requireGoogle = async (data: unknown): Promise<string> => {
  const sub = await googleSub((data as { idToken?: unknown } | null)?.idToken, GOOGLE_WEB_CLIENT_ID);
  if (!sub) throw new HttpsError("unauthenticated", "구글 로그인을 확인하지 못했어요. 다시 시도해 주세요.");
  return sub;
};

/** 구글 계정에 묶인 이용권 번호를 돌려준다(처음이면 만든다). 앱이 이 번호로 RevenueCat에 로그인한다 */
export const linkAccount = onCall({ timeoutSeconds: 20, memory: "256MiB", maxInstances: 5 }, async (request) => ({
  customerId: await linkedCustomer(await requireGoogle(request.data)),
}));

/** 구글 계정 연결 기록 삭제(이용자 요청) */
export const unlinkAccount = onCall({ timeoutSeconds: 20, memory: "256MiB", maxInstances: 5 }, async (request) => {
  const sub = await requireGoogle(request.data);
  if (!(await unlinkCustomer(sub, (request.data as { customerId?: unknown }).customerId)))
    throw new HttpsError("failed-precondition", "이용권을 연결한 구글 계정이 아니에요. 연결할 때 쓴 계정을 골라 주세요.");
  return { ok: true };
});

/**
 * 앱 업데이트 안내(1.33부터 앱이 켤 때 물어봄). 값만 바꿔 함수를 배포하면 앱을 다시 빌드하지 않아도 된다.
 * - minVersionCode 미만: 필수(닫기 없음). 계산 오류·규정 변경처럼 옛 버전을 쓰면 안 될 때만.
 * - latestVersionCode 미만: 권장(하루 1번, "나중에" 가능).
 * 주의: Play에 그 버전이 실제로 배포(승인)된 뒤에 올릴 것. 먼저 올리면 업데이트가 안 보이는데 막히는 사람이 생긴다.
 * title·message가 null이면 앱의 기본 문구를 쓴다.
 */
const APP_UPDATE = {
  minVersionCode: 0,
  latestVersionCode: 35,
  title: null as string | null,
  message: null as string | null,
};
export const appVersion = onCall({ timeoutSeconds: 10, memory: "256MiB", maxInstances: 3 }, async (request) => {
  const vc = Number((request.data as { versionCode?: unknown } | null)?.versionCode);
  if (!Number.isInteger(vc) || vc < 1 || vc > 100_000) throw new HttpsError("invalid-argument", "versionCode가 올바르지 않습니다.");
  const required = vc < APP_UPDATE.minVersionCode;
  return { required, recommended: !required && vc < APP_UPDATE.latestVersionCode, title: APP_UPDATE.title, message: APP_UPDATE.message };
});

/** 직장 "가장 가까운 역" 검색(카카오 로컬, 지하철역만). 결과는 저장하지 않고 그대로 돌려준다. */
export const searchStation = onCall({ secrets: [kakaoRestApiKey], timeoutSeconds: 15, memory: "256MiB", maxInstances: 5 }, async (request) => {
  const query = String((request.data as { query?: string })?.query ?? "").trim();
  if (query.length < 1 || query.length > 30) throw new HttpsError("invalid-argument", "역 이름을 1~30자로 입력해 주세요.");
  try {
    const stations = await searchSubwayStations(kakaoRestApiKey.value(), query);
    noteNetworkOk();
    return { stations };
  } catch (e) {
    console.warn("[searchStation]", String(e));
    // "Kakao local 4xx/5xx"는 카카오가 답한 것 → 연결 문제 아님
    if (!String(e).includes("Kakao local ")) noteNetworkFailure("searchStation");
    throw new HttpsError("unavailable", "역 검색에 실패했어요. 잠시 후 다시 시도해 주세요.");
  }
});

/** 희망 동네(시·구·동) 검색 — 단지 색인에 있는 지역만. 외부 API 호출 없음. */
let areaCache: { generatedAt: string; options: AreaOption[] } | null = null;
export const searchArea = onCall({ timeoutSeconds: 30, memory: "1GiB", maxInstances: 5 }, async (request) => {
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
