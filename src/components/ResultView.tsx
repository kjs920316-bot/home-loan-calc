"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { toBlob } from "html-to-image";
import { CalcResult, LimitBreakdown, RateContext } from "@/lib/types";
import { formatEokwon, formatKoreanWon } from "@/lib/money";
import {
  DEFAULT_LOAN_YEARS,
  FIRST_TIME_BUYER_LTV_CAVEAT,
  FIRST_TIME_BUYER_LTV_SOURCE,
  FIRST_TIME_BUYER_TAX_CAVEAT,
  FIRST_TIME_BUYER_TAX_SOURCE,
  JEONSE_GUARANTEE_SOURCE,
  LOCAL_EDU_TAX_CAVEAT,
} from "@/lib/regulations";

function buildRepaymentLink(loanWon: number, ratePercent: number, years: number, lockToBullet: boolean): string {
  const params = new URLSearchParams({
    loan: String(Math.round(loanWon)),
    rate: String(ratePercent),
    years: String(years),
  });
  if (lockToBullet) params.set("locked", "bullet");
  return `/repayment?${params.toString()}`;
}

function CheckRepaymentButton({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="mt-3 inline-block rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-medium text-blue-700 transition hover:bg-blue-100"
    >
      월 상환액 확인하기 →
    </Link>
  );
}

const BINDING_LABEL: Record<string, string> = {
  ltv: "LTV(담보가치)",
  dsr: "DSR(소득)",
  regionCap: "지역별 절대 상한",
  firstTimeBuyerCap: "생애최초 구입자 대출한도(6억원)",
};

const BINDING_TIP: Record<string, string> = {
  ltv: "담보가치 기준으로 한도가 묶여 있어요. 자기자본을 늘리면 매수 가능가가 올라갈 수 있어요.",
  dsr: "소득 대비 상환 부담 기준으로 한도가 묶여 있어요. 기존 대출을 줄이거나 대출 기간을 늘리면 한도가 늘어날 수 있어요.",
  regionCap: "수도권·규제지역의 집값별 대출 상한(15억 이하 6억, 15~25억 4억, 25억 초과 2억)에 걸려 있어요.",
  firstTimeBuyerCap: "생애최초 구입자는 대출금액이 6억원을 넘을 수 없어요. 법으로 정해진 상한이라 자기자본을 늘려도 이 한도는 그대로예요.",
};

type InfoRow = { label: React.ReactNode; value: React.ReactNode; emphasize?: boolean };

