/**
 * 저장하지 않은 리포트를 보다가 화면을 나가려 할 때 한 번 묻기 위한 연결 고리.
 * 화면 맨 위 "메인으로" 같은 링크는 리포트 컴포넌트 밖에 있어서, 리포트 쪽이 여기에 함수를 등록해 둔다.
 * true를 돌려주면 이동을 막고 직접 처리한다는 뜻.
 */
type Guard = (href: string) => boolean;
let guard: Guard | null = null;

export function setLeaveGuard(fn: Guard) {
  guard = fn;
  return () => {
    if (guard === fn) guard = null;
  };
}

export const askBeforeLeave = (href: string) => guard?.(href) ?? false;
