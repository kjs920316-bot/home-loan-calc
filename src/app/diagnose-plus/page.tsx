import GuardedLink from "@/components/ui/GuardedLink";
import PremiumQuestionFlow from "@/components/PremiumQuestionFlow";

export const metadata = {
  title: "내 예산 아파트 찾기 — 서울·경기·인천 실거래가 (오픈 베타 무료) | 부동산 매매진단 플러스",
  description: "보유 현금·세전 연소득·희망 가격대·평형·직장역을 넣으면 조건에 맞는 아파트 단지와 출퇴근 시간, 학원 수, 필요한 대출·부족한 금액을 보여줘요.",
};

export default function DiagnosePlusPage() {
  return (
    <div className="flex flex-1 justify-center bg-[#f5f8fc] px-4 py-10">
      <main className="w-full max-w-md">
        <GuardedLink href="/" className="text-xs text-slate-400 hover:underline">
          ← 메인으로
        </GuardedLink>
        <h1 className="mt-2 mb-1 text-xl font-bold text-[#10182c]">부동산 매매진단 플러스</h1>
        <p className="mb-6 text-sm break-keep text-slate-500">
          직주근접·학군·투자가치·환금성 중 원하는 조건으로 서울·경기·인천 아파트를 찾고, 대출과 부족한 돈까지 계산해
          드려요.
        </p>
        <PremiumQuestionFlow />
        <footer className="mt-10 text-center text-xs text-slate-400">
          <GuardedLink href="/terms" className="hover:text-blue-600 hover:underline">
            이용약관 및 면책고지
          </GuardedLink>
        </footer>
      </main>
    </div>
  );
}
