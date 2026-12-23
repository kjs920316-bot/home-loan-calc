import RepaymentCalculator from "@/components/RepaymentCalculator";

export const metadata = {
  title: "대출이자·월 상환액 계산기 (원리금균등·원금균등) | 부동산 매매진단",
  description: "대출금액·금리·기간을 넣으면 원리금균등·원금균등·체증식·만기일시 상환별 월 상환액, 총 대출이자, 회차별 상환 스케줄을 계산해요.",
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
