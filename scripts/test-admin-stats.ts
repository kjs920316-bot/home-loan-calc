/** 실행: npx tsx scripts/test-admin-stats.ts [미리보기 HTML 저장 경로] */
import { writeFileSync } from "node:fs";
import { adminPageHtml } from "../functions/src/adminPage";
import { type StatEvent, dueAlerts, kstDay, summarize } from "../functions/src/statsSummary";

let fail = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "[OK]" : "[FAIL]"} ${name}`);
  if (!ok) fail++;
};
const now = new Date("2026-12-21T05:00:00Z"); // 한국시간 14:00
const ev = (o: Partial<StatEvent>): StatEvent => ({ t: "2026-12-21T01:00:00Z", kind: "report", ok: true, ms: 4000, ...o });
const freshOk = [
  { key: "rtms" as const, updatedAt: "2026-12-21T01:33:00Z" },
  { key: "index" as const, updatedAt: "2026-12-20T22:05:00Z" },
  { key: "kapt" as const, updatedAt: "2026-12-20T20:10:00Z" },
];

check("한국시간 날짜 경계", kstDay(new Date("2026-12-20T15:00:00Z")) === "2026-12-21" && kstDay(new Date("2026-12-20T14:59:00Z")) === "2026-12-20");
const a = summarize(
  [ev({ kakao: 20, shown: 9 }), ev({ kakao: 11, shown: 2, ms: 6000 }), ev({ t: "2026-12-20T14:59:00Z", kakao: 500 }), ev({ kind: "rtms", rtms: 996 })],
  freshOk,
  now
);
check("오늘 것만 한도에 셈", a.quotas[0].used === 31 && a.quotas[0].remaining === 969 && a.quotas[1].used === 996);
check("남은 리포트 수", a.reportsLeft === 32);
check("평균 소요·결과 적음", a.todayStats.avgSeconds === 5 && a.todayStats.fewResults === 1);
check("기록 전 날은 0이 아니라 null", a.daily.length === 14 && a.daily[0].kakao === null && a.daily[12].kakao === 500 && a.daily[13].reports === 2);
check("문제 없으면 알림 없음", a.alerts.length === 0);
const b = summarize(
  [ev({ kakao: 800 }), ev({ ok: false, kakao: 3, err: "x" }), ev({ kind: "index", ok: false, err: "연결 시간 초과" })],
  [freshOk[0], freshOk[1], { key: "kapt", updatedAt: "2026-12-19T00:00:00Z" }],
  now
);
check("80%부터 경고, 실패한 실행의 호출도 셈", b.quotas[0].used === 803 && b.quotas[0].level === "warning");
check("색인 실행 실패는 경고, 밀린 자료는 심각", b.freshness[1].level === "warning" && b.freshness[2].level === "critical");
check("심각한 알림이 먼저", b.alerts[0].level === "critical" && b.alerts.length === 4);
const c = summarize([], [{ key: "index", updatedAt: null }], now);
check("기록이 없어도 동작", c.recordingSince === null && c.freshness[0].statusText === "자료 없음");
check(
  "자료 속 스크립트가 화면 코드로 끼어들지 않음",
  !adminPageHtml({ ...c, failures: [{ t: "", kind: "report", err: "</script><script>x" }] }).includes("</script><script>x")
);

const ids = (kakao: number) => dueAlerts(summarize([ev({ kakao })], freshOk, now)).map((x) => x.id).join();
check("알림 단계 79.9/80/90/95/초과", [799, 800, 899, 900, 949, 950, 1200].map(ids).join("|") === "|quota-kakao-80|quota-kakao-80|quota-kakao-90|quota-kakao-90|quota-kakao-95|quota-kakao-95");
check("실거래가·세대수 한도도 알림", dueAlerts(summarize([ev({ kind: "rtms", rtms: 9000 }), ev({ kind: "kapt", kapt: 4000 })], freshOk, now)).map((x) => x.id).join() === "quota-rtms-90,quota-kapt-80");
check("갱신 실패·밀림 알림", dueAlerts(b).map((x) => x.id).join() === "quota-kakao-80,fail-index,stale-kapt");

const out = process.argv[2];
if (out) {
  const demo: StatEvent[] = [];
  [6, 9, 14, 11, 18, 23, 16, 21, 27, 41].forEach((n, i) => {
    for (let k = 0; k < n; k++)
      demo.push(
        ev({
          t: new Date(now.getTime() - (9 - i) * 86_400_000 - k * 600_000).toISOString(),
          kakao: 14 + ((k * 5) % 7),
          shown: k % 9 === 0 ? 3 : 9,
          ms: 3500 + ((k * 370) % 3000),
        })
      );
  });
  demo.push(ev({ t: "2026-12-20T21:00:00Z", kind: "rtms", rtms: 996, ms: 85111, note: "14,487단지, 실패 0건" }));
  demo.push(ev({ t: "2026-12-20T20:00:00Z", kind: "kapt", kapt: 980, ms: 900000, note: "성공 640건, 남은 단지 338곳" }));
  demo.push(ev({ t: "2026-12-20T22:00:00Z", kind: "index", ok: false, neis: 40, ms: 134000, err: "NEIS API 호출 실패(5회): UND_ERR_CONNECT_TIMEOUT" }));
  writeFileSync(out, adminPageHtml(summarize(demo, freshOk, now)));
}
process.exit(fail ? 1 : 0);
