import Link from "next/link";
import MyReportList from "@/components/premium/MyReportList";

export const metadata = { title: "내 리포트 — 부동산 매매진단 플러스" };

export default function MyReportsPage() {
  return (
    <div className="flex flex-1 justify-center bg-[#f5f8fc] px-4 py-10">
      <main className="w-full max-w-md">
        <Link href="/" className="text-xs text-slate-400 hover:underline">
          ← 메인으로
        </Link>
        <h1 className="mt-2 mb-4 text-xl font-bold text-[#10182c]">내 리포트</h1>
        <MyReportList />
      </main>
    </div>
  );
}
