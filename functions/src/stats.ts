import { randomBytes } from "node:crypto";
import { getStorage } from "firebase-admin/storage";
import { HttpsError } from "firebase-functions/v2/https";
import { COMPLEX_INDEX_PATH } from "./complexIndexBatch";
import { KAPT_CACHE_PATH } from "./kaptBatch";
import { RTMS_SNAPSHOT_PATH } from "./rtmsBatch";
import { MAIL_READY, sendAlertMail } from "./mailer";
import { AdminSummary, EventKind, Freshness, StatEvent, dueAlerts, kstDay, summarize } from "./statsSummary";

/**
 * 운영 기록: 실행 1번 = 파일 1개(동시에 여러 건이 돌아도 서로 덮어쓰지 않음).
 * 값은 파일 메타데이터에 넣어서 목록 조회만으로 읽는다. 이용자 입력값(소득·현금·직장 등)은 절대 넣지 않는다.
 */
const PREFIX = "stats/events/";

function safeError(e: unknown): string {
  return String((e as Error)?.message ?? e)
    .replace(/https?:\/\/\S+/g, "(주소)")
    .replace(/(key|token)=[^&\s]+/gi, "$1=***")
    .slice(0, 160);
}

async function record(ev: StatEvent): Promise<void> {
  try {
    const path = `${PREFIX}${kstDay(new Date(ev.t))}/${ev.t.replace(/[:.]/g, "")}-${ev.kind}-${randomBytes(3).toString("hex")}`;
    await getStorage()
      .bucket()
      .file(path)
      .save("", { resumable: false, contentType: "text/plain", metadata: { metadata: { e: JSON.stringify(ev) } } });
  } catch (e) {
    // 기록 실패 때문에 본 작업이 실패하면 안 됨
    console.warn("[stats] 기록 실패", safeError(e));
  }
}

const ALERT_PREFIX = "stats/alerts/";

/** 한도·갱신 상태를 보고 새로 걸린 알림만 메일로 보낸다. 표시 파일을 "없을 때만 생성"해서 동시에 돌아도 한 번만 간다. */
async function checkAlerts(now = new Date()): Promise<void> {
  if (!MAIL_READY) return;
  try {
    const bucket = getStorage().bucket();
    for (const a of dueAlerts(await loadAdminSummary(now, 2))) {
      const marker = bucket.file(`${ALERT_PREFIX}${kstDay(now)}/${a.id}`);
      if ((await marker.exists())[0]) continue;
      try {
        await marker.save("", { resumable: false, preconditionOpts: { ifGenerationMatch: 0 } });
      } catch (e) {
        if ((e as { code?: number }).code === 412) continue; // 다른 실행이 먼저 보냄
        throw e;
      }
      try {
        await sendAlertMail(a.subject, a.text);
        console.log("[alert] 보냄", a.id);
      } catch (e) {
        await marker.delete({ ignoreNotFound: true }); // 다음 실행 때 다시 시도
        throw e;
      }
    }
  } catch (e) {
    console.warn("[alert] 실패", safeError(e));
  }
}

type Counters = Omit<StatEvent, "t" | "kind" | "ok" | "ms" | "err">;

/** fn을 실행하고 호출 수·성공 여부를 남긴다. 중간에 실패해도 그때까지 센 값은 남는다. 입력값 오류는 기록하지 않는다. */
export async function track<T>(kind: EventKind, fn: (c: Counters) => Promise<T>): Promise<T> {
  const t0 = Date.now();
  const c: Counters = {};
  const base = () => ({ t: new Date(t0).toISOString(), kind, ms: Date.now() - t0, ...c });
  try {
    const r = await fn(c);
    await record({ ...base(), ok: true });
    await checkAlerts();
    return r;
  } catch (e) {
    if (!(e instanceof HttpsError && e.code === "invalid-argument")) {
      await record({ ...base(), ok: false, err: safeError(e) });
      await checkAlerts();
    }
    throw e;
  }
}

export async function loadAdminSummary(now = new Date(), days = 14): Promise<AdminSummary> {
  const bucket = getStorage().bucket();
  const from = kstDay(new Date(now.getTime() - (days - 1) * 86_400_000));
  const updated = async (key: Freshness["key"], path: string): Promise<Freshness> => {
    const file = bucket.file(path);
    const [exists] = await file.exists();
    if (!exists) return { key, updatedAt: null };
    const [m] = await file.getMetadata();
    return { key, updatedAt: m.updated ?? null };
  };
  const [[files], ...fresh] = await Promise.all([
    bucket.getFiles({ prefix: PREFIX, startOffset: `${PREFIX}${from}` }),
    updated("rtms", RTMS_SNAPSHOT_PATH),
    updated("index", COMPLEX_INDEX_PATH),
    updated("kapt", KAPT_CACHE_PATH),
  ]);
  const events = files.flatMap((f) => {
    const raw = f.metadata.metadata?.e;
    try {
      return typeof raw === "string" ? [JSON.parse(raw) as StatEvent] : [];
    } catch {
      return [];
    }
  });
  return summarize(events, fresh, now, days);
}
