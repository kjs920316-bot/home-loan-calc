"use client";

import { useCallback, useEffect, useState } from "react";
import type { PurchasesStoreProduct } from "@revenuecat/purchases-capacitor";
import { logAnalyticsEvent } from "@/lib/analytics";
import { CallError, previewPremium, requestPremiumReport, type PremiumPreview } from "@/lib/premium/api";
import { beginRequest, closeRecord, endRequest, finishRequest, linkedAccount, rememberBalance, sameRequest, type ReportRecord } from "@/lib/premium/lastRequest";
import { PRODUCT_CREDITS, buy, canPurchaseHere, creditBalance, customerId, initPurchases, isPack, linkWithGoogle, loadProducts, packDeal } from "@/lib/premium/purchase";
import type { PremiumReport } from "@/lib/premium/reportTypes";
import { SAMPLE_REPORT } from "@/lib/premium/sampleReport";
import { PRIORITY_TAGS, areaRangeLabel, type PremiumAnswers } from "@/lib/premium/types";
import { formatShortWon } from "@/lib/money";
import PremiumReportView from "./PremiumReportView";

const PRIMARY = "w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white disabled:bg-slate-300";
const PLAY_URL = "https://play.google.com/store/apps/details?id=com.jakehomeloan.naechimban";
/** 만들기를 끝냈거나, 요청은 보냈는데 이용권이 0이 된 경우(차감 뒤 응답을 못 받음). 이용권이 남아 있으면 아직 차감 전일 수 있다 */
const canResume = (answers: PremiumAnswers, balance: number) => {
  const last = sameRequest(answers);
  return last !== null && (last.done || balance === 0);
};
const messageOf = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** 내 리포트 목록에 남길 이름. 소득·현금·직장은 넣지 않는다 */
const recordLabel = (a: PremiumAnswers) => ({
  title: a.priorityTags.map((t) => PRIORITY_TAGS.find((x) => x.id === t)?.label ?? t).join(", "),
  detail: [
    [...new Set([a.desiredPriceMinWon, a.desiredPriceMaxWon].map(formatShortWon))].join("~"),
    areaRangeLabel(a.areaMinM2, a.areaMaxM2),
    a.preferredAreas.length > 0 ? a.preferredAreas.map((x) => x.label).join(", ") : "희망 동네 없음",
  ].join(" · "),
});

interface Shop {
  balance: number;
  products: PurchasesStoreProduct[];
  /** 추가 차감 없이 받을 수 있는 같은 조건의 리포트가 있음 */
  resumable: boolean;
  /** 구글 계정에 연결됨 */
  linked: boolean;
}

