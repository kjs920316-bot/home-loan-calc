"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { registerBackHandler } from "@/lib/hardwareBack";
import { hoursLeft, readRecords, removeRecord, type ReportRecord } from "@/lib/premium/lastRequest";
import ConfirmDialog from "../ui/ConfirmDialog";

export default function MyReportList() {
  const [list, setList] = useState<ReportRecord[] | null>(null);
  const [deleting, setDeleting] = useState<ReportRecord | null>(null);
  const reload = () => setList(readRecords().filter((r) => r.done));

  // localStorage는 브라우저에만 있어서 화면이 뜬 뒤에 읽는다
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, []);
  useEffect(() => {
    if (!deleting) return;
    return registerBackHandler(() => {
      setDeleting(null);
      return true;
    });
  }, [deleting]);

  if (list === null) return null;
  return (
    <div className="space-y-3">
      <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <strong className="block">24시간 안에 저장을 완료해주세요.</strong>
        24시간 이후에는 조회가 어렵습니다.
      </p>
      {list.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">만든 리포트가 없어요.</p>}
      <ul className="space-y-3">
        {list.map((r) => (
          <li key={r.requestId} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-800">
                {new Date(r.at).getMonth() + 1}월 {new Date(r.at).getDate()}일 · {r.title}
              </h2>
              <button type="button" onClick={() => setDeleting(r)} className="shrink-0 p-1 text-xs text-slate-400 underline">
                삭제
              </button>
            </div>
            <p className="mt-1 text-xs break-keep text-slate-500">{r.detail}</p>
            {r.answers ? (
              <>
                <p className="mt-2 text-xs font-semibold text-blue-700">
                  {hoursLeft(r)}시간 남음 · {r.saved ? "저장했어요" : "아직 저장하지 않았어요"}
                </p>
                <Link
                  href={`/diagnose-plus?open=${r.requestId}`}
                  className="mt-2 block rounded-xl bg-blue-600 py-2.5 text-center text-sm font-semibold text-white"
                >
                  다시 보기
                </Link>
              </>
            ) : (
              <p className="mt-2 text-xs text-slate-400">조회 기간 종료{r.saved && " · 저장했어요"}</p>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-400">
        이 목록은 지금 쓰는 휴대폰에만 있어요. 앱을 지우거나 휴대폰을 바꾸면 사라질 수 있어요. 결제 내역은 Google Play의 주문 내역에서 볼 수 있어요.
      </p>
      {deleting && (
        <ConfirmDialog
          title="이 기록을 지울까요?"
          body={deleting.answers ? "지우면 24시간이 남아 있어도 다시 볼 수 없어요." : "목록에서만 지워져요. 저장한 파일은 그대로 있어요."}
          primary="지우기"
          secondary="취소"
          onPrimary={() => {
            removeRecord(deleting.requestId);
            setDeleting(null);
            reload();
          }}
          onSecondary={() => setDeleting(null)}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}
