/** 운영 대시보드 집계 — 순수 함수만(테스트: scripts/test-admin-stats.ts). 읽기·쓰기는 stats.ts */

export type EventKind = "report" | "rtms" | "index" | "kapt" | "gemini" | "kakaoTest"; // 뒤의 둘은 삭제한 함수의 지난 기록용

export interface StatEvent {
  /** ISO 시각 */
  t: string;
  kind: EventKind;
  ok: boolean;
  ms: number;
  /** 카카오 대중교통 호출 수(실패 포함 — 실패도 한도에서 빠진다고 보고 셈) */
  kakao?: number;
  kakaoErr?: number;
  /** 국토부 실거래가 API 호출 수(재시도 포함) */
  rtms?: number;
  /** K-apt API 호출 수 */
  kapt?: number;
  neis?: number;
  tokens?: number;
  /** 리포트에 나온 단지 수 */
  shown?: number;
  /** 배치 결과 한 줄 */
  note?: string;
  err?: string;
}

export interface Freshness {
  key: "rtms" | "index" | "kapt";
  updatedAt: string | null;
}

/** 일간 무료 한도. 출처: 카카오 developers 쿼터 문서(2026-12-19), data.go.kr 활용신청 상세(2026-12-20) */
export const QUOTAS = [
  { key: "kakao", label: "카카오 통근 조회", limit: 1000 },
  { key: "rtms", label: "국토부 실거래가", limit: 10_000 },
  { key: "kapt", label: "K-apt 세대수", limit: 5_000 },
] as const;

/** 리포트 1건이 쓰는 카카오 호출 최대치(pipeline MAX_COMMUTE_CALLS) */
export const KAKAO_PER_REPORT = 20;

const FRESH_RULES = {
  rtms: { label: "실거래가", schedule: "매주 월 06:00", maxHours: 24 * 7 + 6 },
  index: { label: "단지 색인", schedule: "매일 07:00", maxHours: 30 },
  kapt: { label: "세대수", schedule: "매일 05:00", maxHours: 30 },
} as const;

/** 한국시간 날짜 YYYY-MM-DD */
export function kstDay(d: Date): string {
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

export type Level = "good" | "warning" | "critical";
type NumKey = "kakao" | "kakaoErr" | "rtms" | "kapt" | "neis" | "tokens";

export function summarize(events: StatEvent[], fresh: Freshness[], now: Date, days = 14) {
  const sorted = [...events].sort((a, b) => a.t.localeCompare(b.t));
  const today = kstDay(now);
  const sum = (list: StatEvent[], k: NumKey) => list.reduce((s, e) => s + (e[k] ?? 0), 0);
  const of = (day: string) => sorted.filter((e) => kstDay(new Date(e.t)) === day);
  const todayEvents = of(today);
  const firstDay = sorted.length ? kstDay(new Date(sorted[0].t)) : null;

  const quotas = QUOTAS.map((q) => {
    const used = sum(todayEvents, q.key);
    const percent = Math.round((used / q.limit) * 1000) / 10;
    const level: Level = percent >= 95 ? "critical" : percent >= 80 ? "warning" : "good";
    return { ...q, used, remaining: Math.max(0, q.limit - used), percent, level };
  });

  const daily = Array.from({ length: days }, (_, i) => {
    const day = kstDay(new Date(now.getTime() - (days - 1 - i) * 86_400_000));
    // 기록을 시작하기 전 날은 0이 아니라 "기록 없음"(null)
    if (!firstDay || day < firstDay) return { day, reports: null, kakao: null, fails: null };
    const ev = of(day);
    return {
      day,
      reports: ev.filter((e) => e.kind === "report" && e.ok).length,
      kakao: sum(ev, "kakao"),
      fails: ev.filter((e) => !e.ok).length,
    };
  });

  const freshness = fresh.map((f) => {
    const rule = FRESH_RULES[f.key];
    const last = [...sorted].reverse().find((e) => e.kind === f.key) ?? null;
    const ageHours = f.updatedAt ? (now.getTime() - new Date(f.updatedAt).getTime()) / 3600_000 : null;
    const stale = ageHours === null || ageHours > rule.maxHours;
    const failed = last !== null && !last.ok;
    const level: Level = stale ? "critical" : failed ? "warning" : "good";
    return {
      key: f.key,
      label: rule.label,
      schedule: rule.schedule,
      updatedAt: f.updatedAt,
      level,
      statusText: stale ? (f.updatedAt ? "갱신이 밀림" : "자료 없음") : failed ? "마지막 실행 실패(이전 자료 사용 중)" : "정상",
      lastRun: last ? { t: last.t, ok: last.ok, ms: last.ms, note: last.note ?? null, err: last.err ?? null } : null,
    };
  });

  const reports = todayEvents.filter((e) => e.kind === "report");
  const okReports = reports.filter((e) => e.ok);
  const todayStats = {
    reports: okReports.length,
    failedReports: reports.length - okReports.length,
    avgSeconds: okReports.length ? Math.round(okReports.reduce((s, e) => s + e.ms, 0) / okReports.length / 100) / 10 : null,
    fewResults: okReports.filter((e) => (e.shown ?? 0) < 5).length,
    kakaoErrors: sum(todayEvents, "kakaoErr"),
    geminiCalls: todayEvents.filter((e) => e.kind === "gemini").length,
    geminiTokens: sum(todayEvents, "tokens"),
  };

  const alerts: { level: Level; text: string }[] = [];
  for (const q of quotas) if (q.level !== "good") alerts.push({ level: q.level, text: `${q.label} 오늘 한도의 ${q.percent}% 사용` });
  for (const f of freshness) if (f.level !== "good") alerts.push({ level: f.level, text: `${f.label}: ${f.statusText}` });
  if (todayStats.failedReports > 0) alerts.push({ level: "warning", text: `오늘 리포트 생성 실패 ${todayStats.failedReports}건` });
  if (todayStats.kakaoErrors > 0) alerts.push({ level: "warning", text: `오늘 카카오 조회 오류 ${todayStats.kakaoErrors}건` });
  alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === "critical" ? -1 : 1));

  return {
    generatedAt: now.toISOString(),
    today,
    recordingSince: sorted.length ? sorted[0].t : null,
    alerts,
    quotas,
    reportsLeft: Math.floor(quotas[0].remaining / KAKAO_PER_REPORT),
    freshness,
    todayStats,
    daily,
    failures: sorted
      .filter((e) => !e.ok)
      .slice(-10)
      .reverse()
      .map((e) => ({ t: e.t, kind: e.kind as string, err: e.err ?? "" })),
  };
}

