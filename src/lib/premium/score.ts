import { ComplexSummary } from "../rtms/aggregate";
import { LatLng, haversineDistanceMeters } from "../geo/haversine";
import { PriorityTag } from "./types";

export type ScorableComplex = {
  summary: ComplexSummary;
  // 위치정보요약DB 매칭이 안 됐으면 null(직주근접 점수 계산 불가 — 거짓으로 점수 매기지 않음).
  location: LatLng | null;
};

export type RankedComplex = {
  summary: ComplexSummary;
  distanceMeters: number | null;
  // null이면 선택된 우선순위 태그로 이 단지를 점수화할 데이터가 전혀 없었다는 뜻
  // (예: 직주근접만 골랐는데 이 단지는 좌표 매칭에 실패함) — 0점과는 다른 의미라 구분함.
  score: number | null;
};

// 학군/투자가치는 아직 데이터 소스가 없어서(plan 파일 "확인이 필요한 외부 변수" 참고)
// 점수화할 수 없음 — 선택되더라도 조용히 무시하지 않고 excluded로 분리해 호출 쪽에서 안내해야 함.
const SUPPORTED_SCORING_TAGS: PriorityTag[] = ["commute", "liquidity"];

// 1순위가 2순위보다 2배 중요하다고 가정 — 공식 수치가 아니라 출시 전 테스트로 조정 가능한 값.
const RANK_WEIGHTS = [2, 1];

export function splitScorableTags(priorityTags: PriorityTag[]): {
  included: PriorityTag[];
  excluded: PriorityTag[];
} {
  return {
    included: priorityTags.filter((t) => SUPPORTED_SCORING_TAGS.includes(t)),
    excluded: priorityTags.filter((t) => !SUPPORTED_SCORING_TAGS.includes(t)),
  };
}

function commuteSubScore(distanceMeters: number | null, maxDistanceMeters: number): number | null {
  if (distanceMeters === null) return null;
  return Math.max(0, 1 - distanceMeters / maxDistanceMeters);
}

function liquiditySubScore(dealCount: number, maxDealCount: number): number | null {
  if (maxDealCount <= 0) return null;
  return dealCount / maxDealCount;
}

/**
 * 선택된 우선순위 태그(1~2개, 순위 순서)를 기준으로 후보 단지들의 점수를 매기고 내림차순 정렬합니다.
 * 학군/투자가치처럼 아직 데이터가 없는 태그가 섞여 있어도 에러 내지 않고, 점수화 가능한 태그만
 * 반영합니다 — 어떤 태그가 실제로 반영됐는지는 splitScorableTags로 별도 확인해서 사용자에게
 * 안내해야 합니다(조용히 무시하면 안 됨).
 */
export function rankComplexes(
  candidates: ScorableComplex[],
  priorityTags: PriorityTag[],
  options: { workplace: LatLng | null; maxCommuteDistanceMeters?: number }
): RankedComplex[] {
  const { included } = splitScorableTags(priorityTags);
  const maxCommuteDistanceMeters = options.maxCommuteDistanceMeters ?? 20_000;
  const maxDealCount = Math.max(0, ...candidates.map((c) => c.summary.dealCount));

  const ranked = candidates.map((c): RankedComplex => {
    const distanceMeters =
      options.workplace && c.location ? haversineDistanceMeters(options.workplace, c.location) : null;

    let weightedSum = 0;
    let weightTotal = 0;
    included.forEach((tag, i) => {
      const weight = RANK_WEIGHTS[i] ?? 1;
      const subScore =
        tag === "commute"
          ? commuteSubScore(distanceMeters, maxCommuteDistanceMeters)
          : tag === "liquidity"
            ? liquiditySubScore(c.summary.dealCount, maxDealCount)
            : null;
      if (subScore !== null) {
        weightedSum += subScore * weight;
        weightTotal += weight;
      }
    });

    return {
      summary: c.summary,
      distanceMeters,
      score: weightTotal > 0 ? weightedSum / weightTotal : null,
    };
  });

  // score가 null인 건(점수화 불가) 맨 뒤로, 나머지는 점수 내림차순.
  return ranked.sort((a, b) => {
    if (a.score === null && b.score === null) return 0;
    if (a.score === null) return 1;
    if (b.score === null) return -1;
    return b.score - a.score;
  });
}
