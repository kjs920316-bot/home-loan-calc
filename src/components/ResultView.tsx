"use client";

import { CalcResult } from "@/lib/types";
import { formatEokwon } from "@/lib/money";

function formatWon(won: number): string {
  return `${Math.round(won / 10000).toLocaleString()}만원`;
}

const BINDING_LABEL: Record<string, string> = {
  ltv: "LTV(담보가치)",
  dsr: "DSR(소득)",
  regionCap: "지역별 절대 상한",
};

const BINDING_TIP: Record<string, string> = {
  ltv: "담보가치 기준으로 한도가 묶여 있어요. 자기자본을 늘리면 매수 가능가가 올라갈 수 있어요.",
  dsr: "소득 대비 상환 부담 기준으로 한도가 묶여 있어요. 기존 대출을 줄이거나 대출 기간을 늘리면 한도가 늘어날 수 있어요.",
  regionCap: "지역별 절대 상한에 걸려 있어요. 다른 지역을 고려하거나 상한 기준을 다시 확인해보세요.",
};

const DISCLAIMER =
  "본 계산 결과는 참고용 추정치이며 법적 효력이 없습니다. 실제 대출 한도는 금융기관 심사 결과에 따라 달라질 수 있습니다. 실제 신청은 해당 금융기관에서 진행하세요.";

export default function ResultView({ result }: { result: CalcResult }) {
  if (result.blocked) {
    return (
      <div className="space-y-6">
        <section className="rounded-lg border border-red-200 bg-red-50 p-5">
          <h2 className="text-sm font-medium text-red-600">대출 불가</h2>
          <p className="mt-2 text-sm text-red-900">{result.reason}</p>
        </section>
        <p className="text-xs text-neutral-400">
          기준일: {result.dataAsOf}. {DISCLAIMER}
        </p>
      </div>
    );
  }

  const { breakdown, estimatedAffordableRangeWon, recommendations, dataAsOf, taxRateSource } = result;

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-neutral-200 p-5">
        <h2 className="text-sm font-medium text-neutral-500">예상 매수 가능 가격대</h2>
        <p className="mt-1 text-2xl font-semibold">
          {formatEokwon(estimatedAffordableRangeWon[0])} ~ {formatEokwon(estimatedAffordableRangeWon[1])}
        </p>
      </section>

      <section className="rounded-lg border border-neutral-200 p-5">
        <h2 className="text-sm font-medium text-neutral-500">대출 한도 분해</h2>
        <ul className="mt-2 space-y-1 text-sm">
          <li>LTV 기준 한도: {formatWon(breakdown.ltvLimitWon)}</li>
          <li>DSR 기준 한도 (스트레스 금리 적용): {formatWon(breakdown.dsrLimitWon)}</li>
          {breakdown.regionCapWon !== null && (
            <li>지역별 절대 상한: {formatWon(breakdown.regionCapWon)}</li>
          )}
          <li className="font-semibold">최종 대출 한도: {formatWon(breakdown.finalLimitWon)}</li>
        </ul>
        <p className="mt-3 rounded bg-amber-50 p-3 text-sm text-amber-900">
          <strong>{BINDING_LABEL[breakdown.bindingFactor]}</strong>이(가) 한도를 묶고 있어요.{" "}
          {BINDING_TIP[breakdown.bindingFactor]}
        </p>
      </section>

      <section className="rounded-lg border border-neutral-200 p-5">
        <h2 className="text-sm font-medium text-neutral-500">적합 대출상품 추천</h2>
        <ul className="mt-2 space-y-2">
          {recommendations.map((rec) => (
            <li key={rec.productName} className="text-sm">
              <span className="font-medium">{rec.productName}</span>
              <span className="block text-neutral-500">{rec.reason}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="text-xs text-neutral-400">
        취득세 산정 출처: {taxRateSource}
        <br />
        그 외 LTV/DSR 기준: {dataAsOf}. {DISCLAIMER}
      </p>
    </div>
  );
}
