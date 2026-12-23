import Link from "next/link";
import PremiumReportView from "@/components/premium/PremiumReportView";
import { SAMPLE_REPORT } from "@/lib/premium/sampleReport";

export const metadata = {
  title: "부동산 매매진단 플러스 — 리포트 가안 (예시 데이터)",
  robots: { index: false },
};

/** 리포트 화면 가안 확인용. 메인/결과 화면에서 링크하지 않음 — 직접 URL로만 접근. */
export default function DiagnosePlusPreviewPage() {
  return (
    <div className="flex flex-1 justify-center bg-[#f5f8fc] px-4 py-10">
      <main className="w-full max-w-md">
        <Link href="/diagnose-plus" className="text-xs text-slate-400 hover:underline">
          ← 입력 화면으로
        </Link>
        <h1 className="mt-2 mb-1 text-xl font-bold text-[#10182c]">매매진단 플러스 리포트</h1>
        <p className="mb-6 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
          가안 화면입니다. 단지명과 대부분의 숫자는 레이아웃 확인용 예시예요.
        </p>
        <PremiumReportView report={SAMPLE_REPORT} />
      </main>
    </div>
  );
}
