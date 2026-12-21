/**
 * Firebase callable 함수를 SDK 없이 호출(앱은 정적 export + Capacitor, 웹 Firebase 앱 초기화가 없음).
 * callable 규약: POST {"data": ...} → {"result": ...} 또는 {"error": {message, status}}.
 */

import type { PremiumReport } from "./reportTypes";
import type { PremiumAnswers } from "./types";
import type { AreaOption } from "./area";
import type { StationOption } from "../transit/kakaoLocal";

const FUNCTIONS_BASE = "https://us-central1-home-loan-calc-j1.cloudfunctions.net";

async function callFunction<T>(name: string, data: unknown): Promise<T> {
  const res = await fetch(`${FUNCTIONS_BASE}/${name}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data }),
  });
  const json = (await res.json().catch(() => null)) as { result?: T; error?: { message?: string } } | null;
  if (!res.ok || !json || json.error || json.result === undefined) {
    throw new Error(json?.error?.message ?? `요청 실패(${res.status})`);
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

export async function requestPremiumReport(answers: PremiumAnswers): Promise<PremiumReport> {
  const r = await callFunction<{ report: PremiumReport }>("diagnosePlus", { answers });
  return r.report;
}
