// src/lib 의 순수 로직(rtms/geo/premium)은 메인 Next.js 앱과 Functions가 공유하는
// 단일 소스입니다. Cloud Functions 배포 패키지는 functions/ 디렉터리 바깥 파일을
// 포함시키지 않기 때문에, 빌드 시점에 functions/src/lib 로 복사해서 번들에 포함시킵니다.
// functions/src/lib 는 생성물이라 git에 커밋하지 않습니다(.gitignore 참고) — 원본은
// 항상 루트 src/lib 입니다.
import { cpSync, existsSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(__dirname, "..", "..");
const SRC_LIB = join(REPO_ROOT, "src", "lib");
const DEST_LIB = join(__dirname, "..", "src", "lib");
const MODULE_DIRS = ["rtms", "geo", "premium", "academy", "transit", "kapt"];
// premium/report.ts가 src/lib/money.ts(폴더가 아니라 단일 파일)를 참조해서 같이 복사해야 함.
// premium/funding.ts가 무료 계산기와 같은 대출·취득세 로직(calc.ts → regulations.ts, types.ts)을 써서 같이 복사.
const MODULE_FILES = ["money.ts", "calc.ts", "regulations.ts", "repayment.ts", "types.ts"];

if (existsSync(DEST_LIB)) rmSync(DEST_LIB, { recursive: true, force: true });

for (const mod of MODULE_DIRS) {
  cpSync(join(SRC_LIB, mod), join(DEST_LIB, mod), { recursive: true });
}
for (const file of MODULE_FILES) {
  cpSync(join(SRC_LIB, file), join(DEST_LIB, file));
}

console.log(`[copy-shared-lib] ${[...MODULE_DIRS, ...MODULE_FILES].join(", ")} -> functions/src/lib 복사 완료`);
