"use client";

import Link from "next/link";
import { askBeforeLeave } from "@/lib/leaveGuard";

/** 저장하지 않은 리포트가 있으면 나가기 전에 확인창을 띄우는 링크 */
export default function GuardedLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={className} onClick={(e) => askBeforeLeave(href) && e.preventDefault()}>
      {children}
    </Link>
  );
}
