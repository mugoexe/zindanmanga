import { createTransport } from "nodemailer";
import { env } from "@/lib/env";
import { mailHtml } from "@/lib/mail-html";

interface Mail {
  to: string;
  subject: string;
  text: string;
  headers?: Record<string, string>;
}

const transport = env.EMAIL_SMTP_URL
  ? createTransport(env.EMAIL_SMTP_URL)
  : null;

export async function sendMail({
  to,
  subject,
  text,
  headers,
}: Mail): Promise<void> {
  if (transport) {
    await transport.sendMail({
      from: env.EMAIL_FROM,
      to,
      subject,
      text,
      html: mailHtml(subject, text),
      headers,
    });
    return;
  }
  // Buraya yalnızca geliştirmede gelinir (src/lib/env.ts canlıda SMTP ister).
  console.info(`\n[e-posta] ${to}\n${subject}\n\n${text}\n`);
}
