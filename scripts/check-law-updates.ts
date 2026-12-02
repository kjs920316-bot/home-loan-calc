/**
 * 법제처 Open API로 지방세법(취득세) + 은행업감독규정(LTV/DSR) 조문을 다시 조회해서,
 * 코드에 반영된 마지막 스냅샷과 다른지 확인하는 스크립트입니다.
 * 실행: npx tsx scripts/check-law-updates.ts
 * (.env.local 의 LAW_OPEN_API_OC 값이 필요합니다.)
 */
import fs from "node:fs";
import path from "node:path";

const OC = process.env.LAW_OPEN_API_OC;

type Jomun = { [key: string]: unknown };

function requireOC(): string {
  if (!OC) {
    throw new Error(".env.local 에 LAW_OPEN_API_OC 를 설정해주세요 (open.law.go.kr 에서 발급받은 값)");
  }
  return OC;
}

async function fetchLawArticles(mst: string): Promise<Jomun[]> {
  const url = `https://www.law.go.kr/DRF/lawService.do?OC=${requireOC()}&target=law&MST=${mst}&type=JSON`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`법제처 API 호출 실패(law): ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { 법령: { 조문: { 조문단위: Jomun[] } } };
  return data.법령.조문.조문단위;
}

async function fetchAdmRulTables(id: string): Promise<Jomun[]> {
  const url = `https://www.law.go.kr/DRF/lawService.do?OC=${requireOC()}&target=admrul&ID=${id}&type=JSON`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`법제처 API 호출 실패(admrul): ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { AdmRulService: { 별표: { 별표단위: Jomun[] } } };
  return data.AdmRulService.별표.별표단위;
}

async function fetchLawAttachments(mst: string): Promise<Jomun[]> {
  const url = `https://www.law.go.kr/DRF/lawService.do?OC=${requireOC()}&target=law&MST=${mst}&type=JSON`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`법제처 API 호출 실패(law, 별표): ${res.status} ${res.statusText}`);
  const data = (await res.json()) as { 법령: { 별표: { 별표단위: Jomun[] } } };
  return data.법령.별표.별표단위;
}

function loadSnapshot(fileName: string): Jomun {
  const filePath = path.join(process.cwd(), "data", "law-snapshots", fileName);
  const raw = fs.readFileSync(filePath, "utf-8");
  const parsed = JSON.parse(raw);
  return Array.isArray(parsed) ? parsed[0] : parsed;
}

type Check = {
  label: string;
  snapshotFile: string;
  fetchLive: () => Promise<Jomun | undefined>;
};

const CHECKS: Check[] = [
  {
    label: "지방세법 제11조(부동산 취득의 세율)",
    snapshotFile: "jibangsebeop_jo11.json",
    fetchLive: async () => {
      const articles = await fetchLawArticles("282559");
      return articles.find((j) => j["조문번호"] === "11" && !j["조문가지번호"]);
    },
  },
  {
    label: "지방세법 제13조의2(법인의 주택 취득 등 중과)",
    snapshotFile: "jibangsebeop_jo13-2.json",
    fetchLive: async () => {
      const articles = await fetchLawArticles("282559");
      return articles.find((j) => j["조문번호"] === "13" && j["조문가지번호"] === "2");
    },
  },
  {
    label: "은행업감독규정 별표6(주택 관련 담보대출 등에 대한 리스크관리기준 — LTV/DSR)",
    snapshotFile: "eunhaengeopgamdokgyujeong_byeoppyo6.json",
    fetchLive: async () => {
      const tables = await fetchAdmRulTables("2100000285624");
      return tables.find((t) => t["별표번호"] === "0006");
    },
  },
  {
    label: "지방세특례제한법 제36조의3(생애최초 주택 구입에 대한 취득세 감면)",
    snapshotFile: "jibangsetukryejehanbeop_jo36-3.json",
    fetchLive: async () => {
      const articles = await fetchLawArticles("286607");
      return articles.find((j) => j["조문번호"] === "36" && j["조문가지번호"] === "3");
    },
  },
  {
    label: "공인중개사법 시행규칙 별표1(주택 중개보수 상한요율)",
    snapshotFile: "gonginjunggaesabeop_byeoppyo1.json",
    fetchLive: async () => {
      const tables = await fetchLawAttachments("288753");
      return tables.find((t) => t["별표번호"] === "0001" && String(t["별표제목"] ?? "").includes("중개보수"));
    },
  },
];

async function main() {
  let changed = false;

  for (const check of CHECKS) {
    let live: Jomun | undefined;
    try {
      live = await check.fetchLive();
    } catch (err) {
      console.error(`[확인불가] ${check.label} — API 호출 실패: ${(err as Error).message}`);
      changed = true;
      continue;
    }

    const snapshot = loadSnapshot(check.snapshotFile);

    if (!live) {
      console.error(`[확인불가] ${check.label} 을(를) 법제처 응답에서 찾지 못했습니다.`);
      changed = true;
      continue;
    }

    if (JSON.stringify(live) === JSON.stringify(snapshot)) {
      console.log(`[변경없음] ${check.label}`);
    } else {
      console.warn(
        `[변경감지] ${check.label} — 코드(regulations.ts)의 세율/LTV/DSR 로직을 다시 확인해주세요.\n` +
          `  스냅샷 파일: data/law-snapshots/${check.snapshotFile}`
      );
      changed = true;
    }
  }

  if (changed) {
    console.log("\n변경이 감지되었습니다. src/lib/regulations.ts 를 사람이 직접 재검토해야 합니다.");
    process.exit(1);
  } else {
    console.log("\n모든 조문/별표가 마지막 확인 시점과 동일합니다.");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
