import { computePageCount } from "../src/lib/rtms/client";

let failures = 0;

function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`[${ok ? "OK" : "FAIL"}] ${label} -> actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);
  if (!ok) failures++;
}

check("totalCount 157, numOfRows 100 -> 2페이지", computePageCount(157, 100), 2);
check("totalCount 100, numOfRows 100 -> 1페이지 (딱 맞아떨어짐)", computePageCount(100, 100), 1);
check("totalCount 1, numOfRows 100 -> 1페이지", computePageCount(1, 100), 1);
check("totalCount 0, numOfRows 100 -> 1페이지 (0건이어도 최소 1페이지는 호출)", computePageCount(0, 100), 1);
check("totalCount 250, numOfRows 100 -> 3페이지", computePageCount(250, 100), 3);
check("numOfRows 0 -> 0페이지 (비정상 입력 방어)", computePageCount(100, 0), 0);

console.log(`\n총 ${failures === 0 ? "전부 통과" : failures + "개 실패"}`);
process.exit(failures === 0 ? 0 : 1);
