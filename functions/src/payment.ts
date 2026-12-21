import { defineSecret } from "firebase-functions/params";
import { Ledger, revenueCatLedger } from "./paymentRules";

/**
 * 이용권(리포트 1건 = 1회) 확인·차감. 이용권 장부는 RevenueCat의 In-App Currency가 맡는다:
 * 구매하면 자동 지급, Google Play 환불이면 자동 회수, 차감은 아래 spend()로 서버만 한다.
 * 문서: https://www.revenuecat.com/docs/offerings/in-app-currency , api-v2/virtual-currency (2026-12-21 확인)
 *
 * 켜는 순서: ① 시크릿 REVENUECAT_SECRET_KEY 등록(사용자, v2 키, customer_information:purchases:read_write)
 *           ② 아래 공개값 2개 입력 ③ PAYMENT_READY = true ④ 함수 배포
 * 시크릿을 등록하기 전에 켜면 모든 함수 배포가 막힌다. 유료 판매는 개업일 2027-01-01부터.
 */
export const PAYMENT_READY: boolean = false;
/** 비밀값 아님 */
const RC_PROJECT_ID = "proj6733cfe7";
/** 앱에 들어가는 공개 SDK 키(goog_...). 비밀값 아님 */
export const RC_ANDROID_PUBLIC_KEY = "goog_JukJXKznqDyIkoakTyWngXjxSLg";
/**
 * 구글 로그인용 "웹" 클라이언트 ID(...apps.googleusercontent.com). 비밀값 아님.
 * 비어 있으면 앱에 5·10회권과 구글 연결이 나오지 않고 1회권만 판다.
 */
export const GOOGLE_WEB_CLIENT_ID: string = "";

const rcSecret = PAYMENT_READY ? defineSecret("REVENUECAT_SECRET_KEY") : null;
export const paymentSecrets = rcSecret ? [rcSecret] : [];

export const currentLedger = (): Ledger => revenueCatLedger(rcSecret!.value(), RC_PROJECT_ID);
