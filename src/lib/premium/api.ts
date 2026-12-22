/**
 * Firebase callable 함수를 SDK 없이 호출(앱은 정적 export + Capacitor, 웹 Firebase 앱 초기화가 없음).
 * callable 규약: POST {"data": ...} → {"result": ...} 또는 {"error": {message, status}}.
 */

import type { PremiumReport } from "./reportTypes";
import type { PremiumAnswers } from "./types";
import type { AreaOption } from "./area";
import type { StationOption } from "../transit/kakaoLocal";

const FUNCTIONS_BASE = "https://us-central1-home-loan-calc-j1.cloudfunctions.net";

export class CallError extends Error {
  constructor(message: string, readonly status: string) {
    super(message);
  }
}

async function callFunction<T>(name: string, data: unknown): Promise<T> {
  const res = await fetch(`${FUNCTIONS_BASE}/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data }),
  }).catch(() => {
    throw new CallError("인터넷 연결이 끊겼어요. 연결을 확인하고 다시 시도해 주세요.", "NETWORK");
  });
  const json = (await res.json().catch(() => null)) as { result?: T; error?: { message?: string; status?: string } } | null;
  if (!res.ok || !json || json.error || json.result === undefined) {
    throw new CallError(json?.error?.message ?? `요청 실패(${res.status})`, json?.error?.status ?? "");
  }
  return json.result;
}

export async function searchStations(query: string): Promise<StationOption[]> {
  const r = await callFunction<{ stations: StationOption[] }>("searchStation", { query });
  return r.stations;
}

export async function searchAreaOptions(query: string): Promise<AreaOption[]> {
  const r = await callFunction<{ areas: AreaOption[] }>("searchArea", { query });
  return r.areas;
}

export interface PremiumPreview {
  /** 통근시간 확인 전 후보 수 */
  candidates: { affordable: number; needsExtra: number };
  canMakeToday: boolean;
  /** null이면 결제가 꺼져 있음(무료 테스트) */
  payment: { androidKey: string; /** null이면 5·10회권을 팔지 않음 */ googleClientId: string | null } | null;
  /** 오픈 베타(결제 켜기 전) 하루 무료 한도. 예전 서버는 보내지 않음 */
  beta?: { limit: number; remaining: number } | null;
}

export interface AppVersionInfo {
  required: boolean;
  recommended: boolean;
  title: string | null;
  message: string | null;
}
export const checkAppVersion = (versionCode: number) => callFunction<AppVersionInfo>("appVersion", { versionCode });

export const previewPremium = (answers: PremiumAnswers) => callFunction<PremiumPreview>("previewPlus", { answers });

/** paid는 결제가 켜져 있을 때만. 같은 requestId·조건이면 두 번 차감되지 않는다 */
export const requestPremiumReport = (answers: PremiumAnswers, paid?: { customerId: string; requestId: string }) =>
  callFunction<{ report: PremiumReport; charged: boolean }>("diagnosePlus", { answers, ...paid });

export const linkGoogle = (idToken: string) => callFunction<{ customerId: string }>("linkAccount", { idToken });
export const unlinkGoogle = (idToken: string, customerId: string) => callFunction<{ ok: true }>("unlinkAccount", { idToken, customerId });
