import { Capacitor } from "@capacitor/core";
import type { PurchasesStoreProduct } from "@revenuecat/purchases-capacitor";

/**
 * 이용권 구매(안드로이드 앱 전용, RevenueCat). 여기서는 구매와 잔액 표시만 하고 차감은 서버(functions/src/payment.ts)가 한다.
 * 상품은 Play Console에 등록·활성화된 것만 화면에 나온다 → 5회권은 등록하는 순간 앱 수정 없이 추가된다.
 */
const PRODUCT_IDS = ["report_1", "report_5"];
export const PRODUCT_CREDITS: Record<string, number> = { report_1: 1, report_5: 5 };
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
