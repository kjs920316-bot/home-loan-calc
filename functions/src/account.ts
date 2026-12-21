import { createHash, randomBytes } from "node:crypto";
import { getStorage } from "firebase-admin/storage";
import { OAuth2Client } from "google-auth-library";

/**
 * 이용권을 구글 계정에 묶는다(앱 삭제·기기 변경 대비).
 * 이메일·이름은 저장하지 않는다. 구글 계정 고유번호의 해시 → 우리가 만든 임의의 이용권 번호(RevenueCat 고객 번호)만 남긴다.
 * 이용권 번호는 열쇠 역할을 하므로 로그에 남기지 않는다.
 */
const fileOf = (sub: string) => getStorage().bucket().file(`accounts/${createHash("sha256").update(`google:${sub}`).digest("hex")}`);

const google = new OAuth2Client();
/** 구글이 서명한, 이 앱에 발급된 로그인 증명인지 확인하고 계정 고유번호를 돌려준다. 아니면 null */
export async function googleSub(idToken: unknown, clientId: string): Promise<string | null> {
  if (typeof idToken !== "string" || idToken.length > 5000 || !clientId) return null;
  try {
    return (await google.verifyIdToken({ idToken, audience: clientId })).getPayload()?.sub ?? null;
  } catch {
    return null;
  }
}

const read = async (sub: string): Promise<string | null> => {
  try {
    return (await fileOf(sub).download())[0].toString("utf8");
  } catch (e) {
    if ((e as { code?: number }).code === 404) return null;
    throw e;
  }
};

/** 이 계정의 이용권 번호. 처음이면 새로 만든다 */
export async function linkedCustomer(sub: string): Promise<string> {
  const found = await read(sub);
  if (found) return found;
  const fresh = `u_${randomBytes(20).toString("hex")}`;
  try {
    await fileOf(sub).save(fresh, { resumable: false, contentType: "text/plain", preconditionOpts: { ifGenerationMatch: 0 } });
    return fresh;
  } catch (e) {
    // 동시에 두 번 눌렀으면 먼저 만든 번호를 쓴다
    const other = (e as { code?: number }).code === 412 ? await read(sub) : null;
    if (other) return other;
    throw e;
  }
}

/** 연결 기록을 지운다. 다른 계정으로 로그인했으면 지우지 않고 false */
export async function unlinkCustomer(sub: string, customerId: unknown): Promise<boolean> {
  const found = await read(sub);
  if (found === null) return true;
  if (found !== customerId) return false;
  await fileOf(sub).delete({ ignoreNotFound: true });
  return true;
}
