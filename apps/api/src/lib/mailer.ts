import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../env';

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (env.MAIL_TRANSPORT !== 'smtp' || !env.SMTP_URL) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport(env.SMTP_URL);
  }
  return transporter;
}

export type Mail = { to: string; subject: string; text: string; html: string };

export async function sendMail(mail: Mail): Promise<void> {
  const transport = getTransporter();
  if (!transport) {
    console.log(`\n[mail:console] to=${mail.to}\nsubject=${mail.subject}\n${mail.text}\n`);
    return;
  }
  await transport.sendMail({
    from: env.MAIL_FROM,
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
}
