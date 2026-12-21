"use client";

import { useState } from "react";
import { searchAreaOptions } from "@/lib/premium/api";
import type { AreaOption } from "@/lib/premium/area";
import { MAX_PREFERRED_AREAS, type PreferredArea } from "@/lib/premium/types";
import OptionButton from "../ui/OptionButton";

/** 희망 동네(시·구·동) 검색·선택. 여러 곳을 고를 수 있다. */
export default function AreaSearch({ value, onChange }: { value: PreferredArea[]; onChange: (areas: PreferredArea[]) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AreaOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = value.length >= MAX_PREFERRED_AREAS;

  const search = async () => {
    const q = query.trim();
    if (!q || loading) return;
    setLoading(true);
    setError(null);
    try {
      setResults(await searchAreaOptions(q));
    } catch (e) {
      setError(e instanceof Error ? e.message : "동네 검색에 실패했어요.");
      setResults(null);
    } finally {
      setLoading(false);
    }
  };

  const add = ({ label, sido, sggNm, umdNm }: AreaOption) => {
    onChange([...value, { label, sido, sggNm, umdNm }]);
    setResults(null);
    setQuery("");
  };
  const shown = results?.filter((r) => !value.some((v) => v.label === r.label));

  return (
    <div className="space-y-3">
      {value.map((a) => (
        <div key={a.label} className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
          <strong>{a.label}</strong>
          <button type="button" className="text-xs text-slate-500 underline" onClick={() => onChange(value.filter((v) => v.label !== a.label))}>
            빼기
          </button>
        </div>
      ))}
      {!full && (
        <div className="flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-base"
            placeholder="예: 노원구, 다산동, 성남 정자동"
            aria-label="희망 동네 검색"
            maxLength={30}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") search();
            }}
          />
          <button
            type="button"
            onClick={search}
            disabled={!query.trim() || loading}
            className="shrink-0 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white disabled:bg-slate-300"
          >
            {loading ? "검색 중" : "검색"}
          </button>
        </div>
      )}
      {error && <p className="text-xs text-rose-600">{error}</p>}
      {!full && shown && shown.length === 0 && (
        <p className="text-xs text-slate-500">서울·경기·인천에서 찾은 동네가 없어요. 행정동(상계1동)이 아니라 법정동(상계동) 이름으로 찾아보세요.</p>
      )}
      {!full && shown && shown.length > 0 && (
        <div className="space-y-2">
          {shown.map((r) => (
            <OptionButton key={r.label} selected={false} onClick={() => add(r)}>
              <div>
                {r.label}
                {r.umdNm === null && <span className="text-slate-400"> 전체</span>}
              </div>
              <div className="text-xs font-normal text-slate-400">
                {r.bigComplexes > 0 ? `500세대 이상 단지 ${r.bigComplexes.toLocaleString("ko-KR")}곳` : "500세대 이상 단지 없음 — 300세대 이상으로 넓혀 찾아요"}
              </div>
            </OptionButton>
          ))}
        </div>
      )}
    </div>
  );
}
