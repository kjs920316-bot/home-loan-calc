import Link from "next/link";
import HomeTitle from "@/components/HomeTitle";
import MyReportsCard from "@/components/premium/MyReportsCard";

function MenuCard({ title, description, href }: { title: string; description: string; href: string }) {
  return (
    <Link
      href={href}
      className="block rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300 hover:bg-blue-50/40"
    >
      <h2 className="text-base font-semibold text-[#10182c]">{title}</h2>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
    </Link>
  );
}

export default function Home() {
  return (
    <div className="flex flex-1 justify-center bg-[#f5f8fc] px-4 py-10">
      <main className="w-full max-w-md">
        <HomeTitle />
        <p className="mb-6 text-sm text-slate-500">원하는 기능을 선택해주세요</p>

        <div className="space-y-3">
          <MenuCard
            title="① 부동산 매매진단"
            description="몇 가지 질문으로 내 대출 한도와 매매·전세 거래 가능 여부를 확인해보세요"
            href="/diagnose"
          />
          <MenuCard
            title="② 대출 월 상환액 계산기"
            description="대출금액·금리·기간만 넣고 월 상환액과 상환 스케줄을 바로 계산해보세요"
            href="/repayment"
          />
          <MyReportsCard />
        </div>

        <footer className="mt-10 text-center text-xs text-slate-400">
          <Link href="/terms" className="hover:text-blue-600 hover:underline">
            이용약관 및 면책고지
          </Link>
        </footer>
      </main>
    </div>
  );
}
