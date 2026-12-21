import { createHash } from "node:crypto";
import { defineSecret } from "firebase-functions/params";

/**
 * 이용권(리포트 1건 = 1회) 확인·차감. 이용권 장부는 RevenueCat의 In-App Currency가 맡는다:
 * 구매하면 자동 지급, Google Play 환불이면 자동 회수, 차감은 아래 spend()로 서버만 한다.
 * 문서: https://www.revenuecat.com/docs/offerings/in-app-currency , api-v2/virtual-currency (2026-12-21 확인)
 *
 * 켜는 순서: ① 시크릿 REVENUECAT_SECRET_KEY 등록(사용자, v2 키, customer_information:purchases:read_write)
 *           ② 아래 공개값 2개 입력 ③ PAYMENT_READY = true ④ 함수 배포
 * 시크릿을 등록하기 전에 켜면 모든 함수 배포가 막힌다. 유료 판매는 개업일 2027-01-01부터.
 */
export const PAYMENT_READY: boolean = false;
/** 비밀값 아님 */
const RC_PROJECT_ID = "";
/** 앱에 들어가는 공개 SDK 키(goog_...). 비밀값 아님 */
export const RC_ANDROID_PUBLIC_KEY = "";
const CURRENCY = "REPORT";

const rcSecret = PAYMENT_READY ? defineSecret("REVENUECAT_SECRET_KEY") : null;
export const paymentSecrets = rcSecret ? [rcSecret] : [];

/** 산 리포트를 같은 조건으로 추가 차감 없이 다시 만들 수 있는 시간·횟수(통신이 끊겨 못 받은 경우 포함) */
export const REOPEN_HOURS = 24;
export const REOPEN_MAX = 5;

export type PaymentErrorCode = "no-credit" | "reopen-limit" | "unavailable";
export class PaymentError extends Error {
  constructor(readonly code: PaymentErrorCode) {
    super(code);
  }
}

export interface Ledger {
  balance(customerId: string): Promise<number>;
  /** 1회 차감. 같은 key로 다시 부르면 두 번 빠지지 않는다. 잔액이 없으면 no-credit */
  spend(customerId: string, key: string): Promise<void>;
}

export function revenueCatLedger(secret: string, projectId: string, doFetch: typeof fetch = fetch): Ledger {
  const call = async (customerId: string, path: string, init: RequestInit = {}) => {
    const url = `https://api.revenuecat.com/v2/projects/${encodeURIComponent(projectId)}/customers/${encodeURIComponent(customerId)}/virtual_currencies${path}`;
    try {
      return await doFetch(url, {
        ...init,
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new PaymentError("unavailable");
    }
  };
  return {
    async balance(customerId) {
      const res = await call(customerId, "?include_empty_balances=true&limit=100");
      if (res.status === 404) return 0; // 아직 구매한 적 없는 고객
      if (!res.ok) {
        console.warn("[payment] 잔액 조회", res.status);
        throw new PaymentError("unavailable");
      }
      const body = (await res.json()) as { items?: { currency_code: string; balance: number }[] };
      return body.items?.find((i) => i.currency_code === CURRENCY)?.balance ?? 0;
    },
    async spend(customerId, key) {
      const res = await call(customerId, "/transactions", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: JSON.stringify({ adjustments: { [CURRENCY]: -1 }, reference: key.slice(0, 16) }),
      });
      if (res.ok) return;
      console.warn("[payment] 차감", res.status);
      throw new PaymentError(res.status === 422 || res.status === 404 ? "no-credit" : "unavailable");
    },
  };
}

export const currentLedger = (): Ledger => revenueCatLedger(rcSecret!.value(), RC_PROJECT_ID);

/** 이미 차감한 리포트 기록. 이름은 해시뿐이고 이용자 입력값은 들어가지 않는다 */
export interface PaidLog {
  /** REOPEN_HOURS 안에 이 key로 만든 횟수(처음 포함) */
  count(key: string): Promise<number>;
  add(key: string): Promise<void>;
}

export const paidKey = (customerId: string, requestId: string, answers: unknown) =>
  createHash("sha256").update(JSON.stringify([customerId, requestId, answers])).digest("hex");

/**
 * 만들고 나서 차감한다 → 생성에 실패하거나 결과가 0곳이면 차감되지 않는다.
 * 차감이 확인되지 않으면 리포트를 주지 않고, 같은 requestId로 다시 시도하면 이중 차감 없이 이어진다.
 */
export async function runPaid<R>(o: {
  customerId: string;
  key: string;
  ledger: Ledger;
  log: PaidLog;
  make: () => Promise<R>;
  isEmpty: (r: R) => boolean;
}): Promise<{ result: R; charged: boolean }> {
  const made = await o.log.count(o.key);
  if (made > 0) {
    if (made > REOPEN_MAX) throw new PaymentError("reopen-limit");
    const result = await o.make();
    await o.log.add(o.key).catch(() => {});
    return { result, charged: false };
  }
  if ((await o.ledger.balance(o.customerId)) < 1) throw new PaymentError("no-credit");
  const result = await o.make();
  if (o.isEmpty(result)) return { result, charged: false };
  await o.ledger.spend(o.customerId, o.key);
  await o.log.add(o.key).catch((e) => console.warn("[payment] 기록 실패", String(e).slice(0, 100)));
  return { result, charged: true };
}
