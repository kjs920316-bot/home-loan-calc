"use client";

import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { playUrlFrom } from "@/lib/playStore";

/** 웹에서만 보이는 앱 설치 안내(앱 안에서는 숨김). 매매진단 플러스 리포트는 앱에서만 만들 수 있다 */
export default function GetAppBanner() {
  const [web, setWeb] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setWeb(!Capacitor.isNativePlatform()), []);
  if (!web) return null;
  return (
    <a
      href={playUrlFrom("web", "home_banner")}
      className="mb-6 flex items-center justify-between rounded-2xl bg-white px-4 py-3 text-sm shadow-sm ring-1 ring-slate-200 hover:ring-blue-300"
    >
      <span className="text-slate-600">
        <span className="font-semibold text-[#10182c]">안드로이드 앱</span>에서 내 예산 아파트 찾기까지
      </span>
      <span className="shrink-0 rounded-full bg-blue-600 px-3 py-1 text-xs font-semibold text-white">앱 받기</span>
    </a>
  );
}
