"use client";

import { useRef } from "react";
import { useRouter } from "next/navigation";

/** 앱에는 주소창이 없어서, 출시 전 결제 시험은 제목을 7번 눌러 플러스 화면으로 들어간다. 정식 메뉴를 달 때 지울 것. */
export default function HomeTitle() {
  const router = useRouter();
  const taps = useRef<number[]>([]);
  return (
    <h1
      className="mb-1 text-xl font-bold text-[#10182c]"
      onClick={() => {
        const now = Date.now();
        taps.current = [...taps.current.filter((t) => now - t < 4000), now];
        if (taps.current.length >= 7) router.push("/diagnose-plus");
      }}
    >
      부동산 매매진단
    </h1>
  );
}
