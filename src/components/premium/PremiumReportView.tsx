"use client";

import { formatEokwon, formatShortWon } from "@/lib/money";
import type { FundingAtPrice } from "@/lib/premium/funding";
import type { FundingOverview, PremiumReport, PriceConfidence, ReportComplex } from "@/lib/premium/reportTypes";
import { areaText } from "@/lib/premium/types";

/** 집값 + 부대비용 = 주담대 + 보유현금 + 부족분 을 한 표로 */
function FundingTable({ f }: { f: FundingAtPrice }) {
  const ok = f.shortfallWon <= 0;
  const bare = f.withoutInsurance;
  return (
    <>
    <table className="mt-2 w-full text-sm">
      <tbody className="divide-y divide-slate-100">
        <tr>
          <td className="py-1.5 text-slate-500">집값 + 부대비용</td>
          <td className="py-1.5 text-right font-semibold text-slate-800">
            {formatShortWon(f.totalNeededWon)}
            <span className="ml-1 text-xs font-normal text-slate-400">(부대비용 {formatShortWon(f.extraCostsWon)})</span>
          </td>
        </tr>
        <tr>
          <td className="py-1.5 text-slate-500">
            주담대
            <div className="text-[11px] text-slate-400">실거래가 기준 추정 · 은행 감정가가 낮으면 줄어요</div>
          </td>
          <td className="py-1.5 text-right font-semibold text-slate-800">− {formatShortWon(f.mortgageWon)}</td>
        </tr>
        <tr>
          <td className="py-1.5 text-slate-500">보유현금</td>
          <td className="py-1.5 text-right font-semibold text-slate-800">− {formatShortWon(f.cashUsedWon)}</td>
        </tr>
        <tr>
          <td className={`py-1.5 font-semibold ${ok ? "text-emerald-700" : "text-amber-700"}`}>
            {ok ? "현금+주담대로 충분" : "부족분"}
          </td>
          <td className={`py-1.5 text-right text-base font-bold ${ok ? "text-emerald-700" : "text-amber-700"}`}>
            {ok ? "0원" : formatShortWon(f.shortfallWon)}
          </td>
        </tr>
      </tbody>
    </table>
    {!ok && (
      <p className="mt-1 text-xs break-keep text-slate-500">
        부족분은 DSR 여유 안에서 신용대출을 더 받거나 퇴직금 중간정산을 이용하는 방법을 은행·회사에 확인해 보세요. 가능 금액은 사람마다 달라 계산하지 않았어요.
      </p>
    )}
    {bare && (
      <p className="mt-1 text-xs break-keep text-slate-500">
        모기지보험에 가입하지 못하면 대출이 {formatShortWon(f.mortgageWon - bare.mortgageWon)} 줄어
        {bare.shortfallWon > 0 ? <strong className="font-semibold text-amber-700"> {formatShortWon(bare.shortfallWon)}이 부족해요.</strong> : "도 자금은 충분해요."}
      </p>
    )}
    </>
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
    <details className="mt-3 border-t border-slate-200 pt-2">
      <summary className="cursor-pointer text-xs font-semibold text-slate-600">
        주담대 {formatShortWon(f.mortgageWon)} 갚는 방식별 비교
        <span className="ml-1 font-normal text-slate-400">
          {r.years}년 · 연 {r.ratePercent}%
        </span>
      </summary>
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
            <td className="py-1.5 text-right align-top text-slate-600">{formatShortWon(r.equalPITotalInterestWon)}</td>
          </tr>
          <tr>
            <td className="py-1.5 text-slate-500">원금균등</td>
            <td className="py-1.5 text-right font-semibold text-slate-800">
              첫 달 {man(r.equalPrincipalFirstWon)}
              <div className="text-xs font-normal text-slate-400">매달 줄어 마지막 달 {man(r.equalPrincipalLastWon)}</div>
            </td>
            <td className="py-1.5 text-right align-top text-slate-600">{formatShortWon(r.equalPrincipalTotalInterestWon)}</td>
          </tr>
        </tbody>
      </table>
    </details>
  );
}

