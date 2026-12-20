import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Capacitor 네이티브 Android 프로젝트 — 여기 안에 Next.js 빌드 산출물이 통째로
    // 복사돼 들어가는데(android/app/build/...), 위 "build/**"는 최상위 build/만
    // 잡아서 이 중첩된 경로는 안 걸러짐.
    "android/**",
    // Firebase Functions는 별도 package.json/tsconfig를 가진 독립 서브프로젝트라
    // 루트 Next.js용 eslint 설정 대상이 아님.
    "functions/**",
  ]),
]);

export default eslintConfig;
