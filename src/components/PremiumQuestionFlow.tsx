"use client";

import { useEffect, useState } from "react";
import { registerBackHandler } from "@/lib/hardwareBack";
import { logAnalyticsEvent } from "@/lib/analytics";
import { REGIONS } from "@/lib/regulations";
import { formatEokwon, formatKoreanWon } from "@/lib/money";
import {
  DEFAULT_PREMIUM_ANSWERS,
  HousingStatus,
  INCOME_TYPE_LABEL,
  IncomeType,
  PRIORITY_TAGS,
  PremiumAnswers,
  PriorityTag,
  ROOM_STRUCTURE_LABEL,
  RoomStructure,
} from "@/lib/premium/types";
import { splitScorableTags } from "@/lib/premium/score";
import MoneyInput from "./MoneyInput";
import StepShell from "./ui/StepShell";
import OptionButton from "./ui/OptionButton";
import RegionPicker from "./ui/RegionPicker";

type StepKind = "priority" | "workplace" | "intent" | "housing" | "cash" | "income" | "price" | "structure";

type HousingChoice = { label: string; housingStatus: HousingStatus; firstTimeBuyer: boolean };

const HOUSING_CHOICES: HousingChoice[] = [
  { label: "무주택 · 생애최초 (본인·배우자 모두 집을 가져본 적 없음)", housingStatus: "none", firstTimeBuyer: true },
  { label: "무주택 · 예전에 집을 가져본 적 있음", housingStatus: "none", firstTimeBuyer: false },
  { label: "1주택", housingStatus: "one", firstTimeBuyer: false },
  { label: "2주택 이상", housingStatus: "multiple", firstTimeBuyer: false },
];

function buildSteps(answers: PremiumAnswers): StepKind[] {
  const steps: StepKind[] = ["priority"];
  if (answers.priorityTags.includes("commute")) steps.push("workplace");
  steps.push("intent", "housing", "cash", "income", "price", "structure");
  return steps;
}

function togglePriorityTag(current: PriorityTag[], tag: PriorityTag): PriorityTag[] {
  if (current.includes(tag)) return current.filter((t) => t !== tag);
  if (current.length >= 2) return current;
  return [...current, tag];
}

