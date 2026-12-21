import { defineSecret } from "firebase-functions/params";
import { createTransport } from "nodemailer";

/**
 * 운영 알림 메일. 시크릿 ALERT_MAIL = {"user":"네이버 메일 주소","pass":"애플리케이션 비밀번호"} (사용자가 직접 등록:
 * scripts/set-alert-mail.ps1). 본인 주소에서 본인 주소로 보낸다. 주소는 코드에 적지 않는다.
 */
/** 시크릿 ALERT_MAIL을 등록한 뒤 true로 바꾸고 배포한다. 등록 전에 선언하면 모든 함수 배포가 막힌다. */
export const MAIL_READY: boolean = false;
const alertMail = MAIL_READY ? defineSecret("ALERT_MAIL") : null;
/** 함수 옵션 secrets에 펼쳐 넣는다 */
export const mailSecrets = alertMail ? [alertMail] : [];

export async function sendAlertMail(subject: string, text: string): Promise<void> {
  if (!alertMail) throw new Error("메일 계정 등록 전");
  const { user, pass } = JSON.parse(alertMail.value()) as { user: string; pass: string };
  const transport = createTransport({
    host: "smtp.naver.com",
    port: 465,
    secure: true,
    auth: { user, pass },
    // 리포트 응답을 오래 붙잡지 않도록 짧게
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 8000,
  });
  try {
    await transport.sendMail({ from: user, to: user, subject: `[매매진단 운영] ${subject}`, text });
  } finally {
    transport.close();
  }
}
