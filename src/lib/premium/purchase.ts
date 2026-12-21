import { Capacitor, registerPlugin } from "@capacitor/core";
import type { PurchasesStoreProduct } from "@revenuecat/purchases-capacitor";
import { linkGoogle, unlinkGoogle } from "./api";
import { linkedAccount, rememberAccount } from "./lastRequest";

/**
 * 이용권 구매(안드로이드 앱 전용, RevenueCat). 여기서는 구매와 잔액 표시만 하고 차감은 서버(functions/src/payment.ts)가 한다.
 * 상품은 Play Console에 등록·활성화된 것만 화면에 나온다 → 등록하는 순간 앱 수정 없이 추가된다.
 * 5·10회권은 몇 달에 걸쳐 쓰므로 앱을 지워도 남게 구글 계정에 연결한 뒤에만 판다(사용자 결정 2026-12-21).
 */
const PRODUCT_IDS = ["report_1", "report_5", "report_10"];
export const PRODUCT_CREDITS: Record<string, number> = { report_1: 1, report_5: 5, report_10: 10 };
export const isPack = (p: { identifier: string }) => PRODUCT_CREDITS[p.identifier] > 1;

/** 묶음의 1회당 가격과 1회권 대비 할인율. 실제 스토어 가격으로 계산한다 */
export function packDeal(p: PurchasesStoreProduct, all: PurchasesStoreProduct[]): { each: number; off: number } | null {
  const one = all.find((x) => x.identifier === "report_1");
  if (!isPack(p) || !one || !(one.price > 0) || one.currencyCode !== "KRW" || p.currencyCode !== "KRW") return null;
  const each = p.price / PRODUCT_CREDITS[p.identifier];
  return { each: Math.round(each), off: Math.floor((1 - each / one.price) * 100) };
}
const CURRENCY = "REPORT";

export const canPurchaseHere = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

const sdk = () => import("@revenuecat/purchases-capacitor");

let ready: Promise<void> | null = null;
export function initPurchases(androidKey: string): Promise<void> {
  ready ??= (async () => {
    if (!androidKey) throw new Error("결제 준비가 아직 끝나지 않았어요.");
    const { Purchases } = await sdk();
    if (!(await Purchases.isConfigured()).isConfigured) await Purchases.configure({ apiKey: androidKey });
  })().catch((e) => {
    ready = null; // 다음에 다시 시도할 수 있게
    throw e;
  });
  return ready;
}

export async function customerId(): Promise<string> {
  const { Purchases } = await sdk();
  return (await Purchases.getAppUserID()).appUserID;
}

/** android/.../GoogleSignInPlugin.java */
const GoogleSignIn = registerPlugin<{ signIn(o: { clientId: string }): Promise<{ idToken: string }> }>("GoogleSignIn");

/** 취소하면 null */
async function googleIdToken(clientId: string): Promise<string | null> {
  try {
    return (await GoogleSignIn.signIn({ clientId })).idToken;
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "CANCELLED") return null;
    throw new Error(code === "NO_ACCOUNT" ? "휴대폰에 구글 계정을 먼저 추가해 주세요." : "구글 로그인을 하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
}

/** 구글 계정에 묶인 이용권으로 바꾼다. 이 기기에 남은 이용권이 0일 때만 부를 것(다른 고객 번호로 바뀌면 옛 잔액은 따라오지 않는다). 취소하면 false */
export async function linkWithGoogle(googleClientId: string): Promise<boolean> {
  const idToken = await googleIdToken(googleClientId);
  if (idToken === null) return false;
  const { customerId: linkedId } = await linkGoogle(idToken);
  const { Purchases } = await sdk();
  await Purchases.logIn({ appUserID: linkedId });
  rememberAccount({ customerId: linkedId, googleClientId });
  return true;
}

/** 서버의 연결 기록을 지운다. 남은 이용권은 이 기기에 그대로 있다. 취소하면 false */
export async function unlinkFromGoogle(): Promise<boolean> {
  const a = linkedAccount();
  if (!a) return true;
  const idToken = await googleIdToken(a.googleClientId);
  if (idToken === null) return false;
  await unlinkGoogle(idToken, a.customerId);
  rememberAccount(null);
  return true;
}

export async function creditBalance(): Promise<number> {
  const { Purchases } = await sdk();
  await Purchases.invalidateVirtualCurrenciesCache();
  const { virtualCurrencies } = await Purchases.getVirtualCurrencies();
  return virtualCurrencies.all[CURRENCY]?.balance ?? 0;
}

export async function loadProducts(): Promise<PurchasesStoreProduct[]> {
  const { Purchases, PRODUCT_CATEGORY } = await sdk();
  const { products } = await Purchases.getProducts({ productIdentifiers: PRODUCT_IDS, type: PRODUCT_CATEGORY.NON_SUBSCRIPTION });
  return PRODUCT_IDS.flatMap((id) => products.filter((p) => p.identifier === id));
}

export type BuyResult = "credited" | "cancelled" | "pending";

/** 구매 후 이용권이 들어올 때까지 기다린다(보통 몇 초). pending = 결제 승인 대기이거나 지급이 늦는 경우 */
export async function buy(product: PurchasesStoreProduct): Promise<BuyResult> {
  const { Purchases, PURCHASES_ERROR_CODE } = await sdk();
  const before = await creditBalance();
  try {
    await Purchases.purchaseStoreProduct({ product });
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return "cancelled";
    if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return "pending";
    throw e;
  }
  for (let i = 0; i < 10; i++) {
    if ((await creditBalance().catch(() => before)) > before) return "credited";
    await new Promise((r) => setTimeout(r, 1500));
  }
  return "pending";
}
