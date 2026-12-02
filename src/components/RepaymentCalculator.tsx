"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import MoneyInput from "./MoneyInput";
import { formatEokwon, formatKoreanWon } from "@/lib/money";
import {
  GRADUATED_ANNUAL_GROWTH_RATE_PERCENT,
  REPAYMENT_METHOD_LABEL,
  RepaymentMethod,
  computeRepaymentSchedule,
  computeRepaymentSummary,
} from "@/lib/repayment";
import { DEFAULT_INTEREST_RATE_PERCENT, DEFAULT_LOAN_YEARS } from "@/lib/regulations";

const SELECTABLE_METHODS: RepaymentMethod[] = ["equalPI", "equalPrincipal", "graduated", "bullet"];

/**
 * ResultView의 "월 상환액 확인하기" 버튼은 /repayment?loan=...&rate=...&years=...&locked=bullet
 * 형태의 쿼리스트링으로 값을 넘깁니다. 서버 상태나 URL 상태 저장소 없이, 클라이언트에서
 * window.location.search만 읽어서 초기값으로 씁니다(정적 export 앱이라 이 방식이 가장 단순함).
 */
function readQueryParams() {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const loan = Number(params.get("loan"));
  const rate = Number(params.get("rate"));
  const years = Number(params.get("years"));
  return {
    loanWon: Number.isFinite(loan) && loan > 0 ? loan : null,
    ratePercent: Number.isFinite(rate) && rate > 0 ? rate : null,
    years: Number.isFinite(years) && years > 0 ? years : null,
    lockToBullet: params.get("locked") === "bullet",
  };
}

