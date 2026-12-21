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
          가격·통근·학원·거래량 조건에 맞는 서울·경기·인천 아파트 단지를 찾아, 단지마다 대출과 부족한 돈을
          계산해 드려요. 지금은 결제 연결 전 테스트 화면이에요.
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
