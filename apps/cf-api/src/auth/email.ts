import type { Env } from "../env";
import type { Fetcher } from "../push/message";

const RESEND_URL = "https://api.resend.com/emails";

export type EmailMessage = { to: string; subject: string; text: string };

export type SendEmail = (message: EmailMessage) => Promise<void>;

export function resendSender(env: Env, fetch: Fetcher): SendEmail | null {
  const { RESEND_API_KEY: key, EMAIL_FROM: from } = env;
  if (!key || !from) return null;
  return async ({ to, subject, text }) => {
    const response = await fetch(RESEND_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, text }),
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error(`Resend refused the email with ${response.status}`);
  };
}
