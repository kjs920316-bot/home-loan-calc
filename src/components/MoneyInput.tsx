"use client";

import { useState } from "react";
import { formatKoreanWon, formatWonWithCommas, parseMoneyInput } from "@/lib/money";

export default function MoneyInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: number;
  onChange: (won: number) => void;
  placeholder?: string;
  className?: string;
}) {
  const [text, setText] = useState(() => formatWonWithCommas(value));
  const liveValue = parseMoneyInput(text);

  return (
    <div>
      <input
        type="text"
        placeholder={placeholder}
        value={text}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          onChange(parseMoneyInput(next));
        }}
        onBlur={() => {
          const parsed = parseMoneyInput(text);
          setText(formatWonWithCommas(parsed));
          onChange(parsed);
        }}
        className={
          className ??
          "w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        }
      />
      {liveValue > 0 && <p className="mt-1 text-xs font-medium text-blue-600">= {formatKoreanWon(liveValue)}</p>}
    </div>
  );
}
