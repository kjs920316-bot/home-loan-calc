import Link from "next/link";
import PremiumQuestionFlow from "@/components/PremiumQuestionFlow";

export const metadata = {
  title: "부동산 매매진단 플러스 — 동네 비교 분석 (개발 중)",
};

export default function DiagnosePlusPage() {
  return (
    <div className="flex flex-1 justify-center bg-[#f5f8fc] px-4 py-10">
      <main className="w-full max-w-md">
        <Link href="/" className="text-xs text-slate-400 hover:underline">
          ← 메인으로
        </Link>
        <h1 className="mt-2 mb-1 text-xl font-bold text-[#10182c]">부동산 매매진단 플러스</h1>
        <p className="mb-6 text-sm text-slate-500">
          조건을 입력하면 동네 비교, 아파트 거래량 TOP5, 초보자 가이드를 제공할 예정인 유료
          기능이에요. 아직 결제·리포트 생성은 연결되지 않아서 입력 흐름만 확인할 수 있어요.
        </p>
        <PremiumQuestionFlow />
        <footer className="mt-10 text-center text-xs text-slate-400">
          <Link href="/terms" className="hover:text-blue-600 hover:underline">
            이용약관 및 면책고지
          </Link>
        </footer>
      </main>
    </div>
  );
}
