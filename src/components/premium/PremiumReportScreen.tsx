"use client";

import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { logAnalyticsEvent } from "@/lib/analytics";
import { reportToPdfBlob, reportToPngBlob, saveToDevice, shareOrDownload } from "@/lib/exportReport";
import type { PremiumReport } from "@/lib/premium/reportTypes";
import PremiumReportView from "./PremiumReportView";

type ExportKind = "save" | "image" | "pdf";

export interface ReportScreenHandle {
  save: () => void;
}

/** 리포트 + 저장·공유 버튼. 저장본엔 생성 시각과 통근시간 기준을 같이 찍는다. */
export default function PremiumReportScreen({ report, saved, onSaved, ref }: {
  report: PremiumReport;
  saved: boolean;
  onSaved: () => void;
  ref?: Ref<ReportScreenHandle>;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedTo, setSavedTo] = useState<string | null>(null);

  const generated = new Date(report.generatedAt);
  const two = (n: number) => String(n).padStart(2, "0");
  const stamp = `${generated.getFullYear()}.${two(generated.getMonth() + 1)}.${two(generated.getDate())} ${two(generated.getHours())}:${two(generated.getMinutes())}`;

  const run = async (kind: ExportKind) => {
    if (!box.current || busy) return;
    setBusy(kind);
    setError(null);
    try {
      const blob = kind === "image" ? await reportToPngBlob(box.current) : await reportToPdfBlob(box.current);
      const name = `매매진단플러스_${stamp.replace(/[.: ]/g, "")}${two(generated.getSeconds())}.${kind === "image" ? "png" : "pdf"}`;
      if (kind === "save") setSavedTo(await saveToDevice(blob, name));
      else await shareOrDownload(blob, name, "매매진단 플러스 리포트");
      onSaved();
      logAnalyticsEvent("premium_report_export", { kind });
    } catch (e) {
      // 공유 시트 취소도 여기로 옴 — 취소는 오류로 보이지 않게
      const msg = e instanceof Error ? e.message : "";
      if (!/cancel|abort/i.test(msg))
        setError(kind === "save" ? "휴대폰에 저장하지 못했어요. 아래 'PDF로 공유'로 드라이브나 메신저에 보관해 주세요." : "공유하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
  };
  useImperativeHandle(ref, () => ({ save: () => void run("save") }));

  const saveButton = (
    <button
      type="button"
      onClick={() => run("save")}
      disabled={busy !== null}
      className="w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white disabled:opacity-50"
    >
      {busy === "save" ? "저장하는 중…" : saved ? "휴대폰에 다시 저장 (PDF)" : "휴대폰에 저장 (PDF)"}
    </button>
  );
  const share = (kind: "image" | "pdf", label: string) => (
    <button
      type="button"
      onClick={() => run(kind)}
      disabled={busy !== null}
      className="rounded-xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-700 disabled:opacity-50"
    >
      {busy === kind ? "만드는 중…" : label}
    </button>
  );
  const status = (
    <div role="status" className="text-xs empty:hidden">
      {error && <p className="text-rose-600">{error}</p>}
      {!error && savedTo && <p className="text-emerald-700">{savedTo}에 저장했어요.</p>}
    </div>
  );

  return (
    <div className="space-y-4">
      {saved ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <strong>저장을 완료했어요.</strong>
          {status}
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm break-keep text-amber-900">
            <strong className="block text-base">24시간 안에 저장을 완료해주세요.</strong>
            24시간 이후에는 조회가 어렵습니다.
          </p>
          {saveButton}
          {status}
        </div>
      )}

      <div ref={box} className="space-y-3 bg-[#f5f8fc] p-1">
        <PremiumReportView report={report} />
        <p className="px-1 text-[11px] text-slate-400">
          {stamp} 생성 · 통근시간은 이 시점 카카오맵 대중교통 조회 결과 · 부동산 매매진단 플러스
        </p>
      </div>

      <div className="space-y-2">
        {saveButton}
        <div className="grid grid-cols-2 gap-2">
          {share("image", "이미지로 공유")}
          {share("pdf", "PDF로 공유")}
        </div>
        {status}
      </div>
    </div>
  );
}
