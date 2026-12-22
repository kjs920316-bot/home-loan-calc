"use client";

import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { checkAppVersion, type AppVersionInfo } from "@/lib/premium/api";

const PLAY_URL = "https://play.google.com/store/apps/details?id=com.jakehomeloan.naechimban";
const SNOOZE_KEY = "updateNoticeSnoozedDay";
const today = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD(기기 시간대)

/**
 * 앱(안드로이드)을 켤 때 서버에 버전을 물어 업데이트 안내를 띄운다(웹은 항상 최신이라 해당 없음).
 * 필수면 닫을 수 없고, 권장이면 "나중에"로 그날은 다시 안 뜬다. 연결이 안 되면 아무것도 하지 않는다(앱 사용을 막지 않음).
 */
export default function UpdateNotice() {
  const [info, setInfo] = useState<AppVersionInfo | null>(null);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;
    (async () => {
      try {
        const versionCode = Number((await App.getInfo()).build);
        if (!Number.isInteger(versionCode)) return;
        const r = await checkAppVersion(versionCode);
        if (cancelled) return;
        if (r.required || (r.recommended && localStorage.getItem(SNOOZE_KEY) !== today())) setInfo(r);
      } catch {
        // 확인 실패는 조용히 넘김
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!info) return null;
  const title = info.title ?? (info.required ? "대출·세금 정책이 바뀌었어요" : "새 버전이 나왔어요");
  const message = info.message ?? (info.required ? "바뀐 기준으로 계산하려면 업데이트가 필요해요." : "더 정확한 계산과 새 기능을 위해 업데이트해 주세요.");

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="update-title" className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-6">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <h2 id="update-title" className="text-lg font-bold text-[#10182c]">
          {title}
        </h2>
        <p className="mt-2 text-sm break-keep text-slate-600">{message}</p>
        <a href={PLAY_URL} className="mt-5 block w-full rounded-xl bg-blue-600 py-3 text-center text-sm font-semibold text-white">
          업데이트하기
        </a>
        {!info.required && (
          <button
            type="button"
            onClick={() => {
              localStorage.setItem(SNOOZE_KEY, today());
              setInfo(null);
            }}
            className="mt-2 w-full py-2 text-sm text-slate-500"
          >
            나중에
          </button>
        )}
      </div>
    </div>
  );
}
