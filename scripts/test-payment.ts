/** 실행: npx tsx scripts/test-payment.ts — 이용권 차감 규칙(네트워크 없음) */
import { type Ledger, type PaidLog, PaymentError, paidKey, revenueCatLedger, runPaid } from "../functions/src/paymentRules";

let fail = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "[OK]" : "[FAIL]"} ${name}`);
  if (!ok) fail++;
};
const code = async (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof PaymentError ? e.code : `other:${(e as Error).message}`));

/** RevenueCat처럼 같은 key는 한 번만 빼는 가짜 장부 */
function fake(balance: number, o: { spendLost?: number } = {}) {
  const used = new Set<string>();
  const made = new Map<string, string[][]>();
  const st = { balance, makes: 0, picks: [] as (string[] | null)[] };
  const ledger: Ledger = {
    balance: async () => st.balance,
    spend: async (_c, key) => {
      if (!used.has(key)) {
        if (st.balance < 1) throw new PaymentError("no-credit");
        st.balance--;
        used.add(key);
      }
      if (o.spendLost && o.spendLost-- > 0) throw new PaymentError("unavailable");
    },
  };
  const log: PaidLog = { get: async (k) => ({ count: made.get(k)?.length ?? 0, picks: made.get(k)?.[0] ?? [] }), add: async (k, p) => void made.set(k, [...(made.get(k) ?? []), p]) };
  const run = (key: string, result: number | Error = 3) =>
    runPaid({ customerId: "c", key, ledger, log, picksOf: (r: number) => Array.from({ length: r }, (_, i) => `${key}${i}`), make: async (picks) => {
      st.makes++;
      st.picks.push(picks);
      if (result instanceof Error) throw result;
      return result;
    } });
  return { st, run };
}

async function main() {
  let f = fake(0);
  check("이용권 없으면 만들지 않음", (await code(f.run("a"))) === "no-credit" && f.st.makes === 0);
  f = fake(2);
  check("성공하면 1회 차감", (await f.run("a")).charged && f.st.balance === 1);
  check("같은 요청은 다시 차감 안 함", !(await f.run("a")).charged && f.st.balance === 1);
  check("다른 요청은 차감", (await f.run("b")).charged && f.st.balance === 0);
  check("잔액 0이어도 다시 보기 됨", !(await f.run("b")).charged);
  check("다시 볼 때는 처음 고른 단지만 조회", f.st.picks[0] === null && f.st.picks[1]?.join() === "a0,a1,a2");
  check("다시 보기는 1번뿐", (await code(f.run("a"))) === "reopen-limit");
  f = fake(1);
  check("생성 실패면 차감 안 함", (await code(f.run("a", new Error("x")))) === "other:x" && f.st.balance === 1);
  check("0곳이면 차감 안 함", !(await f.run("a", 0)).charged && f.st.balance === 1);
  f = fake(1);
  const both = await Promise.all([code(f.run("a")), code(f.run("b"))]);
  check("이용권 1회로 동시에 2건은 1건만 받음", both.sort().join() === "no-credit,ok" && f.st.balance === 0);
  f = fake(2, { spendLost: 1 });
  check("차감 응답을 못 받으면 리포트를 주지 않음", (await code(f.run("a"))) === "unavailable");
  check("다시 시도하면 이중 차감 없음", (await code(f.run("a"))) === "ok" && f.st.balance === 1);

  const answers = { cashWon: 1 };
  check("조건·고객·요청이 다르면 다른 key", new Set([paidKey("c", "r", answers), paidKey("d", "r", answers), paidKey("c", "s", answers), paidKey("c", "r", { cashWon: 2 })]).size === 4);

  // RevenueCat 요청 형식
  const calls: { url: string; init: RequestInit }[] = [];
  const api = (status: number, body: unknown = {}) =>
    revenueCatLedger("k", "proj", (async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response(JSON.stringify(body), { status }))) as unknown as typeof fetch);
  check("잔액 읽기", (await api(200, { items: [{ currency_code: "REPORT", balance: 4 }] }).balance("$RCAnonymousID:1")) === 4);
  check("고객 번호 주소 인코딩", calls[0].url.includes("/customers/%24RCAnonymousID%3A1/virtual_currencies?"));
  check("모르는 고객은 0", (await api(404).balance("x")) === 0);
  check("서버 오류는 0이 아니라 오류", (await code(api(500).balance("x"))) === "unavailable");
  await api(200).spend("x", "key1");
  const sent = calls.at(-1)!;
  check("차감 요청", sent.url.endsWith("/virtual_currencies/transactions") && JSON.parse(String(sent.init.body)).adjustments.REPORT === -1 && (sent.init.headers as Record<string, string>)["Idempotency-Key"] === "key1");
  check("잔액 부족 422", (await code(api(422).spend("x", "k"))) === "no-credit");
  check("차감 중 서버 오류", (await code(api(503).spend("x", "k"))) === "unavailable");
  console.log(fail ? `실패 ${fail}건` : "전부 통과");
  process.exit(fail ? 1 : 0);
}
main();