export type AdminSummary = ReturnType<typeof summarize>;

/** 한도 알림 단계(사용자 결정 2026-12-21) */
export const ALERT_THRESHOLDS = [80, 90, 95];

/** 지금 보내야 할 알림. id는 하루 안에서 한 번만 보내기 위한 이름이고, 한도는 도달한 가장 높은 단계 하나만 낸다. */
export function dueAlerts(s: AdminSummary): { id: string; subject: string; text: string }[] {
  const out: { id: string; subject: string; text: string }[] = [];
  const n = (v: number) => v.toLocaleString("ko-KR");
  for (const q of s.quotas) {
    const step = ALERT_THRESHOLDS.filter((t) => q.used >= (q.limit * t) / 100).pop();
    if (step === undefined) continue;
    const lines = [`${q.label} 오늘 사용량이 무료 한도의 ${step}%를 넘었습니다.`, `사용 ${n(q.used)} / ${n(q.limit)}회, 남은 횟수 ${n(q.remaining)}회`];
    if (q.key === "kakao") {
      lines.push(`리포트를 최소 ${n(s.reportsLeft)}건 더 만들 수 있습니다(건당 최대 ${KAKAO_PER_REPORT}회).`);
      lines.push("한도를 다 쓰면 통근시간을 확인하지 못해 리포트 결과가 비거나 줄어듭니다.");
    }
    lines.push("서버가 센 값이라 실제 사용량은 더 많을 수 있습니다.");
    out.push({ id: `quota-${q.key}-${step}`, subject: `${q.label} ${step}% 사용`, text: lines.join("\n") });
  }
  for (const f of s.freshness) {
    if (f.level === "good") continue;
    const failed = f.lastRun && !f.lastRun.ok;
    out.push({
      id: `${f.level === "critical" ? "stale" : "fail"}-${f.key}`,
      subject: `${f.label}: ${f.statusText}`,
      text: [`${f.label} 자료를 확인해 주세요. 상태: ${f.statusText}`, `예정: ${f.schedule}`, ...(failed ? [`오류: ${f.lastRun!.err ?? "내용 없음"}`] : [])].join("\n"),
    });
  }
  return out;
}
