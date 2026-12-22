/**
 * 인스턴스 자가 교체. 2026-12-22 역 검색 인스턴스 하나가 카카오에 계속 연결하지 못했고(새 인스턴스는 정상),
 * 같은 코드를 다시 배포하자 바로 나았다. 그래서 한 인스턴스에서 바깥 연결 실패가 연달아 나면
 * 응답을 보낸 뒤 프로세스를 끝내 Cloud Run이 새 인스턴스를 띄우게 한다.
 */
const LIMIT = 3;
let streak = 0;
let exiting = false;

export function noteNetworkOk(): void {
  streak = 0;
}

/** 카카오가 답하지 않은 연결 실패(시간 초과 등)일 때만 부른다. 카카오가 오류로 답한 경우(한도 등)는 해당 없음. */
export function noteNetworkFailure(where: string): void {
  streak++;
  if (streak < LIMIT || exiting) return;
  exiting = true;
  console.error(`[selfHeal] ${where}: 연결 실패 ${streak}회 연속 → 이 인스턴스를 내립니다`);
  // 지금 요청의 응답이 나간 뒤에 끝낸다
  setTimeout(() => process.exit(1), 2000).unref();
}
