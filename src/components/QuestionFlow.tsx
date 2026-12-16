"use client";

import { useEffect, useState } from "react";
import { registerBackHandler } from "@/lib/hardwareBack";
import { logAnalyticsEvent } from "@/lib/analytics";
import { Answers, HousingStatus } from "@/lib/types";
import {
  BANGONGJE_SOURCE,
  DEFAULT_INTEREST_RATE_PERCENT,
  FIRST_TIME_BUYER_HINT_CAVEAT,
  FIRST_TIME_BUYER_LOAN_CAP_WON,
  FIRST_TIME_BUYER_LTV_PERCENT_NON_REGULATED,
  FIRST_TIME_BUYER_LTV_PERCENT_REGULATED,
  FIRST_TIME_BUYER_TAX_RELIEF_CAP_WON,
  PROVINCES,
  REGIONS,
  REGULATED_AREA_EXPLANATION,
  getBangongjeWon,
  getRegion,
  getRegionsByProvince,
  getStressDsrAddonPercent,
} from "@/lib/regulations";
import { calculate } from "@/lib/calc";
import { formatKoreanWon } from "@/lib/money";
import ResultView from "./ResultView";
import MoneyInput from "./MoneyInput";

const TOTAL_STEPS = 9;

const DEFAULT_ANSWERS: Answers = {
  housingStatus: "none",
  firstTimeBuyer: false,
  mciMcgAvailable: false,
  regionCode: REGIONS[0].code,
  assetsWon: 0,
  annualGrossIncomeWon: 0,
  existingDebt: { hasExistingDebt: false, monthlyPaymentWon: 0 },
  interestRatePercent: DEFAULT_INTEREST_RATE_PERCENT,
  marriage: { married: false },
  children: { hasChildren: false },
  targetProperty: {
    hasTarget: false,
    transactionType: "purchase",
    priceWon: 0,
    isGapInvestment: false,
    expectedJeonseDepositWon: 0,
  },
};

function StepShell({
  step,
  title,
  children,
  onBack,
  onNext,
  nextDisabled,
  nextLabel,
}: {
  step: number;
  title: string;
  children: React.ReactNode;
  onBack?: () => void;
  onNext: () => void;
  nextDisabled?: boolean;
  nextLabel?: string;
}) {
  return (
    <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="text-xs font-medium text-blue-500">
        {step} / {TOTAL_STEPS}
      </div>
      <h2 className="text-lg font-semibold text-[#10182c]">{title}</h2>
      {children}
      <div className="flex gap-2 pt-2">
        {onBack && (
          <button
            onClick={onBack}
            className="rounded-lg border border-slate-400 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
          >
            이전
          </button>
        )}
        <button
          onClick={onNext}
          disabled={nextDisabled}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-30 disabled:hover:bg-blue-600"
        >
          {nextLabel ?? "다음"}
        </button>
      </div>
    </div>
  );
}

function OptionButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full min-w-0 rounded-lg border px-4 py-3 text-left text-sm transition ${
        selected
          ? "border-blue-500 bg-blue-50 font-medium text-blue-700 ring-1 ring-blue-500"
          : "border-slate-200 text-slate-700 hover:border-blue-300 hover:bg-blue-50/40"
      }`}
    >
      {children}
    </button>
  );
}

function RegionPicker({ regionCode, onChange }: { regionCode: string; onChange: (code: string) => void }) {
  const currentRegion = getRegion(regionCode);
  const [provinceCode, setProvinceCode] = useState(currentRegion.provinceCode);
  const districts = getRegionsByProvince(provinceCode);

  return (
    <div className="space-y-3">
      <label className="block text-sm text-slate-600">
        시/도
        <select
          value={provinceCode}
          onChange={(e) => {
            const nextProvinceCode = e.target.value;
            setProvinceCode(nextProvinceCode);
            const firstDistrict = getRegionsByProvince(nextProvinceCode)[0];
            if (firstDistrict) onChange(firstDistrict.code);
          }}
          className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        >
          {PROVINCES.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      {districts.length > 1 && (
        <label className="block text-sm text-slate-600">
          시/군/구
          <select
            value={regionCode}
            onChange={(e) => onChange(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            {districts.map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <p className={`text-sm font-semibold ${currentRegion.regulated ? "text-red-600" : "text-blue-600"}`}>
        {currentRegion.name} — {currentRegion.regulated ? "규제지역" : "비규제지역"}
      </p>

      <details className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
        <summary className="cursor-pointer select-none text-slate-600">규제지역이면 뭐가 달라지나요?</summary>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          {REGULATED_AREA_EXPLANATION.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>

      <p className="text-xs text-slate-400">
        동 단위까지는 공식 데이터를 구조화된 형태로 찾지 못해서 시/군/구 단위까지만 제공해요.
        서울 25개구 전역과 경기도 일부 지역(목록에 있는 곳)만 규제지역이고, 나머지는 비규제로
        처리해요.
      </p>
    </div>
  );
}

export default function QuestionFlow() {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>(DEFAULT_ANSWERS);

  const next = () => setStep((s) => Math.min(s + 1, TOTAL_STEPS));
  const back = () => setStep((s) => Math.max(s - 1, 0));

  useEffect(() => {
    if (step === 0) return;
    return registerBackHandler(() => {
      back();
      return true;
    });
  }, [step]);

  useEffect(() => {
    if (step === TOTAL_STEPS) {
      const result = calculate(answers);
      logAnalyticsEvent("result_view", {
        blocked: result.blocked ? 1 : 0,
        has_target: answers.targetProperty.hasTarget ? 1 : 0,
        target_feasible:
          !result.blocked && result.targetPurchaseResult ? (result.targetPurchaseResult.feasible ? 1 : 0) : -1,
      });
    } else {
      logAnalyticsEvent("question_step_view", { step: step + 1, total_steps: TOTAL_STEPS });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  if (step === TOTAL_STEPS) {
    const result = calculate(answers);
    return (
      <ResultView
        result={result}
        onBack={back}
        onRestart={() => {
          setAnswers(DEFAULT_ANSWERS);
          setStep(0);
        }}
        interestRatePercent={answers.interestRatePercent}
      />
    );
  }

  switch (step) {
    case 0:
      return (
        <StepShell key={step} step={1} title="현재 주택 보유 현황은?" onNext={next}>
          <div className="space-y-2">
            {(
              [
                ["none", "무주택"],
                ["one", "1주택 (일시적 2주택 포함)"],
                ["multiple", "다주택"],
              ] as [HousingStatus, string][]
            ).map(([value, label]) => (
              <OptionButton
                key={value}
                selected={answers.housingStatus === value}
                onClick={() =>
                  setAnswers({
                    ...answers,
                    housingStatus: value,
                    firstTimeBuyer: value === "none" ? answers.firstTimeBuyer : false,
                  })
                }
              >
                {label}
              </OptionButton>
            ))}
          </div>

          {answers.housingStatus === "none" && (
            <div className="space-y-2 border-t border-slate-200 pt-3">
              <p className="text-sm text-slate-600">
                본인과 배우자 모두 과거에 주택을 소유한 적이 없는 생애최초 구입이신가요?
              </p>
              <div className="flex gap-2">
                <OptionButton
                  selected={!answers.firstTimeBuyer}
                  onClick={() => setAnswers({ ...answers, firstTimeBuyer: false })}
                >
                  아니요
                </OptionButton>
                <OptionButton
                  selected={answers.firstTimeBuyer}
                  onClick={() => setAnswers({ ...answers, firstTimeBuyer: true })}
                >
                  네, 생애최초예요
                </OptionButton>
              </div>
              <p className="text-xs text-slate-400">
                생애최초면 LTV 규제지역 {Math.round(FIRST_TIME_BUYER_LTV_PERCENT_REGULATED * 100)}% / 비규제지역{" "}
                {Math.round(FIRST_TIME_BUYER_LTV_PERCENT_NON_REGULATED * 100)}%(대출 최대{" "}
                {formatKoreanWon(FIRST_TIME_BUYER_LOAN_CAP_WON)}), 취득세 최대{" "}
                {formatKoreanWon(FIRST_TIME_BUYER_TAX_RELIEF_CAP_WON)}까지 감면받을 수 있어요.{" "}
                {FIRST_TIME_BUYER_HINT_CAVEAT}
              </p>
            </div>
          )}
        </StepShell>
      );

    case 1:
      return (
        <StepShell key={step} step={2} title="주택 거래 예정 지역은?" onBack={back} onNext={next}>
          <RegionPicker
            regionCode={answers.regionCode}
            onChange={(code) => setAnswers({ ...answers, regionCode: code })}
          />

          <div className="space-y-2 border-t border-slate-200 pt-3">
            <p className="text-sm text-slate-600">
              모기지신용보험(MCI)·모기지신용보증(MCG)에 가입할 수 있나요?
            </p>
            <div className="flex gap-2">
              <OptionButton
                selected={!answers.mciMcgAvailable}
                onClick={() => setAnswers({ ...answers, mciMcgAvailable: false })}
              >
                아니요/잘 모름
              </OptionButton>
              <OptionButton
                selected={answers.mciMcgAvailable}
                onClick={() => setAnswers({ ...answers, mciMcgAvailable: true })}
              >
                네, 가입 가능해요
              </OptionButton>
            </div>
            <p className="text-xs text-slate-400">
              가입하지 않으면(또는 모르면) 은행이 대출 한도에서 &quot;방공제&quot;(소액임차인
              최우선변제금, {formatKoreanWon(getBangongjeWon(answers.regionCode))})를 미리 빼고
              계산해요. MCI·MCG에 가입하면 이 차감이 빠져요 — 가입 가능 여부는 은행·상품마다
              다르니 대출받을 은행에서 확인해주세요. ({BANGONGJE_SOURCE})
            </p>
          </div>
        </StepShell>
      );

    case 2:
      return (
        <StepShell
          key={step}
          step={3}
          title="현재 보유 자산(자기자본)은 얼마인가요?"
          onBack={back}
          onNext={next}
          nextDisabled={answers.assetsWon <= 0}
        >
          <MoneyInput
            placeholder="예: 3.8억 또는 380000000"
            value={answers.assetsWon}
            onChange={(won) => setAnswers({ ...answers, assetsWon: won })}
          />
          <p className="text-xs text-slate-400">&quot;3.8억&quot;, &quot;3억 8000만&quot;처럼 입력해도 자동으로 숫자로 바뀌어요.</p>
        </StepShell>
      );

    case 3:
      return (
        <StepShell
          key={step}
          step={4}
          title="세전 연소득은 얼마인가요?"
          onBack={back}
          onNext={next}
          nextDisabled={answers.annualGrossIncomeWon <= 0}
        >
          <MoneyInput
            placeholder="예: 6천만 또는 60000000"
            value={answers.annualGrossIncomeWon}
            onChange={(won) => setAnswers({ ...answers, annualGrossIncomeWon: won })}
          />
          <p className="text-xs text-slate-400">
            원천징수영수증 상 총급여(세전) 기준으로 입력해주세요. 실수령액(세후)이 아닙니다.
          </p>
        </StepShell>
      );

    case 4:
      return (
        <StepShell key={step} step={5} title="현재 기존 대출이 있나요?" onBack={back} onNext={next}>
          <div className="space-y-2">
            <OptionButton
              selected={!answers.existingDebt.hasExistingDebt}
              onClick={() =>
                setAnswers({ ...answers, existingDebt: { hasExistingDebt: false, monthlyPaymentWon: 0 } })
              }
            >
              없어요
            </OptionButton>
            <OptionButton
              selected={answers.existingDebt.hasExistingDebt}
              onClick={() =>
                setAnswers({
                  ...answers,
                  existingDebt: { hasExistingDebt: true, monthlyPaymentWon: answers.existingDebt.monthlyPaymentWon },
                })
              }
            >
              있어요 (신용대출, 카드론, 자동차할부, 기존 주담대 등)
            </OptionButton>
          </div>

          {answers.existingDebt.hasExistingDebt && (
            <div className="space-y-2 border-t border-slate-200 pt-3">
              <label className="block text-sm text-slate-600">
                기존 대출 월 원리금상환액 합계(원)
                <MoneyInput
                  placeholder="예: 50만 또는 500000"
                  value={answers.existingDebt.monthlyPaymentWon}
                  onChange={(won) =>
                    setAnswers({
                      ...answers,
                      existingDebt: { ...answers.existingDebt, monthlyPaymentWon: won },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </label>
              <p className="text-xs text-slate-400">
                신용대출 등은 실제 상환방식과 무관하게 DSR 산정 시 불리하게 반영될 수 있어요. 모를
                경우 대략적인 월 상환액을 입력해주세요.
              </p>

              {answers.housingStatus !== "none" && (
                <div className="space-y-2 border-t border-slate-200 pt-3">
                  <p className="text-sm text-slate-600">
                    이 중 지금 살고 계신 집의 주택담보대출이 있다면, 새 집을 사기 전(또는 동시)에
                    그 집을 팔아서 상환할 예정인가요?
                  </p>
                  <div className="flex gap-2">
                    <OptionButton
                      selected={answers.existingDebt.willBeSettledBySaleBeforeNewLoan === true}
                      onClick={() =>
                        setAnswers({
                          ...answers,
                          existingDebt: { ...answers.existingDebt, willBeSettledBySaleBeforeNewLoan: true },
                        })
                      }
                    >
                      네, 매도하면서 상환돼요
                    </OptionButton>
                    <OptionButton
                      selected={!answers.existingDebt.willBeSettledBySaleBeforeNewLoan}
                      onClick={() =>
                        setAnswers({
                          ...answers,
                          existingDebt: { ...answers.existingDebt, willBeSettledBySaleBeforeNewLoan: false },
                        })
                      }
                    >
                      아니요 (계속 유지되거나, 주택담보대출 아님)
                    </OptionButton>
                  </div>
                  <p className="text-xs text-slate-400">
                    매도와 함께 없어질 대출이면 DSR 계산에서 제외해요. 일시적 2주택처럼 새 대출을
                    먼저 받고 나중에 파는 경우엔 그 기간 동안 두 대출이 같이 잡히니 &quot;아니요&quot;를
                    선택해주세요.
                  </p>
                </div>
              )}
            </div>
          )}
        </StepShell>
      );

    case 5:
      return (
        <StepShell key={step} step={6} title="적용할 대출 금리는 몇 %인가요?" onBack={back} onNext={next}>
          <input
            type="number"
            min={0}
            step={0.1}
            value={answers.interestRatePercent}
            onChange={(e) =>
              setAnswers({
                ...answers,
                interestRatePercent: Math.max(0, Number(e.target.value) || DEFAULT_INTEREST_RATE_PERCENT),
              })
            }
            className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
          <p className="text-xs text-slate-400">
            기본값 {DEFAULT_INTEREST_RATE_PERCENT}%가 적용돼요. DSR 계산 시에는 여기에 스트레스
            가산금리(규제지역 {getStressDsrAddonPercent(true)}%p, 비규제지역{" "}
            {getStressDsrAddonPercent(false)}%p — 금융위원회 행정지도 공고 제2026-362호 기준)가
            자동으로 더해집니다.
          </p>
        </StepShell>
      );

    case 6:
      return (
        <StepShell key={step} step={7} title="결혼하셨나요?" onBack={back} onNext={next}>
          <div className="space-y-2">
            <OptionButton
              selected={!answers.marriage.married}
              onClick={() => setAnswers({ ...answers, marriage: { married: false } })}
            >
              아니요
            </OptionButton>
            <OptionButton
              selected={answers.marriage.married}
              onClick={() =>
                setAnswers({ ...answers, marriage: { married: true, registered: true, yearsSinceMarriage: 0 } })
              }
            >
              네
            </OptionButton>
          </div>

          {answers.marriage.married && (
            <div className="space-y-3 border-t border-slate-200 pt-3">
              <label className="block text-sm text-slate-600">
                혼인신고를 하셨나요?
                <div className="mt-1 flex gap-2">
                  <OptionButton
                    selected={answers.marriage.registered === true}
                    onClick={() => setAnswers({ ...answers, marriage: { ...answers.marriage, registered: true } })}
                  >
                    했어요
                  </OptionButton>
                  <OptionButton
                    selected={answers.marriage.registered === false}
                    onClick={() => setAnswers({ ...answers, marriage: { ...answers.marriage, registered: false } })}
                  >
                    아직이요
                  </OptionButton>
                </div>
              </label>
              <label className="block text-sm text-slate-600">
                혼인신고 후 몇 년 지났나요?
                <input
                  type="number"
                  min={0}
                  value={answers.marriage.yearsSinceMarriage ?? 0}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    setAnswers({
                      ...answers,
                      marriage: { ...answers.marriage, yearsSinceMarriage: Math.max(0, Number(e.target.value) || 0) },
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </label>
            </div>
          )}
        </StepShell>
      );

    case 7:
      return (
        <StepShell
          key={step}
          step={8}
          title="자녀가 있나요? (출산 예정 포함)"
          onBack={back}
          onNext={next}
        >
          <div className="space-y-2">
            <OptionButton
              selected={!answers.children.hasChildren}
              onClick={() => setAnswers({ ...answers, children: { hasChildren: false } })}
            >
              없어요
            </OptionButton>
            <OptionButton
              selected={answers.children.hasChildren}
              onClick={() => setAnswers({ ...answers, children: { hasChildren: true, count: 0, hasChildUnder2: false } })}
            >
              있어요
            </OptionButton>
          </div>

          {answers.children.hasChildren && (
            <div className="space-y-3 border-t border-slate-200 pt-3">
              <label className="block text-sm text-slate-600">
                자녀 수
                <input
                  type="number"
                  min={0}
                  value={answers.children.count ?? 0}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    setAnswers({ ...answers, children: { ...answers.children, count: Math.max(0, Number(e.target.value) || 0) } })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </label>
              <div className="flex gap-2">
                <OptionButton
                  selected={answers.children.hasChildUnder2 === true}
                  onClick={() => setAnswers({ ...answers, children: { ...answers.children, hasChildUnder2: true } })}
                >
                  2세 이하 자녀 있음
                </OptionButton>
                <OptionButton
                  selected={answers.children.hasChildUnder2 === false}
                  onClick={() => setAnswers({ ...answers, children: { ...answers.children, hasChildUnder2: false } })}
                >
                  없음
                </OptionButton>
              </div>
            </div>
          )}
        </StepShell>
      );

    case 8:
      return (
        <StepShell
          key={step}
          step={9}
          title="희망하는 매물이 있나요?"
          onBack={back}
          onNext={next}
          nextLabel="결과 보기"
        >
          <div className="space-y-2">
            <OptionButton
              selected={!answers.targetProperty.hasTarget}
              onClick={() =>
                setAnswers({
                  ...answers,
                  targetProperty: {
                    hasTarget: false,
                    transactionType: "purchase",
                    priceWon: 0,
                    isGapInvestment: false,
                    expectedJeonseDepositWon: 0,
                  },
                })
              }
            >
              아니요, 범위만 궁금해요
            </OptionButton>
            <OptionButton
              selected={answers.targetProperty.hasTarget}
              onClick={() =>
                setAnswers({
                  ...answers,
                  targetProperty: { ...answers.targetProperty, hasTarget: true },
                })
              }
            >
              네, 있어요
            </OptionButton>
          </div>

          {answers.targetProperty.hasTarget && (
            <div className="space-y-3 border-t border-slate-200 pt-3">
              <div>
                <p className="text-sm text-slate-600">거래 유형</p>
                <div className="mt-1 flex gap-2">
                  <OptionButton
                    selected={answers.targetProperty.transactionType === "purchase"}
                    onClick={() =>
                      setAnswers({
                        ...answers,
                        targetProperty: { ...answers.targetProperty, transactionType: "purchase", priceWon: 0 },
                      })
                    }
                  >
                    매매
                  </OptionButton>
                  <OptionButton
                    selected={answers.targetProperty.transactionType === "jeonse"}
                    onClick={() =>
                      setAnswers({
                        ...answers,
                        targetProperty: {
                          ...answers.targetProperty,
                          transactionType: "jeonse",
                          priceWon: 0,
                          isGapInvestment: false,
                        },
                      })
                    }
                  >
                    전세
                  </OptionButton>
                </div>
              </div>

              {answers.targetProperty.transactionType === "purchase" ? (
                <>
                  <label className="block text-sm text-slate-600">
                    희망 매매가 (최근 실거래가 평균 기준)
                    <MoneyInput
                      placeholder="예: 6.5억 또는 650000000"
                      value={answers.targetProperty.priceWon}
                      onChange={(won) =>
                        setAnswers({ ...answers, targetProperty: { ...answers.targetProperty, priceWon: won } })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </label>

                  <div>
                    <p className="text-sm text-slate-600">갭투자(전세를 낀 매수)인가요?</p>
                    <div className="mt-1 flex gap-2">
                      <OptionButton
                        selected={!answers.targetProperty.isGapInvestment}
                        onClick={() =>
                          setAnswers({
                            ...answers,
                            targetProperty: { ...answers.targetProperty, isGapInvestment: false },
                          })
                        }
                      >
                        아니요 (실거주/대출)
                      </OptionButton>
                      <OptionButton
                        selected={answers.targetProperty.isGapInvestment}
                        onClick={() =>
                          setAnswers({
                            ...answers,
                            targetProperty: { ...answers.targetProperty, isGapInvestment: true },
                          })
                        }
                      >
                        네, 갭투자예요
                      </OptionButton>
                    </div>
                  </div>

                  {answers.targetProperty.isGapInvestment && (
                    <label className="block text-sm text-slate-600">
                      예상 전세보증금
                      <MoneyInput
                        placeholder="예: 4억 또는 400000000"
                        value={answers.targetProperty.expectedJeonseDepositWon}
                        onChange={(won) =>
                          setAnswers({
                            ...answers,
                            targetProperty: { ...answers.targetProperty, expectedJeonseDepositWon: won },
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                      />
                    </label>
                  )}

                  <p className="text-xs text-slate-400">
                    입력하시면 이 가격을 기준으로 실제로 매수 가능한지, 부족하다면 자본이 얼마나
                    더 필요한지까지 계산해드려요.
                  </p>
                </>
              ) : (
                <>
                  <label className="block text-sm text-slate-600">
                    희망 전세금
                    <MoneyInput
                      placeholder="예: 4.5억 또는 450000000"
                      value={answers.targetProperty.priceWon}
                      onChange={(won) =>
                        setAnswers({ ...answers, targetProperty: { ...answers.targetProperty, priceWon: won } })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                    />
                  </label>
                  <p className="text-xs text-slate-400">
                    전세자금보증(HF 일반전세자금보증 기준)으로 받을 수 있는 대출 한도와, 그걸로도
                    모자란 자기자본이 얼마인지 계산해드려요. 다주택자는 이 보증 대상이 아니에요.
                  </p>
                </>
              )}
            </div>
          )}
        </StepShell>
      );

    default:
      return null;
  }
}
