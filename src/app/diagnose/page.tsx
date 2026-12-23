import Link from "next/link";
import QuestionFlow from "@/components/QuestionFlow";

export const metadata = {
  title: "대출한도 계산기(LTV·DSR) — 매매·전세 가능 여부 진단 | 부동산 매매진단",
  description: "보유 현금·소득·주택 보유 여부로 주택담보대출 한도(LTV·DSR, 스트레스 DSR)와 취득세·총 필요자금, 매매·전세 가능 여부를 계산해요.",
};

export default function DiagnosePage() {
  return (
    <div className="flex flex-1 justify-center bg-[#f5f8fc] px-4 py-10">
      <main className="w-full max-w-md">
        <Link href="/" className="text-xs text-slate-400 hover:underline">
          ← 메인으로
        </Link>
        <h1 className="mt-2 mb-1 text-xl font-bold text-[#10182c]">부동산 매매진단</h1>
        <p className="mb-6 text-sm text-slate-500">몇 가지 질문으로 내 대출 한도와 매매·전세 거래 가능 여부를 확인해보세요</p>
        <QuestionFlow />
        <footer className="mt-10 text-center text-xs text-slate-400">
          <Link href="/terms" className="hover:text-blue-600 hover:underline">
            이용약관 및 면책고지
          </Link>
        </footer>
      </main>
    </div>
  );
}
