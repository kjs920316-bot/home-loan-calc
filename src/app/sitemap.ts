import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const SITE_URL = "https://home-loan-calc-eosin.vercel.app";
/** 검색에 내보낼 화면만. 미리보기·내 리포트·계정 삭제는 뺀다 */
const PAGES: { path: string; priority: number }[] = [
  { path: "/", priority: 1 },
  { path: "/diagnose", priority: 0.9 },
  { path: "/diagnose-plus", priority: 0.9 },
  { path: "/repayment", priority: 0.8 },
  { path: "/terms", priority: 0.2 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return PAGES.map((p) => ({ url: `${SITE_URL}${p.path}`, changeFrequency: "weekly", priority: p.priority }));
}
