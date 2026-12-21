import type { PremiumAnswers } from "./types";

/**
 * 마지막 리포트 요청을 이 기기에만 남긴다. 통신이 끊겨도 같은 requestId로 다시 부르면 이중 차감되지 않고,
 * 만든 뒤 24시간 동안은 차감 없이 다시 만들 수 있다. 통근시간은 저장하지 않고 그때 다시 조회한다(카카오 약관).
 */
const KEY = "premium_last_request";
const HOURS = 24; // functions/src/payment.ts REOPEN_HOURS와 같게

export interface LastRequest {
  requestId: string;
  answers: PremiumAnswers;
  at: number;
  done: boolean;
}

export function readLast(now = Date.now()): LastRequest | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as LastRequest | null;
    if (v && now - v.at < HOURS * 3600_000) return v;
    if (v) localStorage.removeItem(KEY); // 소득·현금이 들어 있으므로 기간이 지나면 지운다
  } catch {
    // 저장소를 못 쓰는 환경
  }
  return null;
}

function save(v: LastRequest) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    // 저장 못 해도 리포트는 만들 수 있다
  }
}

export function clearLast() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 저장소를 못 쓰는 환경
  }
}

/** 같은 조건으로 이미 보낸 요청 */
export function sameRequest(answers: PremiumAnswers): LastRequest | null {
  const last = readLast();
  return last && JSON.stringify(last.answers) === JSON.stringify(answers) ? last : null;
}

/** 조건이 그대로면 앞 요청을 이어 쓰고, 다르면 새 요청으로 시작한다 */
export function beginRequest(answers: PremiumAnswers): LastRequest {
  const last = sameRequest(answers);
  if (last) return last;
  const fresh = { requestId: crypto.randomUUID(), answers, at: Date.now(), done: false };
  save(fresh);
  return fresh;
}

export const finishRequest = (r: LastRequest) => save({ ...r, at: r.done ? r.at : Date.now(), done: true });
