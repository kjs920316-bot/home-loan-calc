"use client";

import { useState } from "react";
import {
  PROVINCES,
  REGULATED_AREA_EXPLANATION,
  getRegion,
  getRegionsByProvince,
} from "@/lib/regulations";

export default function RegionPicker({
  regionCode,
  onChange,
}: {
  regionCode: string;
  onChange: (code: string) => void;
}) {
  const currentRegion = getRegion(regionCode);
  const [provinceCode, setProvinceCode] = useState(currentRegion.provinceCode);
  const districts = getRegionsByProvince(provinceCode);

  return (
    <div className="space-y-3">
      <label className="block text-sm text-slate-600">
        시/도
        <select
          value={provinceCode}
          onChange={(e) => {
            const nextProvinceCode = e.target.value;
            setProvinceCode(nextProvinceCode);
            const firstDistrict = getRegionsByProvince(nextProvinceCode)[0];
            if (firstDistrict) onChange(firstDistrict.code);
          }}
          className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        >
          {PROVINCES.map((p) => (
            <option key={p.code} value={p.code}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      {districts.length > 1 && (
        <label className="block text-sm text-slate-600">
          시/군/구
          <select
            value={regionCode}
            onChange={(e) => onChange(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          >
            {districts.map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <p className={`text-sm font-semibold ${currentRegion.regulated ? "text-red-600" : "text-blue-600"}`}>
        {currentRegion.name} — {currentRegion.regulated ? "규제지역" : "비규제지역"}
      </p>

      <details className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
        <summary className="cursor-pointer select-none text-slate-600">규제지역이면 뭐가 달라지나요?</summary>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          {REGULATED_AREA_EXPLANATION.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>

      <p className="text-xs text-slate-400">
        동 단위까지는 공식 데이터를 구조화된 형태로 찾지 못해서 시/군/구 단위까지만 제공해요.
        서울 25개구 전역과 경기도 일부 지역(목록에 있는 곳)만 규제지역이고, 나머지는 비규제로
        처리해요.
      </p>
    </div>
  );
}
