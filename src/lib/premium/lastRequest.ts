import type { PremiumAnswers } from "./types";

/**
 * 만든 리포트의 기록을 이 기기에만 남긴다. 통신이 끊겨도 같은 requestId로 다시 부르면 이중 차감되지 않고,
 * 저장하지도, 나가기를 누르지도 않았는데 끊긴 리포트는 차감 없이 1번 다시 볼 수 있다. 리포트 자체는 저장하지 않고 그때 다시 만든다(카카오 통근시간 저장 금지).
 * 저장했거나 나갔거나 다시 봤거나 24시간이 지나면 소득·현금이 든 answers를 지우고, 목록에 보여줄 날짜와 조건만 남긴다.
 * 24시간은 내부 기준이라 화면에 안내하지 않는다(사용자 결정 2026-12-21).
 */
const KEY = "premium_reports";
const OLD_KEY = "premium_last_request";
const HOURS = 24; // functions/src/paymentRules.ts REOPEN_HOURS와 같게
const KEEP = 20;

export interface ReportRecord {
  requestId: string;
  /** null이면 더 볼 수 없음 */
  answers: PremiumAnswers | null;
  at: number;
  /** 리포트를 받았는지. false면 요청만 보낸 상태 */
  done: boolean;
  saved: boolean;
  /** 목록 표시용: 우선순위 / 가격·평형·동네 */
  title: string;
  detail: string;
}

/** 서버는 차감 시각부터 세므로, 다시 차감되는 일이 없게 기기 쪽을 5분 일찍 끝낸다 */
const expired = (r: ReportRecord, now: number) => now - r.at >= HOURS * 3600_000 - 300_000;

/** 기간이 지난 기록을 정리한 목록(최신 먼저) */
export function cleanRecords(list: ReportRecord[], now: number): ReportRecord[] {
  return list
    .filter((r) => r.done || !expired(r, now))
    .map((r) => (r.answers && expired(r, now) ? { ...r, answers: null } : r))
    .sort((a, b) => b.at - a.at)
    .slice(0, KEEP);
}

function write(list: ReportRecord[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // 저장 못 해도 리포트는 만들 수 있다
  }
}

export function readRecords(now = Date.now()): ReportRecord[] {
  try {
    localStorage.removeItem(OLD_KEY);
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = cleanRecords(JSON.parse(raw) as ReportRecord[], now);
    const next = JSON.stringify(list);
    if (next !== raw) localStorage.setItem(KEY, next);
    return list;
  } catch {
    return []; // 저장소를 못 쓰는 환경
  }
}

export const removeRecord = (requestId: string) => write(readRecords().filter((r) => r.requestId !== requestId));

const update = (requestId: string, patch: Partial<ReportRecord>) =>
  write(readRecords().map((r) => (r.requestId === requestId ? { ...r, ...patch } : r)));

export const markSaved = (requestId: string) => update(requestId, { saved: true, answers: null });
/** 저장하지 않고 나갔거나 다시 보기를 썼음 */
export const closeRecord = (requestId: string) => update(requestId, { answers: null });

/** 같은 조건으로 이미 보낸 요청 */
export function sameRequest(answers: PremiumAnswers): ReportRecord | null {
  const key = JSON.stringify(answers);
  return readRecords().find((r) => r.answers && JSON.stringify(r.answers) === key) ?? null;
}

/** 조건이 그대로면 앞 요청을 이어 쓰고, 다르면 새 요청으로 시작한다 */
export function beginRequest(answers: PremiumAnswers, label: { title: string; detail: string }): ReportRecord {
  const last = sameRequest(answers);
  if (last) return last;
  const fresh: ReportRecord = { requestId: crypto.randomUUID(), answers, at: Date.now(), done: false, saved: false, ...label };
  write([fresh, ...readRecords()]);
  return fresh;
}

export const finishRequest = (r: ReportRecord) => {
  if (!r.done) update(r.requestId, { at: Date.now(), done: true });
};

/** 앞 요청을 더 이어 쓸 수 없을 때(이용권 없음, 다시 보기 횟수 끝): 받은 리포트는 목록에 남기고 아니면 지운다 */
export function endRequest(answers: PremiumAnswers) {
  const last = sameRequest(answers);
  if (!last) return;
  if (last.done) update(last.requestId, { answers: null });
  else removeRecord(last.requestId);
}

const BALANCE_KEY = "premium_balance";
/** 홈 카드 표시용으로 마지막에 확인한 남은 이용권 수. 실제 사용 여부는 서버가 판단한다 */
export function rememberBalance(n: number) {
  try {
    localStorage.setItem(BALANCE_KEY, String(n));
  } catch {
    // 표시용이라 못 남겨도 된다
  }
}
export function rememberedBalance(): number {
  try {
    return Number(localStorage.getItem(BALANCE_KEY)) || 0;
  } catch {
    return 0;
  }
}

/** 이용권을 묶어 둔 구글 연결. customerId는 열쇠 역할을 하므로 화면이나 로그에 내보내지 않는다 */
const ACCOUNT_KEY = "premium_account";
export interface LinkedAccount {
  customerId: string;
  googleClientId: string;
}
export function linkedAccount(): LinkedAccount | null {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? "null") as LinkedAccount | null;
  } catch {
    return null;
  }
}
export function rememberAccount(a: LinkedAccount | null) {
  try {
    if (a) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a));
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch {
    // 못 남기면 다음에 다시 로그인하면 된다
  }
}
