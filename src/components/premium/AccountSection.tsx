"use client";

import { useEffect, useState } from "react";
import { registerBackHandler } from "@/lib/hardwareBack";
import { linkedAccount } from "@/lib/premium/lastRequest";
import { unlinkFromGoogle } from "@/lib/premium/purchase";
import ConfirmDialog from "../ui/ConfirmDialog";

/** 이용권을 구글 계정에 연결한 사람에게만 보이는 연결 해제(계정 삭제). Google Play 계정 삭제 정책 대응 */
export default function AccountSection() {
  const [linked, setLinked] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // localStorage는 브라우저에만 있어서 화면이 뜬 뒤에 읽는다
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLinked(linkedAccount() !== null);
  }, []);
  useEffect(() => {
    if (!asking) return;
    return registerBackHandler(() => {
      setAsking(false);
      return true;
    });
  }, [asking]);

  const unlink = async () => {
    setAsking(false);
    setBusy(true);
    setMessage(null);
    try {
      if (!(await unlinkFromGoogle())) return;
      setLinked(false);
      setMessage("구글 계정 연결 기록을 지웠어요.");
    } catch (e) {
      setMessage(e instanceof Error && e.message ? e.message : "연결을 해제하지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  if (!linked && !message) return null;
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      {linked && (
        <>
          <h2 className="text-sm font-semibold text-slate-800">이용권이 구글 계정에 연결돼 있어요</h2>
          <p className="mt-1 text-xs break-keep text-slate-500">앱을 지우거나 휴대폰을 바꿔도 같은 계정으로 로그인하면 남은 이용권을 쓸 수 있어요.</p>
          <button type="button" onClick={() => setAsking(true)} disabled={busy} className="mt-2 text-xs text-slate-500 underline">
            {busy ? "해제하는 중…" : "연결 해제하고 계정 정보 지우기"}
          </button>
        </>
      )}
      <p role="status" className="text-xs text-slate-600 empty:hidden">
        {message}
      </p>
      {asking && (
        <ConfirmDialog
          title="구글 계정 연결을 해제할까요?"
          body="남은 이용권은 이 휴대폰에서만 쓸 수 있고, 앱을 지우면 되찾을 수 없어요. 연결했던 계정으로 한 번 더 로그인해서 확인해요."
          primary="연결 유지"
          secondary="해제하기"
          onPrimary={() => setAsking(false)}
          onSecondary={unlink}
          onClose={() => setAsking(false)}
        />
      )}
    </section>
  );
}
