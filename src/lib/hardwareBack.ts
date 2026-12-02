/**
 * 안드로이드 하드웨어 뒤로가기 버튼을 위한 핸들러 레지스트리.
 * 질문 흐름처럼 URL은 안 바뀌고 내부 step state만 바뀌는 화면은, 여기 핸들러를
 * 등록해서 하드웨어 뒤로가기를 "이전 질문으로"에 연결한다. 핸들러가 true를 반환하면
 * 처리된 것으로 보고, 아무도 처리하지 않으면 BackButtonHandler가 기본 동작(history.back
 * 또는 앱 종료)으로 넘어간다.
 */
type BackHandler = () => boolean;

let handlers: BackHandler[] = [];

export function registerBackHandler(handler: BackHandler) {
  handlers.push(handler);
  return () => {
    handlers = handlers.filter((h) => h !== handler);
  };
}

export function runBackHandlers(): boolean {
  for (let i = handlers.length - 1; i >= 0; i--) {
    if (handlers[i]()) return true;
  }
  return false;
}