/** 무료 후보 개수 → (이용권 확인·구매) → 리포트 만들기. 결제가 꺼져 있으면 지금처럼 무료 테스트로 동작한다. */
export default function PremiumCheckout({ answers, hasOpenReport, onReport }: {
  answers: PremiumAnswers;
  /** 앞서 만든 리포트로 돌아갈 수 있는 상태인지 */
  hasOpenReport: boolean;
  onReport: (r: PremiumReport, record: ReportRecord) => void;
}) {
  const [preview, setPreview] = useState<PremiumPreview | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"buy" | "report" | "link" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showSample, setShowSample] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      const p = await previewPremium(answers);
      if (!alive) return;
      setPreview(p);
      if (!p.payment || !canPurchaseHere()) return;
      await initPurchases(p.payment.androidKey);
      const [balance, products] = await Promise.all([creditBalance(), loadProducts()]);
      rememberBalance(balance);
      if (alive) {
        setShop({
          balance,
          products: products.filter((x) => !isPack(x) || p.payment!.googleClientId !== null),
          resumable: canResume(answers, balance),
          linked: linkedAccount() !== null,
        });
      }
    })().catch((e) => alive && setLoadError(messageOf(e, "후보를 확인하지 못했어요.")));
    return () => {
      alive = false;
    };
  }, [answers, attempt]);

  const retryLoad = () => {
    setLoadError(null);
    setMessage(null);
    setAttempt((n) => n + 1);
  };

  const refreshBalance = useCallback(async () => {
    const balance = await creditBalance().catch(() => null);
    if (balance !== null) rememberBalance(balance);
    setShop((s) => (s ? { ...s, balance: balance ?? s.balance, resumable: canResume(answers, balance ?? s.balance) } : s));
  }, [answers]);

  const make = async () => {
    setBusy("report");
    setMessage(null);
    try {
      const req = beginRequest(answers, recordLabel(answers));
      const again = req.done;
      const paid = preview?.payment ? { customerId: await customerId(), requestId: req.requestId } : undefined;
      const { report, charged } = await requestPremiumReport(answers, paid);
      logAnalyticsEvent("premium_report_generated", { priority_tags: answers.priorityTags.join(","), charged: charged ? 1 : 0 });
      if (charged) rememberBalance(Math.max(0, (shop?.balance ?? 1) - 1));
      if (report.complexes.length > 0) {
        finishRequest(req);
        // 다시 보기는 1번뿐 → 받았으면 끝. 결제가 켜져 있으면 서버가 차감하지 않은 것이 곧 다시 보기다
        if (preview?.payment ? !charged : again) closeRecord(req.requestId);
      }
      onReport(report, req);
    } catch (e) {
      setMessage(messageOf(e, "리포트 생성에 실패했어요."));
      // 이용권이 없거나 다시 보기 횟수를 다 썼으면 앞 요청은 끝난 것 → 다음엔 새 요청(이용권 사용)으로 시작
      if (e instanceof CallError && ["FAILED_PRECONDITION", "RESOURCE_EXHAUSTED"].includes(e.status)) endRequest(answers);
      if (preview?.payment) await refreshBalance();
    } finally {
      setBusy(null);
    }
  };

  /** 다른 휴대폰에서 산 이용권 불러오기 */
  const restore = async () => {
    const clientId = preview?.payment?.googleClientId;
    if (!clientId) return;
    setBusy("link");
    setMessage(null);
    try {
      if (!(await linkWithGoogle(clientId))) return;
      const balance = await creditBalance();
      rememberBalance(balance);
      setShop((s) => s && { ...s, balance, linked: true });
      if (balance === 0) setMessage("이 구글 계정에는 남은 이용권이 없어요.");
    } catch (e) {
      setMessage(messageOf(e, "이용권을 불러오지 못했어요."));
    } finally {
      setBusy(null);
    }
  };

  const purchase = async (product: PurchasesStoreProduct) => {
    setBusy("buy");
    setMessage(null);
    try {
      if (isPack(product) && !shop?.linked) {
        const clientId = preview?.payment?.googleClientId;
        if (!clientId || !(await linkWithGoogle(clientId))) return;
        const balance = await creditBalance();
        rememberBalance(balance);
        setShop((s) => s && { ...s, balance, linked: true });
        if (balance > 0) {
          setMessage(`이 구글 계정에 이용권 ${balance}회가 남아 있어서 결제하지 않았어요.`);
          return;
        }
      }
      const result = await buy(product);
      logAnalyticsEvent("premium_purchase", { product: product.identifier, result });
      if (result === "credited") {
        endRequest(answers);
        await refreshBalance();
        await make();
        return;
      }
      if (result === "pending")
        setMessage("결제 확인이 늦어지고 있어요. 다시 결제하지 말고, 잠시 후 아래 '이용권 다시 확인'을 눌러 주세요.");
    } catch (e) {
      setMessage(`결제를 마치지 못했어요. ${messageOf(e, "")}`.trim());
    } finally {
      setBusy(null);
    }
  };

  const box = "rounded-2xl border border-blue-200 bg-white p-5 shadow-sm";

  if (loadError)
    return (
      <section className={box}>
        <p className="text-sm text-rose-600">{loadError}</p>
        <button type="button" onClick={retryLoad} className={`mt-3 ${PRIMARY}`}>
          다시 시도
        </button>
      </section>
    );
  if (!preview)
    return (
      <section className={box} aria-live="polite">
        <p className="text-sm text-slate-600">조건에 맞는 단지가 몇 곳인지 세는 중이에요…</p>
      </section>
    );

  const { affordable, needsExtra } = preview.candidates;
  const total = affordable + needsExtra;
  const hasCommute = !answers.commuteNotNeeded && answers.workplaceStation !== null;

  if (total === 0)
    return (
      <section className={box}>
        <h2 className="text-base font-semibold text-[#10182c]">조건에 맞는 단지가 없어요</h2>
        <p className="mt-2 text-sm text-slate-600">
          가격대·평형·준공 범위나 통근시간을 넓혀 보세요. 이대로는 리포트를 만들어도 보여드릴 단지가 없어서 만들지 않아요.
        </p>
      </section>
    );

  const makeButton = (label: string) => (
    <button type="button" onClick={make} disabled={busy !== null || !preview.canMakeToday} className={`mt-4 ${PRIMARY}`}>
      {busy === "report" ? "분석 중… (최대 수십 초)" : label}
    </button>
  );

  let action: React.ReactNode;
  if (!preview.payment) {
    const beta = preview.beta;
    const soldOut = beta ? beta.remaining <= 0 : false;
    action = (
      <>
        <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3">
          <p className="text-sm font-semibold text-blue-800">오픈 베타 무료</p>
          <p className="mt-1 text-xs break-keep text-slate-600">정식 출시 후에는 1회 990원으로 바뀔 예정이에요.</p>
          {beta && (
            <p className="mt-1 text-xs text-slate-600">
              오늘 남은 무료 리포트{" "}
              <strong className="text-blue-800">
                {beta.remaining} / {beta.limit}
              </strong>
            </p>
          )}
        </div>
        {soldOut ? (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">오늘 무료 리포트가 모두 마감됐어요. 내일 0시에 다시 열려요.</p>
        ) : (
          makeButton(sameRequest(answers)?.done ? "만든 리포트 다시 보기" : "무료로 리포트 만들기")
        )}
      </>
    );
  } else if (!canPurchaseHere()) {
    action = (
      <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
        리포트는{" "}
        <a href={PLAY_URL} className="font-semibold text-blue-700 underline">
          안드로이드 앱
        </a>
        에서 만들 수 있어요.
      </p>
    );
  } else if (!shop) {
    action = <p className="mt-4 text-sm text-slate-500">이용권을 확인하는 중이에요…</p>;
  } else if (shop.resumable) {
    action = (
      <>
        {makeButton("만든 리포트 다시 보기 (차감 없음)")}
        <p className="mt-2 text-xs text-slate-500">저장하기 전에 끊긴 리포트예요. 1번만 다시 볼 수 있으니 이번에는 꼭 저장해 주세요.</p>
      </>
    );
  } else if (shop.balance > 0) {
    action = (
      <>
        {makeButton("이용권 1회로 리포트 만들기")}
        <p className="mt-2 text-xs text-slate-500">
          남은 이용권 {shop.balance}회{hasOpenReport && " · 새로 만들면 이용권 1회를 더 써요."}
        </p>
      </>
    );
  } else {
    action = (
      <>
        {shop.products.length === 0 && <p className="mt-4 text-sm text-slate-600">지금은 구매할 수 있는 이용권이 없어요.</p>}
        <div className="mt-4 space-y-2">
          {shop.products.map((p) => {
            const deal = packDeal(p, shop.products);
            return (
              <button
                key={p.identifier}
                type="button"
                onClick={() => purchase(p)}
                disabled={busy !== null || !preview.canMakeToday}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-blue-600 bg-white px-4 py-3 text-left disabled:border-slate-300 disabled:opacity-60"
              >
                <span>
                  <span className="block text-sm font-semibold text-[#10182c]">{PRODUCT_CREDITS[p.identifier]}회권</span>
                  {deal && (
                    <span className="block text-xs text-slate-500">
                      1회당 {deal.each.toLocaleString("ko-KR")}원{deal.off > 0 && ` · ${deal.off}% 할인`}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-sm font-semibold text-blue-700">{p.priceString}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs break-keep text-slate-500">
          {busy === "buy" ? "결제 확인 중…" : busy === "report" ? "분석 중… (최대 수십 초)" : "결제하면 이용권 1회를 써서 바로 리포트를 만들어요."}
          {busy === null && shop.products.some(isPack) && !shop.linked && " 5·10회권은 앱을 지워도 남도록 구글 로그인을 먼저 해요."}
        </p>
        {preview.payment.googleClientId && !shop.linked && (
          <button type="button" onClick={restore} disabled={busy !== null} className="mt-3 block text-xs text-slate-500 underline">
            {busy === "link" ? "불러오는 중…" : "전에 산 5·10회권 불러오기 (구글 로그인)"}
          </button>
        )}
        <button type="button" onClick={retryLoad} disabled={busy !== null} className="mt-3 text-xs text-slate-500 underline">
          이용권 다시 확인
        </button>
      </>
    );
  }

  return (
    <>
      <section className={box}>
        <h2 className="text-base font-semibold text-[#10182c]">
          조건에 맞는 단지 후보 <span className="text-blue-700">{total.toLocaleString("ko-KR")}곳</span>
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          지금 자금으로 가능 {affordable.toLocaleString("ko-KR")}곳 · 추가 자금 필요 {needsExtra.toLocaleString("ko-KR")}곳
        </p>
        <p className="mt-2 text-xs text-slate-500">
          {hasCommute && "대중교통 통근시간을 확인하기 전 숫자예요. "}리포트는 이 중 우선순위에 맞는 곳을 최대 10곳까지 골라, 단지마다 대출·부족한 돈·월
          상환액을 계산해 드려요.
        </p>
        {!preview.canMakeToday && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            오늘은 통근시간 조회 한도를 거의 다 써서 리포트를 만들 수 없어요. 내일 다시 이용해 주세요.
          </p>
        )}
        {action}
        <p role="status" className="mt-2 text-xs text-rose-600 empty:hidden">
          {message}
        </p>
        {preview.payment && (
          <ul className="mt-4 list-disc space-y-1 border-t border-slate-100 pt-3 pl-4 text-xs text-slate-500">
            <li>
              리포트는 만드는 즉시 제공되는 디지털 콘텐츠라, <strong>만든 뒤에는 단순 변심으로 환불할 수 없어요.</strong> 아래 예시를 먼저 확인해
              주세요.
            </li>
            <li>
              쓰지 않은 횟수는 환불돼요(구매 금액 ÷ 횟수 × 남은 횟수). 산 날부터 7일이 지나면 이 금액에서 해지 위약금 10%를 빼요.
            </li>
            <li>이용권에는 사용 기한이 없어요.</li>
            <li>만들지 못했거나 보여드릴 단지가 0곳이면 이용권이 차감되지 않아요.</li>
            <li>리포트는 만든 자리에서 저장해주세요. 저장하지 않으면 다시 볼 수 없어요. 오류로 끊긴 경우에만 1번 다시 볼 수 있어요.</li>
            <li>
              {shop?.linked
                ? "이용권은 구글 계정에 연결돼 있어요. 앱을 지우거나 기기를 바꿔도 다시 로그인하면 쓸 수 있어요."
                : "1회권은 이 기기에만 저장돼요. 앱을 지우거나 기기를 바꾸면 사라질 수 있어요."}
            </li>
            <li>미성년자가 보호자 동의 없이 결제하면 본인이나 보호자가 취소할 수 있어요.</li>
          </ul>
        )}
      </section>
      <button type="button" onClick={() => setShowSample((v) => !v)} aria-expanded={showSample} className="text-sm text-blue-700 underline">
        {showSample ? "예시 리포트 닫기" : "예시 리포트 먼저 보기 (무료)"}
      </button>
      {showSample && (
        <div className="space-y-3">
          <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">구성을 보여드리는 예시예요. 단지명과 숫자는 실제가 아니에요.</p>
          <PremiumReportView report={SAMPLE_REPORT} />
        </div>
      )}
    </>
  );
}
