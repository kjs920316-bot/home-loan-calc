"use client";

import { useState } from "react";
import { formatWonWithCommas, parseMoneyInput } from "@/lib/money";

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

  return (
    <input
      type="text"
      inputMode="decimal"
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
      className={className ?? "w-full rounded border border-neutral-300 px-4 py-3 text-sm"}
    />
  );
}
