"use client";

import { useRef, useState } from "react";
import { logAnalyticsEvent } from "@/lib/analytics";
import { reportToPdfBlob, reportToPngBlob, shareOrDownload } from "@/lib/exportReport";
import type { PremiumReport } from "@/lib/premium/reportTypes";
import PremiumReportView from "./PremiumReportView";

type ExportKind = "image" | "pdf";

/** 리포트 + 이미지/PDF 저장·공유 버튼. 저장본엔 생성 시각과 통근시간 기준을 같이 찍는다. */
export default function PremiumReportScreen({ report }: { report: PremiumReport }) {
  const ref = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const [error, setError] = useState<string | null>(null);

  const generated = new Date(report.generatedAt);
  const stamp = `${generated.getFullYear()}.${String(generated.getMonth() + 1).padStart(2, "0")}.${String(
    generated.getDate()
  ).padStart(2, "0")} ${String(generated.getHours()).padStart(2, "0")}:${String(generated.getMinutes()).padStart(2, "0")}`;
  const fileStamp = stamp.replace(/[.: ]/g, "");

  const run = async (kind: ExportKind) => {
    if (!ref.current || busy) return;
    setBusy(kind);
    setError(null);
    try {
      const blob = kind === "image" ? await reportToPngBlob(ref.current) : await reportToPdfBlob(ref.current);
      await shareOrDownload(blob, `매매진단플러스_${fileStamp}.${kind === "image" ? "png" : "pdf"}`, "매매진단 플러스 리포트");
      logAnalyticsEvent("premium_report_export", { kind });
    } catch (e) {
      // 공유 시트 취소도 여기로 옴 — 취소는 오류로 보이지 않게
      const msg = e instanceof Error ? e.message : "";
      if (!/cancel|abort/i.test(msg)) setError("저장에 실패했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => run("image")}
          disabled={busy !== null}
          className="rounded-xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-700 disabled:opacity-50"
        >
          {busy === "image" ? "만드는 중…" : "이미지로 저장·공유"}
        </button>
        <button
          type="button"
          onClick={() => run("pdf")}
          disabled={busy !== null}
          className="rounded-xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-700 disabled:opacity-50"
        >
          {busy === "pdf" ? "만드는 중…" : "PDF로 저장·공유"}
        </button>
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}

      <div ref={ref} className="space-y-3 bg-[#f5f8fc] p-1">
        <PremiumReportView report={report} />
        <p className="px-1 text-[11px] text-slate-400">
          {stamp} 생성 · 통근시간은 이 시점 카카오맵 대중교통 조회 결과 · 부동산 매매진단 플러스
        </p>
      </div>
    </div>
  );
}
