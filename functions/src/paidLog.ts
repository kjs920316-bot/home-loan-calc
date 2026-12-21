import { randomBytes } from "node:crypto";
import { getStorage } from "firebase-admin/storage";
import { PaidLog, REOPEN_HOURS } from "./paymentRules";

const madeAt = (name: string) => Number(name.split("/")[2].split("-")[0]);

/** paid/<해시>/<시각> 파일 하나 = 리포트 1번 만듦. 첫 파일에는 고른 단지 번호만 들어 있다(이용자 입력값·통근시간 없음) */
export const storagePaidLog: PaidLog = {
  async get(key) {
    const [files] = await getStorage().bucket().getFiles({ prefix: `paid/${key}/` });
    // 처음 산 시각부터 센다(다시 볼 때 기간이 늘어나지 않게)
    files.sort((a, b) => madeAt(a.name) - madeAt(b.name));
    if (files.length === 0 || Date.now() - madeAt(files[0].name) >= REOPEN_HOURS * 3600_000) return { count: 0, picks: [] };
    const picks = await files[0]
      .download()
      .then(([b]) => JSON.parse(b.toString("utf8")) as string[])
      .catch(() => []); // 못 읽으면 처음부터 다시 고른다
    return { count: files.length, picks };
  },
  async add(key, picks) {
    await getStorage()
      .bucket()
      .file(`paid/${key}/${Date.now()}-${randomBytes(3).toString("hex")}`)
      .save(JSON.stringify(picks), { resumable: false, contentType: "application/json" });
  },
};

/** 다시 볼 수 있는 시간이 지난 기록을 지운다(매일 새벽) */
export async function deleteOldPaidLogs(now = Date.now()): Promise<number> {
  const [files] = await getStorage().bucket().getFiles({ prefix: "paid/" });
  const old = files.filter((f) => now - madeAt(f.name) >= 2 * REOPEN_HOURS * 3600_000);
  for (let i = 0; i < old.length; i += 20) await Promise.all(old.slice(i, i + 20).map((f) => f.delete({ ignoreNotFound: true })));
  return old.length;
}
