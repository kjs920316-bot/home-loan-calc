"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { linkedAccount, readRecords, rememberedBalance } from "@/lib/premium/lastRequest";

/** 홈 화면 카드. 리포트를 만든 적이 있거나 이용권이 남았거나 구글 계정을 연결한 사람에게만 보인다 */
export default function MyReportsCard() {
  const [info, setInfo] = useState({ reports: 0, balance: 0, linked: false });
  // localStorage는 브라우저에만 있어서 화면이 뜬 뒤에 읽는다
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInfo({ reports: readRecords().filter((r) => r.done).length, balance: rememberedBalance(), linked: linkedAccount() !== null });
  }, []);
  if (info.reports === 0 && info.balance === 0 && !info.linked) return null;
  return (
    <Link href="/my-reports" className="block rounded-2xl border border-blue-200 bg-blue-50/60 p-5 shadow-sm transition hover:bg-blue-50">
      <h2 className="text-base font-semibold text-[#10182c]">내 리포트</h2>
      <p className="mt-1 text-sm text-slate-500">
        만든 리포트 {info.reports}개{info.balance > 0 && ` · 남은 이용권 ${info.balance}회`}
      </p>
    </Link>
  );
}
