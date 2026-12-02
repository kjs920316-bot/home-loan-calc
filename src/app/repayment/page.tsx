import RepaymentCalculator from "@/components/RepaymentCalculator";

export const metadata = {
  title: "월 상환액 계산기 — 부동산 매매진단",
};

export default function RepaymentPage() {
  return (
    <div className="flex flex-1 justify-center bg-[#f5f8fc] px-4 py-10">
      <main className="w-full max-w-md">
        <RepaymentCalculator />
      </main>
    </div>
  );
}
