import Link from "next/link";
import QuestionFlow from "@/components/QuestionFlow";

export default function Home() {
  return (
    <div className="flex flex-1 justify-center bg-[#f5f8fc] px-4 py-10">
      <main className="w-full max-w-md">
        <h1 className="mb-1 text-xl font-bold text-[#10182c]">내한도확인 - 부동산 매수 계산기</h1>
        <p className="mb-6 text-sm text-slate-500">몇 가지 질문으로 내 대출 한도와 예상 매수 가능 가격대를 확인해보세요</p>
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
