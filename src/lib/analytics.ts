import { Capacitor } from "@capacitor/core";
import { FirebaseAnalytics } from "@capacitor-firebase/analytics";

/**
 * Firebase Analytics는 네이티브(안드로이드) 브릿지에서만 동작하도록 설계된 플러그인이라,
 * 웹(next dev 미리보기, SSR/정적 생성 시점)에서 호출하면 "Firebase App이 없다" 류 에러가 남.
 * isNativePlatform() 체크로 실제 안드로이드 앱에서만 전송하고, 나머지는 조용히 무시한다.
 */
export function logAnalyticsEvent(name: string, params?: Record<string, string | number>) {
  if (!Capacitor.isNativePlatform()) return;
  FirebaseAnalytics.logEvent({ name, params }).catch(() => {
    // 네트워크 없거나 플러그인 초기화 실패해도 앱 동작엔 영향 없어야 하므로 무시
  });
}
