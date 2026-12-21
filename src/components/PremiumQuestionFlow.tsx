"use client";

import { useEffect, useState } from "react";
import { registerBackHandler } from "@/lib/hardwareBack";
import { logAnalyticsEvent } from "@/lib/analytics";
import { formatEokwon, formatKoreanWon } from "@/lib/money";
import {
  COMMUTE_LIMIT_CHOICES,
  DEFAULT_PREMIUM_ANSWERS,
  HousingStatus,
  INCOME_TYPE_LABEL,
  IncomeType,
  PRIORITY_TAGS,
  PremiumAnswers,
  PriorityTag,
  AGE_STEP_YEARS,
  AGE_STOPS,
  AREA_PRESETS,
  AREA_STOPS,
  ageRangeLabel,
  areaRangeLabel,
  areaStopIndexes,
  MAX_PREFERRED_AREAS,
} from "@/lib/premium/types";
import MoneyInput from "./MoneyInput";
import StepShell from "./ui/StepShell";
import RangeSlider from "./ui/RangeSlider";
import OptionButton from "./ui/OptionButton";
import StationSearch from "./premium/StationSearch";
import AreaSearch from "./premium/AreaSearch";
import PremiumReportScreen from "./premium/PremiumReportScreen";
import { suggestPriceRange, type SuggestedPriceRange } from "@/lib/premium/funding";
import { annualGrossFromMonthlyNet } from "@/lib/premium/netIncome";
import { requestPremiumReport } from "@/lib/premium/api";
import type { PremiumReport } from "@/lib/premium/reportTypes";

type StepKind = "priority" | "workplace" | "area" | "intent" | "housing" | "cash" | "income" | "price" | "structure" | "age";

type HousingChoice = { label: string; housingStatus: HousingStatus; firstTimeBuyer: boolean };

const HOUSING_CHOICES: HousingChoice[] = [
  { label: "무주택 · 생애최초 (본인·배우자 모두 집을 가져본 적 없음)", housingStatus: "none", firstTimeBuyer: true },
  { label: "무주택 · 예전에 집을 가져본 적 있음", housingStatus: "none", firstTimeBuyer: false },
  { label: "1주택 · 지금 집을 팔고 옮길 예정", housingStatus: "one", firstTimeBuyer: false },
  { label: "2주택 이상, 또는 지금 집을 팔지 않고 추가 매수", housingStatus: "multiple", firstTimeBuyer: false },
];

// 직장 역은 모두에게 받는다(사용자 결정 2026-12-20) — 통근은 가중치가 아니라 필터라서. 재택 등은 "상관없음" 선택.
const STEPS: StepKind[] = ["priority", "workplace", "area", "intent", "housing", "cash", "income", "price", "structure", "age"];

function togglePriorityTag(current: PriorityTag[], tag: PriorityTag): PriorityTag[] {
  if (current.includes(tag)) return current.filter((t) => t !== tag);
  if (current.length >= 2) return current;
  return [...current, tag];
}