export default function PremiumQuestionFlow() {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<PremiumAnswers>(DEFAULT_PREMIUM_ANSWERS);

  const steps = buildSteps(answers);
  const totalSteps = steps.length;
  // priorityTags가 바뀌어 workplace 단계가 사라지는 경우를 대비해 범위를 다시 맞춘다.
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

  if (clampedStep === totalSteps) {
    return (
      <div className="space-y-6">
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="text-sm font-medium text-amber-700">분석 리포트 — 준비 중</h2>
          <p className="mt-2 text-sm text-amber-900">
            입력하신 조건은 정상적으로 수집됐어요. 실제 동네 비교·거래량 TOP5·PDF 가이드
            생성 기능은 아직 개발 중이라 이 화면에서는 입력값만 확인할 수 있어요.
          </p>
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
            {answers.priorityTags.includes("commute") && (
              <li>직장위치: {answers.workplaceRegionCode ?? "선택 안 함"}</li>
            )}
            <li>거래 목적: {answers.intent === "liveIn" ? "실입주" : "갭투자"}</li>
            <li>
              주택 보유:{" "}
              {HOUSING_CHOICES.find(
                (c) => c.housingStatus === answers.housingStatus && c.firstTimeBuyer === answers.firstTimeBuyer
              )?.label ?? "-"}
            </li>
            <li>보유현금: {formatKoreanWon(answers.cashWon)}</li>
            <li>
              소득: {INCOME_TYPE_LABEL[answers.incomeType]} / 세전 연{" "}
              {formatKoreanWon(answers.annualGrossIncomeWon)}
            </li>
            <li>
              매수 희망 가격대: {formatEokwon(answers.desiredPriceMinWon, 1)} ~{" "}
              {formatEokwon(answers.desiredPriceMaxWon, 1)}
            </li>
            <li>아파트 구조 희망: {ROOM_STRUCTURE_LABEL[answers.roomStructure]}</li>
          </ul>
        </section>

        {splitScorableTags(answers.priorityTags).excluded.length > 0 && (
          <section className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <p className="text-sm text-slate-600">
              선택하신 우선순위 중{" "}
              <strong>
                {splitScorableTags(answers.priorityTags)
                  .excluded.map((tag) => PRIORITY_TAGS.find((t) => t.id === tag)?.label)
                  .join(", ")}
              </strong>
              은(는) 아직 반영할 데이터 소스를 준비 중이라, 실제 분석에는 반영되지 않아요. 준비되는
              대로 반영할 예정이에요.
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
          title="직장 위치는 어디인가요?"
          onBack={back}
          onNext={next}
        >
          <RegionPicker
            regionCode={answers.workplaceRegionCode ?? REGIONS[0].code}
            onChange={(code) => setAnswers({ ...answers, workplaceRegionCode: code })}
          />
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
            규제지역에서는 전입의무 등으로 갭투자가 제한될 수 있어요. 어느 쪽이든 투자가치를
            우선순위로 선택하실 수 있어요 — 이 질문은 대출 유형 분기를 위한 사실관계 확인이에요.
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
            생애최초면 규제지역 대출 비율(LTV)이 40%에서 70%로 올라가서 자금 계산이 크게 달라져요.
          </p>
        </StepShell>
      );

    case "cash":
      return (
        <StepShell
          key={clampedStep}
          step={clampedStep + 1}
          totalSteps={totalSteps}
          title="지금 바로 쓸 수 있는 보유현금은 얼마인가요?"
          onBack={back}
          onNext={next}
          nextDisabled={answers.cashWon <= 0}
        >
          <MoneyInput
            placeholder="예: 3억 또는 300000000"
            value={answers.cashWon}
            onChange={(won) => setAnswers({ ...answers, cashWon: won })}
          />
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
          title="세전 연소득은 얼마인가요?"
          onBack={back}
          onNext={next}
          nextDisabled={answers.annualGrossIncomeWon <= 0}
        >
          <div className="flex gap-2">
            {(Object.keys(INCOME_TYPE_LABEL) as IncomeType[]).map((type) => (
              <OptionButton
                key={type}
                selected={answers.incomeType === type}
                onClick={() => setAnswers({ ...answers, incomeType: type })}
              >
                {INCOME_TYPE_LABEL[type]}
              </OptionButton>
            ))}
          </div>
          <label className="block text-sm text-slate-600">
            세전 연소득 ({answers.incomeType === "couple" ? "부부합산" : "본인 기준"})
            <div className="mt-1">
              <MoneyInput
                placeholder="예: 7000만 또는 70000000"
                value={answers.annualGrossIncomeWon}
                onChange={(won) => setAnswers({ ...answers, annualGrossIncomeWon: won })}
              />
            </div>
          </label>
          <p className="text-xs text-slate-400">
            은행 대출 한도(DSR)는 세전 소득으로 계산해서 실수령액이 아니라 세전 금액이 필요해요.
          </p>
        </StepShell>
      );

    case "price":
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
          <label className="block text-sm text-slate-600">
            최소
            <div className="mt-1">
              <MoneyInput
                placeholder="예: 6억 또는 600000000"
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
            신용대출·퇴직금 등까지 끌어서 생각하는 가격대를 적어주세요. 리포트에서 이 가격대 단지마다
            주담대가 얼마 나오고 얼마가 부족한지 계산표로 보여드려요.
          </p>
        </StepShell>
      );

    case "structure":
      return (
        <StepShell
          key={clampedStep}
          step={clampedStep + 1}
          totalSteps={totalSteps}
          title="아파트 구조 희망사항이 있나요?"
          onBack={back}
          onNext={next}
          nextLabel="입력 완료"
        >
          <div className="space-y-2">
            {(Object.keys(ROOM_STRUCTURE_LABEL) as RoomStructure[]).map((structure) => (
              <OptionButton
                key={structure}
                selected={answers.roomStructure === structure}
                onClick={() => setAnswers({ ...answers, roomStructure: structure })}
              >
                {ROOM_STRUCTURE_LABEL[structure]}
              </OptionButton>
            ))}
          </div>
        </StepShell>
      );

    default:
      return null;
  }
}
