import Link from "next/link";

export const metadata = { title: "계정 정보 삭제 — 부동산 매매진단" };

/** Google Play 계정 삭제 정책: 앱 밖에서도 볼 수 있는 삭제 안내 주소 */
export default function DeleteAccountPage() {
  return (
    <div className="flex flex-1 justify-center bg-[#f5f8fc] px-4 py-10">
      <main className="w-full max-w-md space-y-5 text-sm break-keep text-slate-700">
        <div>
          <Link href="/" className="text-xs text-slate-400 hover:underline">
            ← 메인으로
          </Link>
          <h1 className="mt-2 text-xl font-bold text-[#10182c]">부동산 매매진단 계정 정보 삭제</h1>
        </div>
        <section className="space-y-2">
          <h2 className="font-semibold text-[#10182c]">앱에서 바로 지우기</h2>
          <ol className="list-decimal space-y-1 pl-5">
            <li>앱 첫 화면에서 &ldquo;내 리포트&rdquo;를 엽니다.</li>
            <li>아래쪽 &ldquo;연결 해제하고 계정 정보 지우기&rdquo;를 누릅니다.</li>
            <li>연결했던 구글 계정으로 로그인하면 바로 지워집니다.</li>
          </ol>
        </section>
        <section className="space-y-2">
          <h2 className="font-semibold text-[#10182c]">앱을 이미 지웠다면</h2>
          <p>
            <a
              href="https://play.google.com/store/apps/details?id=com.jakehomeloan.naechimban"
              className="font-semibold text-blue-700 underline"
            >
              Google Play의 앱 페이지
            </a>
            에 있는 개발자 연락처로 삭제를 요청해 주세요.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-semibold text-[#10182c]">지워지는 정보와 남는 정보</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>지워짐: 구글 계정과 이용권 번호를 이어 주는 연결 기록</li>
            <li>남음: 임의의 번호로만 된 구매·사용 내역(전자상거래법에 따른 거래 기록 보관, 5년). 이름·이메일은 처음부터 저장하지 않습니다.</li>
            <li>해제하면 남은 이용권은 쓰던 휴대폰에서만 쓸 수 있고, 앱을 지우면 되찾을 수 없습니다.</li>
          </ul>
        </section>
      </main>
    </div>
  );
}
