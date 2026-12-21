import { RankedComplex } from "./score";
import { INCOME_TYPE_LABEL, PRIORITY_TAGS, PremiumAnswers, PriorityTag, ageRangeLabel, areaRangeLabel } from "./types";
import { formatEokwon, formatKoreanWon } from "../money";

function priorityLabel(tag: PriorityTag): string {
  return PRIORITY_TAGS.find((t) => t.id === tag)?.label ?? tag;
}

function describeComplex(ranked: RankedComplex, index: number): string {
  const { summary, distanceMeters } = ranked;
  const distancePart =
    distanceMeters !== null ? `직장까지 약 ${(distanceMeters / 1000).toFixed(1)}km, ` : "";
  return (
    `${index + 1}. ${summary.aptNm} (${summary.umdNm}) — ${distancePart}` +
    `최근 거래일 ${summary.latestDealDate}, 최근 거래가 ${formatEokwon(summary.latestDealAmountWon)}, ` +
    `평당 평균가 ${formatKoreanWon(summary.avgPricePerPyeongWon)}, ` +
    `거래량 ${summary.dealCount}건, 건축연도 ${summary.buildYear ?? "확인 안 됨"}`
  );
}

/**
 * 스코어링까지 끝난 단지 목록 + 사용자 입력을 LLM에 넘길 프롬프트로 조립합니다.
 * 법률 검증 결과(plan 파일 "법률 검증 결과" 참고)에 따라 "매물 추천"이 아니라
 * "과거 완료된 거래 통계 요약"이라는 점, 출처 표시 의무, 단정적 투자조언 금지를
 * 프롬프트 레벨에서부터 명시적으로 강제합니다 — LLM이 알아서 조심하길 기대하지 않음.
 */
export function buildReportPrompt(input: {
  answers: PremiumAnswers;
  ranked: RankedComplex[];
  excludedTags: PriorityTag[];
  dataAsOfLabel: string;
}): string {
  const { answers, ranked, excludedTags, dataAsOfLabel } = input;

  const guardrails = [
    "너는 공인중개사도 투자자문가도 아니다. 특정 매물(동/호수)이나 특정 거래 상대방을 연결·알선하는 표현은 절대 쓰지 마라.",
    "아래 '단지 목록'은 전부 과거에 완료된 실거래 통계이지, 현재 매물로 나와있는 추천이 아니다. 이걸 분명히 하라.",
    "'지금 사세요', '오를 겁니다' 같은 단정적 투자 조언이나 가격 전망은 쓰지 말고, 제공된 수치를 객관적으로 설명하는 데 집중하라.",
    "리포트 마지막에 반드시 다음 출처 문구를 그대로 포함하라: \"국토교통부 실거래가 공개시스템 자료 활용\"",
    "한국어로, 한 페이지 분량으로 작성하라.",
  ];

  if (excludedTags.length > 0) {
    guardrails.push(
      `사용자가 우선순위로 선택한 "${excludedTags.map(priorityLabel).join(", ")}"은(는) 아직 분석에 반영할 데이터가 없다. ` +
        "이 항목은 이번 리포트에 반영되지 않았다는 점을 사용자에게 분명히 밝혀라(마치 반영된 것처럼 쓰지 마라)."
    );
  }

  const priorityLine =
    answers.priorityTags.length > 0
      ? answers.priorityTags.map((t, i) => `${i + 1}순위 ${priorityLabel(t)}`).join(", ")
      : "선택 안 함";

  const userConditionLines = [
    `우선순위: ${priorityLine}`,
    `거래 목적: ${answers.intent === "liveIn" ? "실입주" : "갭투자"}`,
    `소득 구성: ${INCOME_TYPE_LABEL[answers.incomeType]}, 세전 연소득 ${formatKoreanWon(answers.annualGrossIncomeWon)}`,
    `보유현금: ${formatEokwon(answers.cashWon)}`,
    `매수 희망 가격대: ${formatEokwon(answers.desiredPriceMinWon)} ~ ${formatEokwon(answers.desiredPriceMaxWon)}`,
    `희망 평형: ${areaRangeLabel(answers.areaMinM2, answers.areaMaxM2)}`,
    `준공 연한: ${ageRangeLabel(answers.minAgeYears, answers.maxAgeYears) ?? "상관없음"}`,
  ];

  const complexLines = ranked.map(describeComplex);

  return [
    "## 지침",
    ...guardrails.map((g) => `- ${g}`),
    "",
    "## 사용자 입력 조건",
    ...userConditionLines.map((l) => `- ${l}`),
    "",
    `## 단지 목록 (${dataAsOfLabel})`,
    ...complexLines,
  ].join("\n");
}
