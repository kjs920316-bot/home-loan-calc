import { randomBytes } from "node:crypto";
import { getStorage } from "firebase-admin/storage";
import { PaidLog, REOPEN_HOURS } from "./paymentRules";

/** paid/<해시>/<시각> 빈 파일 하나 = 리포트 1번 만듦 */
export const storagePaidLog: PaidLog = {
  async count(key) {
    const [files] = await getStorage().bucket().getFiles({ prefix: `paid/${key}/` });
    // 처음 산 시각부터 센다(다시 볼 때마다 기간이 늘어나지 않게)
    const times = files.map((f) => Number(f.name.split("/")[2].split("-")[0])).sort((a, b) => a - b);
    return times.length > 0 && Date.now() - times[0] < REOPEN_HOURS * 3600_000 ? times.length : 0;
  },
  async add(key) {
    await getStorage()
      .bucket()
      .file(`paid/${key}/${Date.now()}-${randomBytes(3).toString("hex")}`)
      .save("", { resumable: false, contentType: "text/plain" });
  },
};
