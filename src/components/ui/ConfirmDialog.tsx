"use client";

import { useEffect, useRef } from "react";

export default function ConfirmDialog({ title, body, primary, secondary, onPrimary, onSecondary, onClose, busy }: {
  title: string;
  body: string;
  primary: string;
  secondary: string;
  onPrimary: () => void;
  onSecondary: () => void;
  onClose: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="confirm-title"
      className="m-auto w-[min(22rem,calc(100%-2rem))] rounded-2xl bg-white p-0 shadow-xl backdrop:bg-black/40"
    >
      <div className="p-5">
        <h2 id="confirm-title" className="text-base font-bold text-[#10182c]">
          {title}
        </h2>
        <p className="mt-2 text-sm break-keep text-slate-600">{body}</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" onClick={onSecondary} disabled={busy} className="rounded-xl border border-slate-300 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-50">
            {secondary}
          </button>
          <button type="button" onClick={onPrimary} disabled={busy} className="rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
            {primary}
          </button>
        </div>
      </div>
    </dialog>
  );
}
