import { createHash } from "node:crypto";

/** 이용권 차감 규칙과 RevenueCat 호출. scripts/test-payment.ts가 불러오므로 firebase 패키지를 import하지 말 것(Vercel 빌드에는 없음). */

const CURRENCY = "REPORT";

/** 오류로 리포트를 못 본 사람이 차감 없이 다시 볼 수 있는 시간·횟수. 이용자에게는 시간을 안내하지 않는다(사용자 결정 2026-12-21) */
export const REOPEN_HOURS = 24;
export const REOPEN_MAX = 1;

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

/** 이미 차감한 리포트 기록. 이름은 해시뿐이고 이용자 입력값은 들어가지 않는다 */
export interface PaidLog {
  /** REOPEN_HOURS 안에 이 key로 만든 횟수(처음 포함)와 처음 고른 단지 번호 */
  get(key: string): Promise<{ count: number; picks: string[] }>;
  add(key: string, picks: string[]): Promise<void>;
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
  /** picks가 있으면(다시 보기) 그 단지만 조회해서 만든다 */
  make: (picks: string[] | null) => Promise<R>;
  /** 리포트에 실은 단지 번호. 비어 있으면 0곳 */
  picksOf: (r: R) => string[];
}): Promise<{ result: R; charged: boolean }> {
  const made = await o.log.get(o.key);
  if (made.count > 0) {
    if (made.count > REOPEN_MAX) throw new PaymentError("reopen-limit");
    const result = await o.make(made.picks.length > 0 ? made.picks : null);
    await o.log.add(o.key, []).catch(() => {});
    return { result, charged: false };
  }
  if ((await o.ledger.balance(o.customerId)) < 1) throw new PaymentError("no-credit");
  const result = await o.make(null);
  const picks = o.picksOf(result);
  if (picks.length === 0) return { result, charged: false };
  await o.ledger.spend(o.customerId, o.key);
  await o.log.add(o.key, picks).catch((e) => console.warn("[payment] 기록 실패", String(e).slice(0, 100)));
  return { result, charged: true };
}