/** 월 상환액이 실수령액에서 차지하는 비율 */
function BurdenRow({ c }: { c: ReportComplex }) {
  const b = c.burden;
  if (!b) return null;
  return (
    <div className="mt-2 border-t border-slate-200 pt-2 text-sm">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-slate-500">월 상환액(원리금균등)</span>
        <span className="font-semibold text-slate-800">
          {man(b.paymentWon)} <span className="text-xs font-normal text-slate-500">실수령의 {b.paymentPercent}%</span>
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-slate-500">그중 이자(첫 달)</span>
        <span className="font-semibold text-slate-800">
          {man(b.interestWon)} <span className="text-xs font-normal text-slate-500">실수령의 {b.interestPercent}%</span>
        </span>
      </div>
      <p className="mt-0.5 text-[11px] text-slate-400">
        실수령 월 {man(b.monthlyNetWon)}은 세전 연소득으로 추정한 값 · 다른 대출 상환액은 빠져 있어요
      </p>
    </div>
  );
}

const CONFIDENCE: Record<PriceConfidence, { label: string; tone: string }> = {
  high: { label: "가격 신뢰도 높음", tone: "bg-emerald-50 text-emerald-700" },
  medium: { label: "가격 신뢰도 보통", tone: "bg-slate-100 text-slate-600" },
  low: { label: "가격 신뢰도 낮음", tone: "bg-amber-50 text-amber-800" },
};

function priceRange(p: ReportComplex["price"]): string | null {
  if (p.confidence === "high" || p.lowWon == null || p.highWon == null || p.lowWon === p.highWon) return null;
  return `실거래 ${formatShortWon(p.lowWon)}~${formatShortWon(p.highWon)}`;
}

