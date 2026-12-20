"use client";

export default function OptionButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full min-w-0 rounded-lg border px-4 py-3 text-left text-sm transition ${
        selected
          ? "border-blue-500 bg-blue-50 font-medium text-blue-700 ring-1 ring-blue-500"
          : "border-slate-200 text-slate-700 hover:border-blue-300 hover:bg-blue-50/40"
      }`}
    >
      {children}
    </button>
  );
}