export default function PremiumQuestionFlow() {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<PremiumAnswers>(DEFAULT_PREMIUM_ANSWERS);
  const [report, setReport] = useState<PremiumReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  /** 월 실수령액 입력칸(본인, 배우자). 세전으로 바꾼 값만 answers에 들어간다 */
  const [netMonthly, setNetMonthly] = useState<[number, number]>([0, 0]);
  /** 가격 입력칸은 글자를 따로 들고 있어서, 계산해 채울 때 다시 그리게 한다 */
  const [priceFills, setPriceFills] = useState(0);
  const [suggested, setSuggested] = useState<SuggestedPriceRange | null>(null);

  const setIncomeFromNet = (nets: [number, number], incomeType: IncomeType) => {
    setNetMonthly(nets);
    const used = incomeType === "couple" ? nets : [nets[0]];
    // 세금은 사람마다 따로 내므로 각자 환산한 뒤 더한다
    setAnswers({
      ...answers,
      incomeType,
      incomeEstimated: true,
      annualGrossIncomeWon: used.reduce((sum, n) => sum + annualGrossFromMonthlyNet(n), 0),
    });
  };

  const runReport = async () => {
    setReportLoading(true);
    setReportError(null);
    try {
      setReport(await requestPremiumReport(answers));
      logAnalyticsEvent("premium_report_generated", { priority_tags: answers.priorityTags.join(",") });
    } catch (e) {
      setReportError(e instanceof Error ? e.message : "리포트 생성에 실패했어요.");
    } finally {
      setReportLoading(false);
    }
  };

  const steps = STEPS;
  const totalSteps = steps.length;
  const clampedStep = Math.min(step, totalSteps);
  const currentKind = clampedStep < totalSteps ? steps[clampedStep] : null;

  const next = () => setStep((s) => Math.min(s + 1, totalSteps));
  const back = () => setStep((s) => Math.max(s - 1, 0));

  useEffect(() => {
    if (clampedStep === 0) return;
    return registerBackHandler(() => {
      back();
      return true;
    });
  }, [clampedStep]);

  useEffect(() => {
    if (clampedStep === totalSteps) {
      logAnalyticsEvent("premium_input_complete", {
        priority_tags: answers.priorityTags.join(","),
        intent: answers.intent,
      });
    } else {
      logAnalyticsEvent("premium_question_step_view", { step: clampedStep + 1, total_steps: totalSteps });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clampedStep]);

  if (clampedStep === totalSteps && report) {
    return (
      <div className="space-y-4">
        <PremiumReportScreen report={report} />
        <button type="button" onClick={() => setReport(null)} className="text-sm text-slate-500 underline">
          조건 다시 보기
        </button>
      </div>
    );
  }

  if (clampedStep === totalSteps) {
    return (
      <div className="space-y-6">
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="text-sm font-medium text-amber-700">분석 리포트 — 테스트 중</h2>
          <p className="mt-2 text-sm text-amber-900">
            결제 연결 전 테스트 화면이에요. 입력한 조건을 확인하고 리포트를 만들어 보세요.
          </p>
          <button
            type="button"
            onClick={runReport}
            disabled={reportLoading}
            className="mt-3 w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white disabled:bg-slate-300"
          >
            {reportLoading ? "분석 중… (통근시간 조회로 최대 수십 초)" : "리포트 만들기"}
          </button>
          {reportError && <p className="mt-2 text-xs text-rose-600">{reportError}</p>}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-medium text-slate-500">입력 요약</h3>
          <ul className="mt-3 space-y-2 text-sm text-slate-700">
            <li>
              우선순위:{" "}
              {answers.priorityTags.length > 0
                ? answers.priorityTags
                    .map((tag, i) => `${i + 1}순위 ${PRIORITY_TAGS.find((t) => t.id === tag)?.label}`)
                    .join(", ")
                : "선택 안 함"}
            </li>
            <li>
              직장 가까운 역:{" "}
              {answers.commuteNotNeeded
                ? "출퇴근 상관없음"
                : `${answers.workplaceStation?.name ?? "선택 안 함"} (통근 ${answers.commuteLimitMinutes}분 이내)`}
            </li>
            <li>
              희망 동네: {answers.preferredAreas.length > 0 ? answers.preferredAreas.map((a) => a.label).join(", ") : "없음(조건으로 찾기)"}
            </li>
            <li>거래 목적: {answers.intent === "liveIn" ? "실입주" : "갭투자"}</li>
            <li>
              주택 보유:{" "}
              {HOUSING_CHOICES.find(
                (c) => c.housingStatus === answers.housingStatus && c.firstTimeBuyer === answers.firstTimeBuyer
              )?.label ?? "-"}
            </li>
            <li>보유현금: {formatKoreanWon(answers.cashWon)}</li>
            <li>
              소득: {INCOME_TYPE_LABEL[answers.incomeType]} / 세전 연 {answers.incomeEstimated ? "약 " : ""}
              {formatKoreanWon(answers.annualGrossIncomeWon)}
              {answers.incomeEstimated ? " (실수령액으로 추정)" : ""}
            </li>
            <li>
              매수 희망 가격대: {formatEokwon(answers.desiredPriceMinWon, 1)} ~{" "}
              {formatEokwon(answers.desiredPriceMaxWon, 1)}
            </li>
            <li>희망 평형: {areaRangeLabel(answers.areaMinM2, answers.areaMaxM2)}</li>
            <li>준공: {ageRangeLabel(answers.minAgeYears, answers.maxAgeYears) ?? "상관없음"}</li>
          </ul>
        </section>

        {answers.commuteNotNeeded && answers.priorityTags.includes("commute") && (
          <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <p className="text-sm text-slate-600">
              &ldquo;출퇴근 상관없음&rdquo;을 고르셔서 우선순위 중 <strong>직주근접</strong>은 분석에 반영되지 않아요.
            </p>
          </section>
        )}

        <button type="button" onClick={() => back()} className="text-sm text-slate-500 underline">
          이전 단계로 돌아가기
        </button>
      </div>
    );
  }

  switch (currentKind) {
    case "priority":
      return (
        <StepShell
          key={clampedStep}
          step={clampedStep + 1}
          totalSteps={totalSteps}
          title="가장 중요하게 보는 조건은 무엇인가요? (최대 2개, 순서대로)"
          onNext={next}
          nextDisabled={answers.priorityTags.length === 0}
        >
          <div className="space-y-2">
            {PRIORITY_TAGS.map((tag) => {
              const rank = answers.priorityTags.indexOf(tag.id);
              const selected = rank !== -1;
              return (
                <OptionButton
                  key={tag.id}
                  selected={selected}
                  onClick={() =>
                    setAnswers({ ...answers, priorityTags: togglePriorityTag(answers.priorityTags, tag.id) })
                  }
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div>{tag.label}</div>
                      <div className="text-xs font-normal text-slate-400">{tag.description}</div>
                    </div>
                    {selected && (
                      <span className="shrink-0 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white">
                        {rank + 1}순위
                      </span>
                    )}
                  </div>
                </OptionButton>
              );
            })}
          </div>
          <p className="text-xs text-slate-400">
            실거주와 투자 둘 다 원하셔도 우선순위는 있기 마련이라, 최대 2개까지 순서대로
            선택해주세요.
          </p>
        </StepShell>
      );

    case "workplace":
      return (
        <StepShell
          key={clampedStep}
          step={clampedStep + 1}
          totalSteps={totalSteps}
          title="직장에서 가장 가까운 역은 어디인가요?"
          onBack={back}
          onNext={next}
          nextDisabled={!answers.workplaceStation && !answers.commuteNotNeeded}
        >
          <p className="text-sm text-slate-600">
            <strong>직장 건물에서 걸어서 가장 가까운 역</strong>을 골라주세요. 집 근처 역이 아니에요.
          </p>
          <OptionButton
            selected={answers.commuteNotNeeded}
            onClick={() =>
              setAnswers({ ...answers, commuteNotNeeded: !answers.commuteNotNeeded, workplaceStation: null })
            }
          >
            출퇴근 상관없음 (재택 등)
          </OptionButton>
          {!answers.commuteNotNeeded && (
            <>
              <StationSearch
                value={answers.workplaceStation}
                onChange={(station) => setAnswers({ ...answers, workplaceStation: station })}
              />
              <div>
                <p className="mb-1 text-sm text-slate-600">집에서 이 역까지 대중교통으로 몇 분까지 괜찮으세요?</p>
                <p className="mb-2 text-xs text-amber-700">
                  역에서 직장까지 걷는 시간은 빠져 있어요. 예를 들어 집에서 직장까지 60분을 원하고 역에서 10분
                  걷는다면 45분을 고르세요.
                </p>
                <div className="grid grid-cols-5 gap-2">
                  {COMMUTE_LIMIT_CHOICES.map((m) => (
                    <OptionButton
                      key={m}
                      selected={answers.commuteLimitMinutes === m}
                      onClick={() => setAnswers({ ...answers, commuteLimitMinutes: m })}
                    >
                      <span className="-mx-2 whitespace-nowrap">{m}분</span>
                    </OptionButton>
                  ))}
                </div>
              </div>
            </>
          )}
          <p className="text-xs text-slate-400">
            단지에서 정류장·역까지 걷는 시간과 환승을 포함해 조회하고, 고른 시간 안에 닿는 단지만 남겨요.
            출퇴근 혼잡은 반영되지 않아요.
          </p>
        </StepShell>
      );

    case "area":
      return (
        <StepShell
          key={clampedStep}
          step={clampedStep + 1}
          totalSteps={totalSteps}
          title="매수를 희망하는 동네가 있나요?"
          onBack={back}
          onNext={next}
        >
          <OptionButton
            selected={answers.preferredAreas.length === 0}
            onClick={() => setAnswers({ ...answers, preferredAreas: [] })}
          >
            없어요 / 잘 모르겠어요 (조건에 맞는 동네를 찾아주세요)
          </OptionButton>
          <p className="text-sm text-slate-600">있다면 시·구·동 이름으로 찾아 고르세요. (최대 {MAX_PREFERRED_AREAS}곳)</p>
          <AreaSearch
            value={answers.preferredAreas}
            onChange={(preferredAreas) => setAnswers({ ...answers, preferredAreas })}
          />
          <p className="text-xs text-slate-400">
            여러 곳을 골라도 동네끼리 순서는 없어요. 고른 동네의 단지를 먼저 보여드리고, 자리가 남으면 조건이 맞는 다른 동네도 함께 보여드려요.
          </p>
        </StepShell>
      );

    case "intent":
      return (
        <StepShell
          key={clampedStep}
          step={clampedStep + 1}
          totalSteps={totalSteps}
          title="실입주 목적인가요, 갭투자 목적인가요?"
          onBack={back}
          onNext={next}
        >
          <div className="space-y-2">
            <OptionButton
              selected={answers.intent === "liveIn"}
              onClick={() => setAnswers({ ...answers, intent: "liveIn" })}
            >
              실입주
            </OptionButton>
            <OptionButton
              selected={answers.intent === "gapInvestment"}
              onClick={() => setAnswers({ ...answers, intent: "gapInvestment" })}
            >
              갭투자 (전세를 낀 매수)
            </OptionButton>
          </div>
          <p className="text-xs text-slate-400">
            규제지역에서는 전입의무 등으로 갭투자가 제한될 수 있어요. 지금은 갭투자를 골라도 리포트의 자금
            계산은 실입주(주담대) 기준으로 나와요.
          </p>
        </StepShell>
      );

    case "housing":
      return (
        <StepShell
          key={clampedStep}
          step={clampedStep + 1}
          totalSteps={totalSteps}
          title="지금 집을 가지고 계신가요?"
          onBack={back}
          onNext={next}
        >
          <div className="space-y-2">
            {HOUSING_CHOICES.map((c) => (
              <OptionButton
                key={c.label}
                selected={answers.housingStatus === c.housingStatus && answers.firstTimeBuyer === c.firstTimeBuyer}
                onClick={() =>
                  setAnswers({ ...answers, housingStatus: c.housingStatus, firstTimeBuyer: c.firstTimeBuyer })
                }
              >
                {c.label}
              </OptionButton>
            ))}
          </div>
          <p className="text-xs text-slate-400">
            1주택은 새 집 대출을 받고 6개월 안에 지금 집을 파는 조건으로 계산해요(무주택과 같은 대출 비율).
            생애최초면 규제지역 대출 비율(LTV)이 40%에서 70%로 올라가요. 2주택 이상이면 서울·경기·인천에서는
            집을 살 때 주담대를 받을 수 없어요.
          </p>
        </StepShell>
      );

    case "cash":
      return (
        <StepShell
          key={clampedStep}
          step={clampedStep + 1}
          totalSteps={totalSteps}
          title="매수에 사용 가능한 현금 자산은 얼마인가요? (주담대, 신용대출 제외)"
          onBack={back}
          onNext={next}
          nextDisabled={answers.cashWon <= 0}
        >
          <MoneyInput
            placeholder="예: 3억 또는 300000000"
            value={answers.cashWon}
            onChange={(won) => setAnswers({ ...answers, cashWon: won })}
          />
          {answers.housingStatus === "one" && (
            <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">
              지금 집을 팔고 남는 돈(판 가격 − 남은 대출 − 세금·수수료)도 더해서 적어주세요.
            </p>
          )}
          <p className="text-xs text-slate-400">
            예금·주식 등 매수에 바로 넣을 수 있는 돈이에요. 신용대출·퇴직금처럼 추가로 끌어올 돈은
            빼고 적어주세요 — 리포트에서 부족분으로 따로 계산해 드려요.
          </p>
        </StepShell>
      );

    case "income":
      return (
        <StepShell
          key={clampedStep}
          step={clampedStep + 1}
          totalSteps={totalSteps}
          title="소득은 얼마인가요?"
          onBack={back}
          onNext={next}
          nextDisabled={answers.annualGrossIncomeWon <= 0}
        >
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(INCOME_TYPE_LABEL) as IncomeType[]).map((type) => (
              <OptionButton
                key={type}
                selected={answers.incomeType === type}
                onClick={() =>
                  answers.incomeEstimated ? setIncomeFromNet(netMonthly, type) : setAnswers({ ...answers, incomeType: type })
                }
              >
                {INCOME_TYPE_LABEL[type]}
              </OptionButton>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <OptionButton
              selected={!answers.incomeEstimated}
              onClick={() => setAnswers({ ...answers, incomeEstimated: false })}
            >
              세전 연봉으로 입력
            </OptionButton>
            <OptionButton
              selected={answers.incomeEstimated}
              onClick={() => !answers.incomeEstimated && setIncomeFromNet(netMonthly, answers.incomeType)}
            >
              월 실수령액으로 입력
            </OptionButton>
          </div>
          {answers.incomeEstimated ? (
            <>
              <label className="block text-sm text-slate-600">
                {answers.incomeType === "couple" ? "본인 월 실수령액" : "월 실수령액"}
                <div className="mt-1">
                  <MoneyInput
                    placeholder="예: 350만"
                    value={netMonthly[0]}
                    onChange={(won) => setIncomeFromNet([won, netMonthly[1]], answers.incomeType)}
                  />
                </div>
              </label>
              {answers.incomeType === "couple" && (
                <label className="block text-sm text-slate-600">
                  배우자 월 실수령액
                  <div className="mt-1">
                    <MoneyInput
                      placeholder="예: 300만"
                      value={netMonthly[1]}
                      onChange={(won) => setIncomeFromNet([netMonthly[0], won], answers.incomeType)}
                    />
                  </div>
                </label>
              )}
              {answers.annualGrossIncomeWon > 0 && (
                <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
                  세전 연소득 약 <strong>{formatKoreanWon(answers.annualGrossIncomeWon)}</strong>으로 계산할게요.
                </p>
              )}
            </>
          ) : (
            <label className="block text-sm text-slate-600">
              세전 연소득 ({answers.incomeType === "couple" ? "부부 합산" : "본인"})
              <div className="mt-1">
                <MoneyInput
                  placeholder="예: 7000만 또는 70000000"
                  value={answers.annualGrossIncomeWon}
                  onChange={(won) => setAnswers({ ...answers, annualGrossIncomeWon: won })}
                />
              </div>
            </label>
          )}
          <p className="text-xs text-slate-400">
            은행 대출 한도(DSR)는 세전 소득으로 정해져요.
            {answers.incomeEstimated &&
              " 실수령액은 부양가족·비과세 식대·상여에 따라 달라서 추정값이에요. 원천징수영수증의 총급여를 알면 세전으로 넣는 편이 정확해요."}
          </p>
        </StepShell>
      );

    case "price": {
      // 앞 단계에서 현금·소득을 바꾸면 계산해 둔 안내는 더 이상 맞지 않으므로 숨긴다
      const now = suggested && suggestPriceRange(answers);
      const filled = now && now.minWon === suggested.minWon && now.maxWon === suggested.maxWon ? suggested : null;
      return (
        <StepShell
          key={clampedStep}
          step={clampedStep + 1}
          totalSteps={totalSteps}
          title="매수 희망 가격대는 어떻게 되나요?"
          onBack={back}
          onNext={next}
          nextDisabled={
            answers.desiredPriceMinWon <= 0 ||
            answers.desiredPriceMaxWon <= 0 ||
            answers.desiredPriceMinWon > answers.desiredPriceMaxWon
          }
        >
          <OptionButton
            selected={filled !== null}
            onClick={() => {
              const range = suggestPriceRange(answers);
              if (!range) return;
              setSuggested(range);
              setPriceFills((n) => n + 1);
              setAnswers({ ...answers, desiredPriceMinWon: range.minWon, desiredPriceMaxWon: range.maxWon });
            }}
          >
            잘 모르겠어요 (현금과 소득으로 계산해 채우기)
          </OptionButton>
          {filled && (
            <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-900">
              현금과 주담대로 살 수 있는 집값은 서울 등 규제지역 약{" "}
              <strong>{formatEokwon(filled.regulatedMaxWon, 1)}</strong>, 그 밖의 경기·인천 약{" "}
              <strong>{formatEokwon(filled.otherMaxWon, 1)}</strong>까지예요(신용대출 제외). 앞뒤로 15% 여유를 둔
              범위를 채웠고, 아래에서 바꿀 수 있어요.
            </p>
          )}
          <label className="block text-sm text-slate-600">
            최소
            <div className="mt-1">
              <MoneyInput
                placeholder="예: 6억 또는 600000000"
                key={`min-${priceFills}`}
                value={answers.desiredPriceMinWon}
                onChange={(won) => setAnswers({ ...answers, desiredPriceMinWon: won })}
              />
            </div>
          </label>
          <label className="block text-sm text-slate-600">
            최대
            <div className="mt-1">
              <MoneyInput
                placeholder="예: 8억 또는 800000000"
                key={`max-${priceFills}`}
                value={answers.desiredPriceMaxWon}
                onChange={(won) => setAnswers({ ...answers, desiredPriceMaxWon: won })}
              />
            </div>
          </label>
          {answers.desiredPriceMinWon > 0 &&
            answers.desiredPriceMaxWon > 0 &&
            answers.desiredPriceMinWon > answers.desiredPriceMaxWon && (
              <p className="text-xs text-rose-600">최소 가격이 최대 가격보다 커요.</p>
            )}
          <p className="text-xs text-slate-400">
            정해둔 가격이 있으면 신용대출·퇴직금 등까지 끌어서 생각하는 가격대를 적어주세요. 리포트에서 이 가격대 단지마다
            주담대가 얼마 나오고 얼마가 부족한지 계산표로 보여드려요.
          </p>
        </StepShell>
      );
    }

    case "structure": {
      const [lo, hi] = areaStopIndexes(answers.areaMinM2, answers.areaMaxM2);
      const setStops = (a: number, b: number) =>
        setAnswers({ ...answers, areaMinM2: AREA_STOPS[a].minM2, areaMaxM2: AREA_STOPS[b].maxM2 });
      return (
        <StepShell
          key={clampedStep}
          step={clampedStep + 1}
          totalSteps={totalSteps}
          title="원하는 평형은 어디부터 어디까지인가요?"
          onBack={back}
          onNext={next}
        >
          <p className="text-center text-base font-semibold text-blue-700">
            {areaRangeLabel(answers.areaMinM2, answers.areaMaxM2)}
          </p>
          <RangeSlider
            label="평형"
            max={AREA_STOPS.length - 1}
            low={lo}
            high={hi}
            onChange={setStops}
            valueText={(i) => `전용 ${AREA_STOPS[i].label}`}
            endLabels={["전용 39㎡ 이하", "135㎡ 이상"]}
          />
          <div className="grid grid-cols-2 gap-2">
            {AREA_PRESETS.map(([name, a, b]) => (
              <OptionButton key={name} selected={lo === a && hi === b} onClick={() => setStops(a, b)}>
                {name}
              </OptionButton>
            ))}
          </div>
          <p className="text-xs text-slate-400">
            실거래 자료엔 방·화장실 개수가 없어서 평형(전용면적)으로만 골라드려요. 같은 평형이라도 신축
            59㎡는 방3·화장실2, 구축은 방2~3·화장실1처럼 단지마다 다르니, 리포트에 나온 단지의 평면도를
            직접 확인해 주세요.
          </p>
        </StepShell>
      );
    }

    case "age": {
      const label = ageRangeLabel(answers.minAgeYears, answers.maxAgeYears);
      const name = (i: number) => (i === 0 ? "신축" : i === AGE_STOPS ? `${i * AGE_STEP_YEARS}년 이상` : `${i * AGE_STEP_YEARS}년`);
      return (
        <StepShell
          key={clampedStep}
          step={clampedStep + 1}
          totalSteps={totalSteps}
          title="준공된 지 몇 년 된 집을 원하세요?"
          onBack={back}
          onNext={next}
          nextLabel="입력 완료"
        >
          <p className="text-center text-base font-semibold text-blue-700">{label ? `준공 ${label}` : "상관없음"}</p>
          <RangeSlider
            label="준공 연한"
            max={AGE_STOPS}
            low={answers.minAgeYears / AGE_STEP_YEARS}
            high={answers.maxAgeYears === null ? AGE_STOPS : answers.maxAgeYears / AGE_STEP_YEARS}
            minGap={1}
            onChange={(a, b) =>
              setAnswers({
                ...answers,
                minAgeYears: a * AGE_STEP_YEARS,
                maxAgeYears: b === AGE_STOPS ? null : b * AGE_STEP_YEARS,
              })
            }
            valueText={name}
            endLabels={[name(0), name(AGE_STOPS)]}
          />
          <OptionButton
            selected={label === null}
            onClick={() => setAnswers({ ...answers, minAgeYears: 0, maxAgeYears: null })}
          >
            상관없음
          </OptionButton>
          <p className="text-xs text-slate-400">
            범위를 좁힐수록 후보가 크게 줄어요. 결과가 적으면 조건을 넓혔을 때 몇 곳이 더 있는지 알려드려요.
          </p>
        </StepShell>
      );
    }

    default:
      return null;
  }
}
