"use client";

export default function StepShell({
  step,
  totalSteps,
  title,
  children,
  onBack,
  onNext,
  nextDisabled,
  nextLabel,
}: {
  step: number;
  totalSteps: number;
  title: string;
  children: React.ReactNode;
  onBack?: () => void;
  onNext: () => void;
  nextDisabled?: boolean;
  nextLabel?: string;
}) {
  return (
    <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="text-xs font-medium text-blue-500">
        {step} / {totalSteps}
      </div>
      <h2 className="text-lg font-semibold break-keep text-[#10182c]">{title}</h2>
      {children}
      <div className="flex gap-2 pt-2">
        {onBack && (
          <button
            onClick={onBack}
            className="rounded-lg border border-slate-400 bg-slate-50 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
          >
            이전
          </button>
        )}
        <button
          onClick={onNext}
          disabled={nextDisabled}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-30 disabled:hover:bg-blue-600"
        >
          {nextLabel ?? "다음"}
        </button>
      </div>
    </div>
  );
}