function ConfidenceTag({ p }: { p: ReportComplex["price"] }) {
  if (!p.confidence) return null;
  const c = CONFIDENCE[p.confidence];
  return <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${c.tone}`}>{c.label}</span>;
}

function RankBadge({ c }: { c: ReportComplex }) {
  if (!c.rank) return null;
  return <span className="mr-1 rounded-md bg-[#10182c] px-1.5 py-0.5 text-[11px] font-bold text-white">{c.rank}위</span>;
}

/** 상위 3곳을 한 화면에서 비교 */
function CompareTable({ list }: { list: ReportComplex[] }) {
  if (list.length < 2) return null;
  const rows: { label: string; cell: (c: ReportComplex) => React.ReactNode }[] = [
    {
      label: "가격",
      cell: (c) => (
        <>
          <div className="font-bold text-blue-700">{formatShortWon(c.price.priceWon)}</div>
          {c.price.confidence && <div className="text-[11px] text-slate-400">신뢰도 {CONFIDENCE[c.price.confidence].label.slice(-2)} · {c.price.dealCount}건</div>}
        </>
      ),
    },
    {
      label: "부족 자금",
      cell: (c) =>
        c.funding.shortfallWon > 0 ? <span className="font-semibold text-amber-700">{formatShortWon(c.funding.shortfallWon)}</span> : <span className="text-emerald-700">없음</span>,
    },
    { label: "통근", cell: (c) => (c.commute ? `${c.commute.minutes}분 · 환승 ${c.commute.transfers}` : "—") },
    {
      label: "월 상환",
      cell: (c) =>
        c.burden ? (
          <>
            <div className="font-semibold">{man(c.burden.paymentWon)}</div>
            <div className="text-[11px] text-slate-400">실수령 {c.burden.paymentPercent}%</div>
          </>
        ) : (
          "—"
        ),
    },
    { label: "그중 이자", cell: (c) => (c.burden ? `${man(c.burden.interestWon)} (${c.burden.interestPercent}%)` : "—") },
    { label: "거래 활성도", cell: (c) => (c.turnover ? (c.turnover.newBuild ? "신축(판단 보류)" : `100집 중 ${Math.round(c.turnover.annualRatePercent)}집/년`) : "—") },
  ];
  return (
    <div className="mb-3 overflow-hidden rounded-xl border border-slate-200 bg-white">
      <table className="w-full table-fixed text-xs">
        <thead className="bg-slate-50">
          <tr>
            <th className="w-[22%] py-2" />
            {list.map((c) => (
              <th key={cardId(c)} className="px-1 py-2 text-left align-top font-semibold break-keep text-slate-800">
                <RankBadge c={c} />
                <div className="mt-1">{c.name}</div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.label}>
              <td className="px-2 py-2 align-top text-slate-500">{r.label}</td>
              {list.map((c) => (
                <td key={cardId(c)} className="px-1 py-2 align-top break-keep text-slate-700">
                  {r.cell(c)}
                </td>
              ))}
            </tr>
          ))}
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
        <span className="text-xs text-slate-400">{formatShortWon(maxPriceWon)} 집 기준</span>
      </div>
      <FundingTable f={o.atMaxPrice} />
      <div className="mt-2 text-xs text-slate-500">{o.explanation}</div>
    </div>
  );
}

type Row = { label: string; value: string; sub?: string };

/** 설문의 네 조건 이름 그대로. 고른 조건을 순위대로 앞에 두고, 나머지는 흐리게 */
function priorityRows(c: ReportComplex, priorities: string[]): (Row & { rank: number })[] {
  const rows: Row[] = [];
  if (c.commute) {
    rows.push({
      label: "직주근접",
      value: `${c.commute.destinationLabel}까지 ${c.commute.minutes}분`,
      sub: c.commute.transfers > 0 ? `대중교통 · 환승 ${c.commute.transfers}회` : "대중교통 · 환승 없음",
    });
  }
  const top = c.academy?.topPercent ?? 0;
  rows.push(
    c.academy
      ? {
          label: "학군",
          value: `학원 ${c.academy.count.toLocaleString("ko-KR")}개 · 수도권 상위 ${top < 1 ? top : Math.round(top)}%`,
          sub: "반경 3km 입시·보습 학원 수 기준 · 학교 배정·진학 실적은 미반영",
        }
      : { label: "학군", value: "학원 자료 없음" }
  );
  const change = c.priceTrend.changePercent;
  rows.push(
    change === null
      ? { label: "투자가치", value: "집값 자료 없음" }
      : {
          label: "투자가치",
          value: `${c.priceTrend.areaLabel} 집값 최근 6개월 ${change === 0 ? "변화 없음" : `${Math.abs(change).toFixed(1)}% ${change > 0 ? "상승" : "하락"}`}`,
          sub: "직전 6개월과 비교 · 예측 아님",
        }
  );
  if (c.turnover?.newBuild) {
    rows.push({ label: "환금성", value: "입주 2년 이내라 거래량으로 판단하지 않아요", sub: "점수는 후보 단지 평균으로 계산" });
  } else if (c.turnover) {
    const homes = Math.round(c.turnover.annualRatePercent);
    rows.push({ label: "환금성", value: `1년에 100집 중 ${homes < 1 ? "1집 미만" : `${homes}집`} 거래` });
  }
  const rankOf = (r: Row) => priorities.indexOf(r.label) + 1;
  return rows.map((r) => ({ ...r, rank: rankOf(r) })).sort((a, b) => (a.rank || 9) - (b.rank || 9));
}

function PriorityTable({ c, priorities }: { c: ReportComplex; priorities: string[] }) {
  return (
    <dl className="mt-3 divide-y divide-slate-100 text-sm">
      {priorityRows(c, priorities).map((r) => (
        <div key={r.label} className="flex items-start justify-between gap-3 py-2">
          <dt className={`shrink-0 ${r.rank ? "font-semibold text-slate-700" : "text-slate-400"}`}>
            {r.rank > 0 && <span className="mr-1 rounded-full bg-blue-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">{r.rank}순위</span>}
            {r.label}
          </dt>
          <dd className="text-right break-keep">
            <div className={r.rank ? "font-semibold text-slate-800" : "text-slate-500"}>{r.value}</div>
            {r.sub && <div className="text-xs text-slate-400">{r.sub}</div>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function priceBasis(p: ReportComplex["price"]): string {
  if (p.method === "median6m") return `최근 6개월 중간값 · 실거래 ${p.dealCount}건`;
  return p.dealCount === 1 ? "최근 3개월 실거래 1건" : `최근 3개월 평균 · 실거래 ${p.dealCount}건`;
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
          <span className="block text-sm font-semibold break-keep text-slate-800">
            <RankBadge c={c} />
            {c.name}
          </span>
          <span className="block text-xs break-keep text-slate-400">
            {c.dongLabel.replace(/ \(.*\)$/, "")} · <span className="whitespace-nowrap">전용 {areaText(c.exclusiveAreaM2)}</span>
            {c.commute && <span className="whitespace-nowrap"> · 통근 {c.commute.minutes}분</span>}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-sm font-bold text-blue-700">{formatShortWon(c.price.priceWon)}</span>
          {short > 0 && (
            <span className="block text-xs text-amber-700">{formatShortWon(short)} 부족</span>
          )}
          {short <= 0 && (c.funding.withoutInsurance?.shortfallWon ?? 0) > 0 && (
            <span className="block text-xs text-amber-700">보험 가입 필요</span>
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

function ComplexCard({ c, baseYear, priorities }: { c: ReportComplex; baseYear: number; priorities: string[] }) {
  return (
    <article id={cardId(c)} className="scroll-mt-4 rounded-xl border border-slate-200 bg-white p-4">
      {/* 동네와 단지명이 한 줄에 안 들어가면 단지명이 다음 줄로 내려간다(잘리지 않게) */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-xs whitespace-nowrap text-slate-500">
          {c.dongLabel.replace(" (", "(")}
          {c.inPreferredArea && <span className="ml-1.5 rounded-full bg-blue-50 px-2 py-0.5 font-semibold text-blue-700">희망 동네</span>}
        </span>
        <h3 className="ml-auto text-right text-base font-bold break-keep text-[#10182c]">{c.name}</h3>
      </div>
      {c.rank > 0 && (
        <p className="mt-1 text-xs text-slate-500">
          <RankBadge c={c} />
          적합도 {c.fitScore}점{c.closeToAbove && <span className="ml-1 text-slate-400">· {c.rank - 1}위와 거의 같은 수준</span>}
        </p>
      )}
      <p className="text-right text-xs text-slate-500">
        <strong className="text-base font-bold text-blue-700">{formatShortWon(c.price.priceWon)}</strong> ({priceBasis(c.price)})
      </p>
      {c.price.confidence && (
        <p className="mt-0.5 text-right text-xs text-slate-400">
          <ConfidenceTag p={c.price} />
          {priceRange(c.price) && <span className="ml-1">{priceRange(c.price)}</span>}
        </p>
      )}
      <p className="mt-1 text-[clamp(10px,3.1vw,12px)] whitespace-nowrap text-slate-500">
        {c.households.toLocaleString("ko-KR")}세대 · {c.buildYear > 0 ? `${c.buildYear}년(${baseYear - c.buildYear}년차)` : "준공연도 모름"} · 전용{" "}
        {areaText(c.exclusiveAreaM2)}
      </p>

      {(c.reasons?.length > 0 || c.versusAbove) && (
        <div className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs break-keep text-emerald-900">
          {c.reasons?.length > 0 && <div>✓ 순위 근거: {c.reasons.join(" · ")}</div>}
          {c.versusAbove && <div className="mt-0.5">↔ {c.versusAbove}</div>}
        </div>
      )}
      <PriorityTable c={c} priorities={priorities} />
      <div className="mt-1 rounded-lg bg-amber-50 px-3 py-2 text-xs break-keep text-amber-800">
        ⚠ {c.weaknesses.length > 0 ? c.weaknesses.join(" · ") : "숫자상 두드러진 약점 없음"}
      </div>

      <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2">
        <div className="text-xs font-semibold text-slate-600">자금 계산표</div>
        <FundingTable f={c.funding} />
        <BurdenRow c={c} />
        <RepaymentTable f={c.funding} />
      </div>
    </article>
  );
}

/** 비교표·상세로 보여줄 상위 단지 수(pipeline DETAILED_SIZE와 같게) */
const DETAILED = 3;

function FundingGroup({ title, desc, candidates, list, baseYear, priorities, tone }: {
  title: string;
  desc: string;
  candidates: number;
  list: ReportComplex[];
  baseYear: number;
  priorities: string[];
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
          <CompareTable list={list.slice(0, DETAILED)} />
          {list.slice(0, DETAILED).map((c) => (
            <ComplexCard key={cardId(c)} c={c} baseYear={baseYear} priorities={priorities} />
          ))}
          {list.length > DETAILED && (
            <details className="rounded-xl border border-slate-200 bg-white p-4">
              <summary className="cursor-pointer text-sm font-semibold text-slate-700">
                다른 후보 {list.length - DETAILED}곳 더 보기
                <span className="ml-1 text-xs font-normal text-slate-400">
                  {list.slice(DETAILED).map((c) => `${c.rank}위 ${c.name}`).join(" · ")}
                </span>
              </summary>
              <div className="mt-3 space-y-3">
                {list.slice(DETAILED).map((c) => (
                  <ComplexCard key={cardId(c)} c={c} baseYear={baseYear} priorities={priorities} />
                ))}
              </div>
            </details>
          )}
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
            <div className="text-xs text-blue-900">현금과 주담대로 살 수 있는 집값(부대비용·모기지보험 가입 기준)</div>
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
        <p className="mt-2 text-xs text-slate-400">
          {report.complexes.some((c) => c.rank > 0)
            ? "순위는 입력하신 우선순위 기준 적합도예요. 매수 추천이나 가격 전망이 아니에요. 단지를 누르면 자세한 내용으로 이동해요."
            : "단지를 누르면 자세한 내용으로 이동해요. 추천 순위가 아니에요."}
        </p>
        {report.priceNotice && <p className="mt-2 rounded-xl bg-blue-50 px-3 py-2 text-xs text-blue-900">{report.priceNotice}</p>}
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
        priorities={report.priorityLabels}
        tone="text-emerald-700"
      />
      <FundingGroup
        title="추가 자금 필요"
        desc="조건은 맞지만 현금과 주담대만으로는 모자란 곳이에요. 부족분은 단지마다 표시했어요."
        candidates={report.candidateCounts.needsExtra}
        list={needsExtra}
        baseYear={baseYear}
        priorities={report.priorityLabels}
        tone="text-amber-700"
      />

      <section>
        <h2 className="mb-1 text-sm font-semibold text-slate-700">
          희망 가격대 {formatShortWon(report.desiredPriceMinWon)} ~ {formatShortWon(report.desiredPriceMaxWon)} 자금 사정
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

      <section className="rounded-xl bg-slate-50 p-4 text-sm break-keep text-slate-600">
        <h2 className="mb-1 font-semibold text-slate-700">어떻게 골랐나요?</h2>
        <p>
          가격·평형·세대수{report.commuteLimitMinutes !== null && "·통근시간"} 조건에 맞는 단지를 찾고,{" "}
          {report.priorityLabels.length > 0 ? (
            <>
              그중 <strong>{report.priorityLabels.map((x, i) => `${i + 1}순위 ${x}`).join(", ")}</strong>에 잘 맞는 곳을 골랐어요.
            </>
          ) : (
            "그중 여러 조건이 고르게 좋은 곳을 골랐어요."
          )}{" "}
          광고비를 받고 넣은 단지는 없어요.{" "}
          {report.complexes.some((c) => c.rank > 0)
            ? `자금 묶음마다 ${report.areaNotice ? "희망 동네를 먼저, 그다음 " : ""}적합도 점수 순으로 보여드려요. 점수 차가 작으면 "거의 같은 수준"으로 표시했어요.`
            : `${report.areaNotice ? "희망 동네를 먼저, 그다음 " : ""}낮은 가격부터 보여드리며, 추천 순위가 아니에요.`}
        </p>
        {report.funnel?.length > 0 && (
          <ol className="mt-2 space-y-0.5 text-xs text-slate-500">
            {report.funnel.map((f) => (
              <li key={f.label} className="flex justify-between gap-2">
                <span className="break-keep">{f.label}</span>
                <span className="shrink-0 font-semibold text-slate-700">{f.count.toLocaleString("ko-KR")}곳</span>
              </li>
            ))}
          </ol>
        )}
      </section>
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
