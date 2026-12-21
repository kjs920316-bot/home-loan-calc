"use client";

const INPUT =
  "pointer-events-none absolute inset-x-0 top-0 h-8 w-full appearance-none bg-transparent " +
  "[&::-webkit-slider-runnable-track]:bg-transparent [&::-moz-range-track]:bg-transparent " +
  "[&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:h-7 [&::-webkit-slider-thumb]:w-7 [&::-webkit-slider-thumb]:cursor-grab " +
  "[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 " +
  "[&::-webkit-slider-thumb]:border-blue-600 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow " +
  "[&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:rounded-full " +
  "[&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-blue-600 [&::-moz-range-thumb]:bg-white";

function Stepper({ name, text, onStep, canDown, canUp }: { name: string; text: string; onStep: (d: 1 | -1) => void; canDown: boolean; canUp: boolean }) {
  const btn = "h-9 w-9 shrink-0 rounded-lg border border-slate-300 bg-white text-lg leading-none text-slate-700 disabled:opacity-30";
  return (
    <div>
      <div className="mb-1 text-center text-xs text-slate-400">{name}</div>
      <div className="flex items-center justify-between gap-1">
        <button type="button" aria-label={`${name} 1 줄이기`} disabled={!canDown} onClick={() => onStep(-1)} className={btn}>
          −
        </button>
        <span className="text-center text-sm font-semibold whitespace-nowrap text-slate-800">{text}</span>
        <button type="button" aria-label={`${name} 1 늘리기`} disabled={!canUp} onClick={() => onStep(1)} className={btn}>
          +
        </button>
      </div>
    </div>
  );
}

/** 손잡이 두 개로 "어디부터 어디까지"를 1단위로 고르는 슬라이더. 손가락으로 1칸 맞추기 어려워 −/+ 버튼을 같이 둔다 */
export default function RangeSlider({
  min = 0,
  max,
  low,
  high,
  minGap = 0,
  onChange,
  valueText,
  label,
  endLabels,
}: {
  min?: number;
  max: number;
  low: number;
  high: number;
  /** 두 손잡이 사이 최소 칸 수 */
  minGap?: number;
  onChange: (low: number, high: number) => void;
  /** 값 이름 */
  valueText: (i: number) => string;
  label: string;
  endLabels: [string, string];
}) {
  // 손잡이(28px) 중심은 양 끝에서 14px 안쪽까지만 간다 → 색칠 막대도 같은 자리에 맞춘다
  const at = (i: number) => `calc(14px + (100% - 28px) * ${(i - min) / (max - min)})`;
  // 두 손잡이가 오른쪽에서 겹치면 왼쪽 손잡이가 위에 있어야 다시 끌 수 있다
  const lowOnTop = low > (min + max) / 2;
  return (
    <div>
      <div className="relative h-8">
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-slate-200" />
        <div
          className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-blue-500"
          style={{ left: at(low), width: `calc((100% - 28px) * ${(high - low) / (max - min)})` }}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={low}
          aria-label={`${label} 시작`}
          aria-valuetext={valueText(low)}
          onChange={(e) => onChange(Math.min(Number(e.target.value), high - minGap), high)}
          className={`${INPUT} ${lowOnTop ? "z-20" : "z-10"}`}
        />
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={high}
          aria-label={`${label} 끝`}
          aria-valuetext={valueText(high)}
          onChange={(e) => onChange(low, Math.max(Number(e.target.value), low + minGap))}
          className={`${INPUT} ${lowOnTop ? "z-10" : "z-20"}`}
        />
      </div>
      <div className="flex justify-between text-xs text-slate-400">
        <span>{endLabels[0]}</span>
        <span>{endLabels[1]}</span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-4">
        <Stepper name="최소" text={valueText(low)} canDown={low > min} canUp={low < high - minGap} onStep={(d) => onChange(low + d, high)} />
        <Stepper name="최대" text={valueText(high)} canDown={high > low + minGap} canUp={high < max} onStep={(d) => onChange(low, high + d)} />
      </div>
    </div>
  );
}
