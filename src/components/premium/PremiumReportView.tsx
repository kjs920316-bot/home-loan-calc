"use client";

import { formatEokwon } from "@/lib/money";
import type { FundingAtPrice } from "@/lib/premium/funding";
import type { FundingOverview, PremiumReport, ReportComplex } from "@/lib/premium/reportTypes";

const SAMPLE_NOTE_LABEL: Record<ReportComplex["priceTrend"]["sampleNote"], string> = {
  own: "",
  blendedWithSigungu: " · 표본 적어 시군구 값과 혼합",
  sigunguFallback: " · 표본 부족, 시군구 값",
};

function eok(won: number): string {
  return formatEokwon(won, 2);
}

function signedPercent(p: number): string {
  return `${p > 0 ? "+" : ""}${p.toFixed(1)}%`;
}

/** 집값 + 부대비용 = 주담대 + 보유현금 + 부족분 을 한 표로 */
function FundingTable({ f }: { f: FundingAtPrice }) {
  const ok = f.shortfallWon <= 0;
  return (
    <table className="mt-2 w-full text-sm">
      <tbody className="divide-y divide-slate-100">
        <tr>
          <td className="py-1.5 text-slate-500">집값 + 부대비용</td>
          <td className="py-1.5 text-right font-semibold text-slate-800">
            {eok(f.totalNeededWon)}
            <span className="ml-1 text-xs font-normal text-slate-400">(부대비용 {eok(f.extraCostsWon)})</span>
          </td>
        </tr>
        <tr>
          <td className="py-1.5 text-slate-500">주담대</td>
          <td className="py-1.5 text-right font-semibold text-slate-800">− {eok(f.mortgageWon)}</td>
        </tr>
        <tr>
          <td className="py-1.5 text-slate-500">보유현금</td>
          <td className="py-1.5 text-right font-semibold text-slate-800">− {eok(f.cashUsedWon)}</td>
        </tr>
        <tr>
          <td className={`py-1.5 font-semibold ${ok ? "text-emerald-700" : "text-amber-700"}`}>
            {ok ? "현금+주담대로 충분" : "부족분"}
          </td>
          <td className={`py-1.5 text-right text-base font-bold ${ok ? "text-emerald-700" : "text-amber-700"}`}>
            {ok ? "0" : f.shortfallWon < 1_000_000 ? "100만원 미만" : eok(f.shortfallWon)}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function man(won: number): string {
  return `${Math.round(won / 10_000).toLocaleString("ko-KR")}만원`;
}

/** 주담대를 받았을 때 매달 갚을 돈 — 원리금균등·원금균등 비교 */
function RepaymentTable({ f }: { f: FundingAtPrice }) {
  const r = f.repayment;
  if (!r) return null;
  return (
    <div className="mt-3 border-t border-slate-200 pt-2">
      <div className="text-xs font-semibold text-slate-600">
        주담대 {eok(f.mortgageWon)} 매달 갚을 돈
        <span className="ml-1 font-normal text-slate-400">
          {r.years}년 · 연 {r.ratePercent}%
        </span>
      </div>
      <table className="mt-1 w-full text-sm">
        <thead className="text-xs text-slate-400">
          <tr>
            <th className="py-1 text-left font-normal">갚는 방식</th>
            <th className="py-1 text-right font-normal">월 상환액</th>
            <th className="py-1 text-right font-normal">총이자</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          <tr>
            <td className="py-1.5 text-slate-500">원리금균등</td>
            <td className="py-1.5 text-right font-semibold text-slate-800">
              {man(r.equalPIWon)}
              <div className="text-xs font-normal text-slate-400">매달 같음</div>
            </td>
            <td className="py-1.5 text-right align-top text-slate-600">{eok(r.equalPITotalInterestWon)}</td>
          </tr>
          <tr>
            <td className="py-1.5 text-slate-500">원금균등</td>
            <td className="py-1.5 text-right font-semibold text-slate-800">
              첫 달 {man(r.equalPrincipalFirstWon)}
              <div className="text-xs font-normal text-slate-400">매달 줄어 마지막 달 {man(r.equalPrincipalLastWon)}</div>
            </td>
            <td className="py-1.5 text-right align-top text-slate-600">{eok(r.equalPrincipalTotalInterestWon)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function OverviewCard({ o, maxPriceWon }: { o: FundingOverview; maxPriceWon: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold text-slate-700">{o.regionLabel}</span>
        <span className="text-xs text-slate-400">{eok(maxPriceWon)} 집 기준</span>
      </div>
      <FundingTable f={o.atMaxPrice} />
      <div className="mt-2 text-xs text-slate-500">{o.explanation}</div>
    </div>
  );
}

type Row = { label: string; value: React.ReactNode; sub?: React.ReactNode };

function MetricRows({ rows }: { rows: Row[] }) {
  return (
    <dl className="mt-3 divide-y divide-slate-100 text-sm">
      {rows.map((r) => (
        <div key={r.label} className="flex items-start justify-between gap-3 py-2">
          <dt className="shrink-0 text-slate-500">{r.label}</dt>
          <dd className="text-right">
            <div className="font-semibold text-slate-800">{r.value}</div>
            {r.sub && <div className="text-xs text-slate-400">{r.sub}</div>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function cardId(c: ReportComplex): string {
  return `complex-${c.dongLabel}-${c.name}-${c.exclusiveAreaM2}`.replace(/\s/g, "_");
}

/** 맨 위 요약의 단지 한 줄. 누르면 아래 상세 카드로 간다 */
function BriefRow({ c }: { c: ReportComplex }) {
  const short = c.funding.shortfallWon;
  return (
    <li>
      <button
        type="button"
        onClick={() => document.getElementById(cardId(c))?.scrollIntoView({ behavior: "smooth" })}
        className="flex w-full items-center justify-between gap-3 py-2 text-left"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-slate-800">{c.name}</span>
          <span className="block truncate text-xs text-slate-400">
            {c.dongLabel.replace(/ \(.*\)$/, "")} · 전용 {c.exclusiveAreaM2}㎡{c.commute ? ` · 통근 ${c.commute.minutes}분` : ""}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-sm font-bold text-blue-700">{eok(c.price.priceWon)}</span>
          {short > 0 && (
            <span className="block text-xs text-amber-700">{short < 1_000_000 ? "100만원 미만 부족" : `${eok(short)} 부족`}</span>
          )}
        </span>
      </button>
    </li>
  );
}

function BriefGroup({ title, list, tone }: { title: string; list: ReportComplex[]; tone: string }) {
  return (
    <div className="mt-3">
      <h3 className={`text-xs font-bold ${tone}`}>
        {title} {list.length}곳
      </h3>
      {list.length > 0 ? (
        <ul className="divide-y divide-slate-100">
          {list.map((c) => (
            <BriefRow key={cardId(c)} c={c} />
          ))}
        </ul>
      ) : (
        <p className="py-2 text-xs text-slate-400">해당하는 단지가 없어요.</p>
      )}
    </div>
  );
}

function ComplexCard({ c, baseYear }: { c: ReportComplex; baseYear: number }) {
  const rows: Row[] = [];
  if (c.commute) {
    rows.push({
      label: "통근",
      value: `${c.commute.minutes}분`,
      sub: `${c.commute.destinationLabel}까지 대중교통 · 환승 ${c.commute.transfers}회`,
    });
  }
  rows.push({
    label: "학원",
    value: c.academy ? `${c.academy.count.toLocaleString("ko-KR")}개` : "자료 없음",
    sub: c.academy ? `반경 3km 입시·보습 · 수도권 단지 중 상위 ${c.academy.topPercent}%` : undefined,
  });
  if (c.turnover) {
    rows.push({
      label: "손바뀜",
      value: `연 ${c.turnover.annualRatePercent.toFixed(1)}%`,
      sub: `1년에 100세대 중 약 ${Math.round(c.turnover.annualRatePercent)}집 거래 · 후보 중 상위 ${c.turnover.topPercentAmongCandidates}%`,
    });
  }
  rows.push({
    label: "집값 변화(동네)",
    value: c.priceTrend.changePercent === null ? "자료 없음" : signedPercent(c.priceTrend.changePercent),
    sub: `최근6개월 vs 직전6개월 · 비교 ${c.priceTrend.validCells}칸${SAMPLE_NOTE_LABEL[c.priceTrend.sampleNote]} · 예측 아님`,
  });

  return (
    <article id={cardId(c)} className="scroll-mt-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="text-xs text-slate-400">
        {c.dongLabel}
        {c.inPreferredArea && <span className="ml-1.5 rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">희망 동네</span>}
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-base font-bold text-[#10182c]">{c.name}</h3>
        <span className="shrink-0 text-base font-bold text-blue-700">{eok(c.price.priceWon)}</span>
      </div>
      <div className="mt-0.5 flex justify-between text-xs text-slate-500">
        <span>
          {c.households.toLocaleString("ko-KR")}세대 · {c.buildYear}년({baseYear - c.buildYear}년차) · 전용{" "}
          {c.exclusiveAreaM2}㎡(약 {Math.round(c.exclusiveAreaM2 / 3.3058)}평)
        </span>
        <span>
          {c.price.method === "weighted3m" ? "최근 3개월 가중평균" : "최근 6개월 중앙값"} · {c.price.dealCount}건{c.price.outlierCount > 0 ? ` (특이값 ${c.price.outlierCount}건 제외)` : ""}
        </span>
      </div>
      <p className="mt-2 text-sm text-slate-700">{c.summary}</p>

      <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2">
        <div className="text-xs font-semibold text-slate-600">자금 계산표</div>
        <FundingTable f={c.funding} />
        <RepaymentTable f={c.funding} />
      </div>

      <MetricRows rows={rows} />
      <div className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
        ⚠ {c.weaknesses.length > 0 ? c.weaknesses.join(" · ") : "숫자상 두드러진 약점 없음"}
      </div>
    </article>
  );
}

function FundingGroup({ title, desc, candidates, list, baseYear, tone }: {
  title: string;
  desc: string;
  candidates: number;
  list: ReportComplex[];
  baseYear: number;
  tone: string;
}) {
  return (
    <section>
      <h2 className={`mb-1 text-base font-bold ${tone}`}>
        {title} <span className="text-sm font-semibold">{list.length}곳</span>
      </h2>
      <p className="mb-2 text-xs text-slate-500">{desc}</p>
      {list.length > 0 ? (
        <div className="space-y-3">
          {list.map((c) => (
            <ComplexCard key={`${c.dongLabel} ${c.name}`} c={c} baseYear={baseYear} />
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
          {candidates > 0
            ? `가격·평형·세대수 조건에 맞는 후보는 ${candidates}곳 있었지만, 조회한 곳 중 통근 한도 안에 드는 단지가 없었어요.`
            : "가격·평형·세대수 조건에 맞는 단지 중에는 해당하는 곳이 없어요."}
        </p>
      )}
    </section>
  );
}

export default function PremiumReportView({ report }: { report: PremiumReport }) {
  const baseYear = new Date(report.generatedAt).getFullYear();
  const affordable = report.complexes.filter((c) => c.funding.shortfallWon <= 0);
  const needsExtra = report.complexes.filter((c) => c.funding.shortfallWon > 0);
  const power = report.buyingPower;
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-blue-200 bg-white p-4">
        <h2 className="text-base font-bold text-[#10182c]">한눈에 보기</h2>
        {power && (
          <div className="mt-2 rounded-xl bg-blue-50 px-3 py-2">
            <div className="text-xs text-blue-900">현금과 주담대로 살 수 있는 집값(부대비용 포함해 계산)</div>
            <div className="mt-1 grid grid-cols-2 gap-2">
              <div>
                <div className="text-xs text-slate-500">서울 등 규제지역</div>
                <div className="text-lg font-bold text-blue-700">약 {formatEokwon(power.regulatedMaxWon, 1)}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">비규제 경기·인천</div>
                <div className="text-lg font-bold text-blue-700">약 {formatEokwon(power.otherMaxWon, 1)}</div>
              </div>
            </div>
          </div>
        )}
        <BriefGroup title="지금 자금으로 가능" list={affordable} tone="text-emerald-700" />
        <BriefGroup title="추가 자금 필요" list={needsExtra} tone="text-amber-700" />
        <p className="mt-2 text-xs text-slate-400">단지를 누르면 자세한 내용으로 이동해요. 추천 순위가 아니에요.</p>
        {report.areaNotice && <p className="mt-2 rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-900">{report.areaNotice}</p>}
        {report.householdNotice && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{report.householdNotice}</p>}
        {report.ageNotice && <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">{report.ageNotice}</p>}
        <div className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-400">
          {report.inputSummary}
          {report.priorityLabels.length > 0 && <div className="mt-1">우선순위: {report.priorityLabels.join(" > ")}</div>}
        </div>
      </section>

      <FundingGroup
        title="지금 자금으로 가능"
        desc="보유현금과 주담대 추정치로 집값과 부대비용을 채울 수 있는 곳이에요."
        candidates={report.candidateCounts.affordable}
        list={affordable}
        baseYear={baseYear}
        tone="text-emerald-700"
      />
      <FundingGroup
        title="추가 자금 필요"
        desc="조건은 맞지만 현금과 주담대만으로는 모자란 곳이에요. 부족분은 단지마다 표시했어요."
        candidates={report.candidateCounts.needsExtra}
        list={needsExtra}
        baseYear={baseYear}
        tone="text-amber-700"
      />

      <section>
        <h2 className="mb-1 text-sm font-semibold text-slate-700">
          희망 가격대 {eok(report.desiredPriceMinWon)} ~ {eok(report.desiredPriceMaxWon)} 자금 사정
        </h2>
        <p className="mb-2 text-xs text-slate-400">
          같은 가격이어도 규제지역 여부에 따라 대출이 달라요. 부족분은 신용대출·퇴직금 등으로 채워야 하는
          돈이에요.
        </p>
        <div className="space-y-2">
          {report.fundingOverviews.map((o) => (
            <OverviewCard key={o.regionLabel} o={o} maxPriceWon={report.desiredPriceMaxWon} />
          ))}
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-slate-700">이렇게 걸렀어요</h2>
        <ol className="flex flex-wrap items-center gap-1 text-xs text-slate-600">
          {report.funnel.map((f, i) => (
            <li key={f.label} className="flex items-center gap-1">
              {i > 0 && <span className="text-slate-300">→</span>}
              <span className="rounded-full bg-slate-100 px-2 py-1">
                {f.label} <b>{f.count.toLocaleString("ko-KR")}</b>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500">
        단지를 고른 기준: {report.scoreShares.map((x) => `${x.label} ${x.percent}%`).join(" · ")}. 자금 사정은 점수에 넣지
        않고 두 묶음으로 나눠 보여드려요. 묶음 안에서는 {report.areaNotice ? "희망 동네 먼저, 그다음 " : ""}낮은 가격부터이고, 추천 순위가 아니에요. 한 동네에
        몰리지 않게 같은 동은 최대 3곳까지만 보여드려요(그 동을 직접 고른 경우는 제외).
      </p>
      <section className="rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-500">
        <h2 className="mb-1 font-semibold text-slate-600">꼭 읽어주세요</h2>
        <ul className="list-disc space-y-1 pl-4">
          {report.caveats.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <div className="mt-3 text-slate-400">출처: {report.sources.join(" · ")}</div>
      </section>
    </div>
  );
}
