"use client";

import { useState } from "react";
import { searchStations } from "@/lib/premium/api";
import type { StationOption } from "@/lib/transit/kakaoLocal";
import type { WorkplaceStation } from "@/lib/premium/types";
import OptionButton from "../ui/OptionButton";

/** 회사에서 가장 가까운 역 검색·선택. 검색 버튼(또는 엔터)을 눌렀을 때만 조회한다. */
export default function StationSearch({
  value,
  onChange,
}: {
  value: WorkplaceStation | null;
  onChange: (station: WorkplaceStation | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StationOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    const q = query.trim();
    if (!q || loading) return;
    setLoading(true);
    setError(null);
    try {
      setResults(await searchStations(q));
    } catch (e) {
      setError(e instanceof Error ? e.message : "역 검색에 실패했어요.");
      setResults(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      {value && (
        <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm">
          <span>
            선택한 역: <strong>{value.name}</strong>
          </span>
          <button type="button" className="text-xs text-slate-500 underline" onClick={() => onChange(null)}>
            다시 고르기
          </button>
        </div>
      )}
      {!value && (
        <>
          <div className="flex gap-2">
            <input
              className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-base"
              placeholder="예: 강남, 판교, 여의도"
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
          {error && <p className="text-xs text-rose-600">{error}</p>}
          {results && results.length === 0 && (
            <p className="text-xs text-slate-500">서울·경기·인천에서 찾은 역이 없어요. 역 이름만 넣어보세요.</p>
          )}
          {results && results.length > 0 && (
            <div className="space-y-2">
              {results.map((s) => (
                <OptionButton key={s.name} selected={false} onClick={() => onChange({ name: s.name, lat: s.lat, lng: s.lng })}>
                  <div>{s.name}</div>
                  <div className="text-xs font-normal text-slate-400">{s.address}</div>
                </OptionButton>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