function InfoTable({ rows }: { rows: InfoRow[] }) {
  return (
    <table className="mt-3 w-full border-collapse text-sm">
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} className={i === 0 ? "" : "border-t border-slate-100"}>
            <td
              className={`py-2 pr-3 align-top ${
                row.emphasize ? "font-semibold text-slate-800" : "text-slate-500"
              }`}
            >
              {row.label}
            </td>
            <td
              className={`py-2 text-right align-top ${
                row.emphasize ? "font-bold text-blue-700" : "font-medium text-slate-800"
              }`}
            >
              {row.value}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function CollapsibleNote({ summary, children }: { summary: string; children: React.ReactNode }) {
  return (
    <details className="mt-3 text-xs text-slate-500">
      <summary className="cursor-pointer select-none font-medium text-slate-400 hover:text-slate-600">
        {summary}
      </summary>
      <div className="mt-2 leading-relaxed">{children}</div>
    </details>
  );
}

function LimitExplanation({ breakdown, rateContext }: { breakdown: LimitBreakdown; rateContext: RateContext }) {
  const ltvPercentLabel = `${Math.round(rateContext.ltvPercent * 100)}%`;
  const regulatedNote = rateContext.firstTimeBuyer
    ? `생애최초 구입자라 ${rateContext.loanRestricted ? "수도권·규제지역" : "비규제 지방"} 기준 LTV ${ltvPercentLabel}이 적용됐어요.`
    : rateContext.ltvPercent === 0
      ? "수도권·규제지역에서는 다주택자가 집을 살 때 주담대를 받을 수 없어요(LTV 0%)."
    : rateContext.regionRegulated
      ? `규제지역이라 LTV가 70%에서 ${ltvPercentLabel}로 낮아진 수치예요.`
      : `비규제지역이라 LTV ${ltvPercentLabel}이 적용됐어요.`;

  return (
    <div className="mt-3 space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
      <p>
        <strong>{BINDING_LABEL[breakdown.bindingFactor]}</strong>이(가) 한도를 묶고 있어요.{" "}
        {BINDING_TIP[breakdown.bindingFactor]}
      </p>
      <p className="text-xs text-amber-800">
        LTV {ltvPercentLabel} 기준으로는 {formatEokwon(breakdown.ltvLimitWon)}까지 가능하고, 스트레스 금리(입력
        금리 {rateContext.baseRatePercent}% + 가산 {rateContext.stressAddonPercent}%p ={" "}
        {rateContext.stressRatePercent.toFixed(2)}%) 적용 DSR 기준으로는 {formatEokwon(breakdown.dsrLimitWon)}
        까지 가능해요. 이 중 더 작은 금액이 실제 한도가 돼요. {regulatedNote}
      </p>
    </div>
  );
}

function Disclaimer() {
  return (
    <p className="text-xs leading-relaxed text-slate-400">
      이 결과는 공개된 규정을 적용한 참고용 추정치이며 법적 효력이 없습니다. 세법·금융규제·
      상품 조건은 수시로 바뀌고, 감면·중과·예외 요건과 개별 사정은 반영되지 않습니다. 실제
      신고·계약·대출 전에는 반드시 관련 법령과 소관 기관(금융기관·세무서·지방자치단체 등)의
      안내로 확인하시고, 이 결과만으로 판단하지 마세요. 부동산 매매진단은 금융상품을
      판매·중개·자문하거나 세무 대리를 하지 않으며, 계산 결과의 정확성을 보장하지 않고 이를
      근거로 한 결정에 대해 책임지지 않습니다.{" "}
      <Link href="/terms" className="text-blue-600 underline">
        이용약관 및 면책고지 전문 보기
      </Link>
    </p>
  );
}

function SaveImageButton({ targetRef }: { targetRef: React.RefObject<HTMLDivElement | null> }) {
  const [isSaving, setIsSaving] = useState(false);

  async function handleSaveImage() {
    if (!targetRef.current || isSaving) return;
    setIsSaving(true);
    try {
      const blob = await toBlob(targetRef.current, {
        backgroundColor: "#f5f8fc",
        pixelRatio: 2,
      });
      if (!blob) return;

      const file = new File([blob], "부동산매매진단_결과.png", { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (data?: ShareData) => boolean };
      if (nav.canShare && nav.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "부동산 매매진단 결과" });
        return;
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "부동산매매진단_결과.png";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch {
      // 사용자가 공유 시트를 취소한 경우 등 — 조용히 무시
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="flex justify-end">
      <button
        type="button"
        onClick={handleSaveImage}
        disabled={isSaving}
        aria-label="결과 이미지로 저장"
        title="결과 이미지로 저장"
        className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-blue-200 hover:text-blue-600 disabled:opacity-50"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-5 w-5"
        >
          <path d="M12 3v12m0 0l-4-4m4 4l4-4" />
          <path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
        </svg>
      </button>
    </div>
  );
}

function ResultNav({ onBack, onRestart }: { onBack?: () => void; onRestart?: () => void }) {
  if (!onBack && !onRestart) return null;
  return (
    <div className="flex gap-4">
      {onBack && (
        <button type="button" onClick={onBack} className="text-sm text-slate-500 underline">
          이전 단계로 돌아가기
        </button>
      )}
      {onRestart && (
        <button type="button" onClick={onRestart} className="text-sm text-slate-500 underline">
          처음부터 다시 하기
        </button>
      )}
    </div>
  );
}

export default function ResultView({
  result,
  onBack,
  onRestart,
  interestRatePercent,
}: {
  result: CalcResult;
  onBack?: () => void;
  onRestart?: () => void;
  /** 월 상환액 계산기로 넘길 때 기본값으로 쓸 금리. 안 주면 결과 화면엔 그냥 안 보여줌(버튼 숨김 아님, 계산기 쪽 기본값 사용). */
  interestRatePercent?: number;
}) {
  const captureRef = useRef<HTMLDivElement>(null);

  if (result.blocked) {
    return (
      <div className="space-y-6">
        <SaveImageButton targetRef={captureRef} />
        <div ref={captureRef} className="space-y-6 bg-[#f5f8fc]">
          <section className="rounded-2xl border border-red-200 bg-red-50 p-5">
            <h2 className="text-sm font-medium text-red-600">대출 불가</h2>
            <p className="mt-2 text-sm text-red-900">{result.reason}</p>
          </section>
          <p className="text-xs text-slate-400">기준일: {result.dataAsOf}</p>
        </div>
        <ResultNav onBack={onBack} onRestart={onRestart} />
        <Disclaimer />
      </div>
    );
  }

  const {
    breakdown,
    rateContext,
    estimatedAffordableRangeWon,
    recommendations,
    dataAsOf,
    taxRateSource,
    targetPurchaseResult,
    targetJeonseResult,
  } = result;

  // 대출 한도 분해는 가능하면 사용자가 위에서 입력한 목표 매물 가격을 기준으로 보여주고
  // (갭투자는 은행 대출 자체가 없으니 제외), 목표 매물이 없거나(범위만 궁금해요) 전세를
  // 선택한 경우에만 "최대 매수 가능가" 기준으로 대신 보여줍니다.
  const showLimitBreakdown = !targetPurchaseResult || !targetPurchaseResult.isGapInvestment;
  const limitBreakdown = targetPurchaseResult?.limitBreakdown ?? breakdown;
  const limitBasisPriceWon = targetPurchaseResult ? targetPurchaseResult.priceWon : estimatedAffordableRangeWon[1];
  const limitBasisLabel = targetPurchaseResult
    ? `목표 매물 가격 ${formatEokwon(limitBasisPriceWon)} 기준`
    : `최대 매수 가능가 ${formatEokwon(limitBasisPriceWon)} 기준`;

  return (
    <div className="space-y-6">
      <SaveImageButton targetRef={captureRef} />

      <div ref={captureRef} className="space-y-6 bg-[#f5f8fc]">
        {targetPurchaseResult && (
          <section
            className={`rounded-2xl border p-5 ${
              targetPurchaseResult.feasible ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"
            }`}
          >
            <h2
              className={`text-sm font-medium ${
                targetPurchaseResult.feasible ? "text-emerald-700" : "text-red-600"
              }`}
            >
              목표 매물({formatEokwon(targetPurchaseResult.priceWon)}) 매수 {targetPurchaseResult.feasible ? "가능" : "불가"}
            </h2>

            {!targetPurchaseResult.feasible && (
              <p className="mt-1 text-sm text-red-900">
                {targetPurchaseResult.isGapInvestment ? "전세보증금을 제외하고도" : "대출을 최대로 받아도"}{" "}
                자기자본이 <strong>{formatEokwon(targetPurchaseResult.shortfallWon)}</strong> 부족해요.
              </p>
            )}

            <InfoTable
              rows={[
                {
                  label: (
                    <>
                      필요 자기자본{" "}
                      <span className="text-xs text-slate-400">
                        {targetPurchaseResult.isGapInvestment ? "(전세보증금 제외)" : "(대출 최대로 받았을 때 기준)"}
                      </span>
                    </>
                  ),
                  value: formatEokwon(targetPurchaseResult.costBreakdown.requiredEquityWon),
                },
                targetPurchaseResult.isGapInvestment
                  ? { label: "전세보증금", value: formatEokwon(targetPurchaseResult.costBreakdown.jeonseDepositWon) }
                  : {
                      label: "이 매물 가격 기준 대출금(최대)",
                      value: formatEokwon(targetPurchaseResult.costBreakdown.loanWon),
                    },
                {
                  label: (
                    <>
                      취득세{" "}
                      <span className="text-xs text-slate-400">(지방교육세 포함, 농특세 제외)</span>
                    </>
                  ),
                  value: (
                    <>
                      {formatEokwon(targetPurchaseResult.costBreakdown.acquisitionTaxWon)}
                      {targetPurchaseResult.costBreakdown.firstTimeBuyerTaxReliefWon > 0 && (
                        <span className="block text-xs font-normal text-blue-600">
                          생애최초 감면 -
                          {formatKoreanWon(targetPurchaseResult.costBreakdown.firstTimeBuyerTaxReliefWon)} 적용
                        </span>
                      )}
                    </>
                  ),
                },
                { label: "중개수수료(복비)", value: formatEokwon(targetPurchaseResult.costBreakdown.brokerageFeeWon) },
                { label: "이사비(추정)", value: formatEokwon(targetPurchaseResult.costBreakdown.movingCostWon) },
                { label: "기타비용(추정)", value: formatEokwon(targetPurchaseResult.costBreakdown.miscCostWon) },
                {
                  label: "총 필요자금",
                  value: formatEokwon(targetPurchaseResult.costBreakdown.totalCashNeededWon),
                  emphasize: true,
                },
              ]}
            />

            {targetPurchaseResult.feasible &&
              !targetPurchaseResult.isGapInvestment &&
              targetPurchaseResult.costBreakdown.loanWon > 0 && (
                <CheckRepaymentButton
                  href={buildRepaymentLink(
                    targetPurchaseResult.costBreakdown.loanWon,
                    interestRatePercent ?? 4.5,
                    DEFAULT_LOAN_YEARS,
                    false
                  )}
                />
              )}

            <CollapsibleNote summary="비용 추정 기준 보기">
              <p>
                이사비·기타비용(법무사/국민주택채권 등)은 공식 수치가 아닌 보수적 추정값이라 실제
                견적과 차이가 날 수 있어요.
              </p>
              {!targetPurchaseResult.isGapInvestment && (
                <p className="mt-2">
                  위 대출금과 아래 &quot;대출 한도 분해&quot;의 최종 대출 한도는 같은 매물
                  가격({formatEokwon(targetPurchaseResult.priceWon)})을 기준으로 계산한 같은
                  숫자예요.
                </p>
              )}
            </CollapsibleNote>
          </section>
        )}

        {targetJeonseResult && (
          <section
            className={`rounded-2xl border p-5 ${
              targetJeonseResult.feasible ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"
            }`}
          >
            <h2
              className={`text-sm font-medium ${targetJeonseResult.feasible ? "text-emerald-700" : "text-red-600"}`}
            >
              희망 전세({formatEokwon(targetJeonseResult.depositWon)}) {targetJeonseResult.feasible ? "가능" : "불가"}
            </h2>

            {!targetJeonseResult.eligible ? (
              <p className="mt-1 text-sm text-red-900">{targetJeonseResult.ineligibleReason}</p>
            ) : (
              <>
                {!targetJeonseResult.feasible && (
                  <p className="mt-1 text-sm text-red-900">
                    전세자금대출을 최대로 받아도 자기자본이{" "}
                    <strong>{formatEokwon(targetJeonseResult.shortfallWon)}</strong> 부족해요.
                  </p>
                )}
                <ul className="mt-3 space-y-1 text-sm">
                  <li>전세자금대출 한도(최대): {formatEokwon(targetJeonseResult.costBreakdown.guaranteeLoanWon)}</li>
                  <li className="font-semibold">
                    필요 자기자본: {formatEokwon(targetJeonseResult.costBreakdown.requiredEquityWon)}
                  </li>
                </ul>

                {targetJeonseResult.feasible && targetJeonseResult.costBreakdown.guaranteeLoanWon > 0 && (
                  <CheckRepaymentButton
                    href={buildRepaymentLink(
                      targetJeonseResult.costBreakdown.guaranteeLoanWon,
                      interestRatePercent ?? 4.5,
                      DEFAULT_LOAN_YEARS,
                      true
                    )}
                  />
                )}

                <p className="mt-3 text-xs text-slate-500">
                  {JEONSE_GUARANTEE_SOURCE} 기준이에요. 소득 수준에 따른 한도(상환능력별 한도)는
                  반영하지 않았고, 기존에 받은 전세자금보증이 없다고 가정했어요 — 실제 한도는 이보다
                  낮을 수 있어요. HUG·SGI 등 다른 보증기관은 조건이 다를 수 있으니 은행에서 비교해
                  보세요.
                </p>
              </>
            )}
          </section>
        )}

        {!targetPurchaseResult && !targetJeonseResult && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-medium text-slate-500">매수 가능 가격대</h2>
            <p className="mt-1 text-2xl font-bold text-blue-600">
              {formatEokwon(estimatedAffordableRangeWon[0])} ~ {formatEokwon(estimatedAffordableRangeWon[1])}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              지금 가진 자산을 자기자본으로 전부 쓰고, LTV·DSR 중 더 작은(더 빡빡한) 쪽 기준으로
              대출을 한도까지 받는다고 가정했을 때 살 수 있는 가격 범위예요(최대 매수 가능가의
              95%~100%).
            </p>
          </section>
        )}

        {showLimitBreakdown && (
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-medium text-slate-500">
              대출 한도 분해 <span className="font-normal text-slate-400">({limitBasisLabel})</span>
            </h2>
            <InfoTable
              rows={[
                {
                  label: (
                    <>
                      LTV 기준 한도{" "}
                      <span className="text-xs text-slate-400">
                        ({formatEokwon(limitBasisPriceWon)} × {Math.round(rateContext.ltvPercent * 100)}%)
                      </span>
                    </>
                  ),
                  value: formatEokwon(limitBreakdown.ltvLimitWon),
                },
                { label: "DSR 기준 한도 (스트레스 금리 적용)", value: formatEokwon(limitBreakdown.dsrLimitWon) },
                ...(limitBreakdown.regionCapWon !== null
                  ? [{ label: "지역별 절대 상한", value: formatEokwon(limitBreakdown.regionCapWon) }]
                  : []),
                ...(limitBreakdown.firstTimeBuyerCapWon !== null
                  ? [{ label: "생애최초 구입자 대출한도", value: formatEokwon(limitBreakdown.firstTimeBuyerCapWon) }]
                  : []),
                { label: "최종 대출 한도", value: formatEokwon(limitBreakdown.finalLimitWon), emphasize: true },
              ]}
            />
            <LimitExplanation breakdown={limitBreakdown} rateContext={rateContext} />
            {limitBreakdown.firstTimeBuyerCapWon !== null && (
              <p className="mt-3 text-xs text-slate-500">
                생애최초 LTV·한도 출처: {FIRST_TIME_BUYER_LTV_SOURCE}. {FIRST_TIME_BUYER_LTV_CAVEAT}
                <br />
                생애최초 취득세 감면 출처: {FIRST_TIME_BUYER_TAX_SOURCE}. {FIRST_TIME_BUYER_TAX_CAVEAT}
              </p>
            )}
            <p className="mt-3 text-xs text-slate-500">
              LTV 기준 한도에는 방공제(소액임차인 최우선변제금)가 차감되어 있을 수 있어요
              (모기지신용보험·보증 가입 가능 여부로 조정). {LOCAL_EDU_TAX_CAVEAT}
            </p>
          </section>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-medium text-slate-500">참고할 만한 정책대출</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            {recommendations.map((rec) => (
              <span key={rec} className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
                {rec}
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-400">
            정확한 소득·자산 요건까지 따진 건 아니라 이런 상품도 있다는 정도로만 참고해주세요. 이
            계산기의 핵심은 특정 대출상품 매칭이 아니라 전체 자금흐름으로 거래(매매·전세) 가능
            여부를 보는 거예요.
          </p>
        </section>

        <p className="text-xs text-slate-400">
          취득세 산정 출처: {taxRateSource}
          <br />
          그 외 LTV/DSR 기준: {dataAsOf}
        </p>
      </div>

      <ResultNav onBack={onBack} onRestart={onRestart} />
      <Disclaimer />
    </div>
  );
}