export default function RepaymentCalculator() {
  const [loanWon, setLoanWon] = useState(0);
  const [ratePercent, setRatePercent] = useState(DEFAULT_INTEREST_RATE_PERCENT);
  const [years, setYears] = useState(DEFAULT_LOAN_YEARS);
  const [graceYears, setGraceYears] = useState(0);
  const [method, setMethod] = useState<RepaymentMethod>("equalPI");
  const [lockToBullet, setLockToBullet] = useState(false);
  // MoneyInput은 마운트 시점의 value만 내부 입력창 텍스트 초기값으로 쓰고 이후 value prop
  // 변경에는 반응하지 않습니다. 쿼리스트링에서 읽은 값을 실제로 입력창에 보이게 하려면,
  // 그 값이 반영된 뒤 한 번 리마운트시켜야 해서 key를 hydrated 플래그로 바꿔줍니다.
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const query = readQueryParams();
    if (query) {
      if (query.loanWon) setLoanWon(query.loanWon);
      if (query.ratePercent) setRatePercent(query.ratePercent);
      if (query.years) setYears(Math.min(99, query.years));
      if (query.lockToBullet) {
        setLockToBullet(true);
        setMethod("bullet");
      }
    }
    setHydrated(true);
  }, []);

  const effectiveGraceYears = method === "bullet" ? 0 : Math.min(graceYears, Math.max(0, years - 1));
  const repaymentInput = {
    loanWon,
    annualRatePercent: ratePercent,
    years,
    graceYears: effectiveGraceYears,
    method,
  };
  const summary = computeRepaymentSummary(repaymentInput);
  const schedule = computeRepaymentSchedule(repaymentInput);

  return (
    <div className="space-y-6">
      <div>
        <Link href="/" className="text-xs text-slate-400 hover:underline">
          ← 돌아가기
        </Link>
        <h1 className="mt-2 text-xl font-bold text-[#10182c]">월 상환액 계산기</h1>
        <p className="mt-1 text-sm text-slate-500">대출금액·금리·기간·상환방식을 넣으면 월 상환액을 계산해드려요</p>
      </div>

      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <label className="block text-sm text-slate-600">
          대출금액
          <MoneyInput
            key={hydrated ? "hydrated" : "pending"}
            placeholder="예: 3억 또는 300000000"
            value={loanWon}
            onChange={setLoanWon}
            className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </label>

        <label className="block text-sm text-slate-600">
          금리(연 %)
          <input
            type="number"
            min={0}
            step={0.1}
            value={ratePercent}
            onChange={(e) => setRatePercent(Math.max(0, Number(e.target.value) || DEFAULT_INTEREST_RATE_PERCENT))}
            className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </label>

        <label className="block text-sm text-slate-600">
          대출기간(년)
          <input
            type="number"
            min={1}
            max={99}
            value={years}
            onChange={(e) =>
              setYears(Math.min(99, Math.max(1, Number(e.target.value) || DEFAULT_LOAN_YEARS)))
            }
            className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </label>

        {lockToBullet ? (
          <p className="rounded-lg bg-blue-50 p-3 text-xs text-blue-700">
            전세자금대출은 보통 만기(전세 계약 종료) 때 보증금으로 한 번에 갚는{" "}
            <strong>만기일시상환</strong> 방식이라 이 방식으로 고정해서 계산했어요.
          </p>
        ) : (
          <label className="block text-sm text-slate-600">
            상환방식
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as RepaymentMethod)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            >
              {SELECTABLE_METHODS.map((m) => (
                <option key={m} value={m}>
                  {REPAYMENT_METHOD_LABEL[m]}
                </option>
              ))}
            </select>
          </label>
        )}

        {method !== "bullet" && (
          <label className="block text-sm text-slate-600">
            거치기간(년) <span className="text-xs text-slate-400">— 원금 없이 이자만 내는 기간, 없으면 0</span>
            <input
              type="number"
              min={0}
              max={Math.max(0, years - 1)}
              value={graceYears}
              onChange={(e) => setGraceYears(Math.max(0, Number(e.target.value) || 0))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </label>
        )}

        {method === "graduated" && (
          <p className="text-xs text-slate-400">
            체증식은 상환액이 매년 몇 %씩 늘어날지 은행과 개별 협의하는 방식이라 공식 고정비율이
            없어요. 여기서는 연 {GRADUATED_ANNUAL_GROWTH_RATE_PERCENT}% 증가를 가정해서 계산했어요
            — 실제 상품은 다를 수 있어요.
          </p>
        )}
      </div>

      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-medium text-slate-500">월 상환액</h2>

        {summary.graceMonths > 0 && (
          <p className="text-sm text-slate-700">
            거치기간({Math.round(summary.graceMonths / 12 * 10) / 10}년) 중 월 상환액(이자만):{" "}
            <strong>{formatKoreanWon(summary.graceMonthlyPaymentWon)}</strong>
          </p>
        )}

        {method === "bullet" ? (
          <p className="text-sm text-slate-700">
            매달 이자만 <strong>{formatKoreanWon(summary.firstMonthPaymentWon)}</strong>, 만기에
            원금 <strong>{formatEokwon(loanWon)}</strong> 전액을 한 번에 갚아요.
          </p>
        ) : method === "equalPI" ? (
          <p className="text-sm text-slate-700">
            거치기간 이후 매달 동일하게 <strong>{formatKoreanWon(summary.firstMonthPaymentWon)}</strong>
          </p>
        ) : (
          <p className="text-sm text-slate-700">
            거치기간 이후 첫 달 <strong>{formatKoreanWon(summary.firstMonthPaymentWon)}</strong> → 마지막
            달 <strong>{formatKoreanWon(summary.lastMonthPaymentWon)}</strong> (평균{" "}
            {formatKoreanWon(summary.averageMonthlyPaymentWon)})
          </p>
        )}

        <ul className="mt-3 space-y-1 text-sm text-slate-700">
          <li>총 이자: {formatEokwon(summary.totalInterestWon)}</li>
          <li className="font-semibold">총 상환액(원금+이자): {formatEokwon(summary.totalPaymentWon)}</li>
        </ul>

        <p className="mt-3 text-xs text-slate-400">
          실제 상환액은 변동금리 여부, 중도상환, 은행별 상품 조건에 따라 달라질 수 있어요. 이 결과는
          참고용 추정치예요.
        </p>
      </div>

      <details className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <summary className="cursor-pointer select-none text-sm font-medium text-slate-500">
          회차별 상환 스케줄 보기 (전체 {schedule.length}개월)
        </summary>
        <p className="mt-2 text-xs text-slate-400">화면이 좁으면 표를 좌우로 스크롤해서 보세요.</p>
        <div className="mt-2 max-h-96 overflow-x-auto overflow-y-auto rounded-lg border border-slate-100">
          <table className="w-full min-w-[480px] text-right text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-2 py-2 text-left font-medium">회차</th>
                <th className="px-2 py-2 font-medium">원금</th>
                <th className="px-2 py-2 font-medium">이자</th>
                <th className="px-2 py-2 font-medium">월 상환액</th>
                <th className="px-2 py-2 font-medium">잔액</th>
              </tr>
            </thead>
            <tbody>
              {schedule.map((row) => (
                <tr key={row.month} className="border-t border-slate-100 text-slate-700">
                  <td className="px-2 py-1.5 text-left">{row.month}</td>
                  <td className="px-2 py-1.5">{Math.round(row.principalWon).toLocaleString("ko-KR")}</td>
                  <td className="px-2 py-1.5">{Math.round(row.interestWon).toLocaleString("ko-KR")}</td>
                  <td className="px-2 py-1.5 font-medium">{Math.round(row.paymentWon).toLocaleString("ko-KR")}</td>
                  <td className="px-2 py-1.5">{Math.round(row.balanceWon).toLocaleString("ko-KR")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-400">단위: 원. 거치기간이 있으면 그 기간도 회차에 포함돼요.</p>
      </details>
    </div>
  );
}
