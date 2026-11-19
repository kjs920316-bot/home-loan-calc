import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // 전부 클라이언트 컴포넌트뿐이라 정적 export로 빌드합니다 — Vercel도 이 정적 결과물을
  // 그대로 서빙하고, Capacitor(안드로이드 앱)도 같은 결과물을 번들로 넣습니다.
  output: "export",
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
