import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../env';

const transporterCache = new Map<string, Transporter>();

function transporterFor(url: string): Transporter {
  let transporter = transporterCache.get(url);
  if (!transporter) {
    transporter = nodemailer.createTransport(url);
    transporterCache.set(url, transporter);
  }
  return transporter;
}

const MICROSOFT_DOMAIN_PREFIXES = ['outlook.', 'hotmail.', 'live.', 'msn.'];

function isMicrosoftRecipient(to: string): boolean {
  const domain = to.split('@')[1]?.toLowerCase() ?? '';
  return MICROSOFT_DOMAIN_PREFIXES.some((prefix) => domain.startsWith(prefix));
}

export type Mail = { to: string; subject: string; text: string; html: string };

export async function sendMail(mail: Mail): Promise<void> {
  if (env.MAIL_TRANSPORT !== 'smtp' || !env.SMTP_URL) {
    console.log(`\n[mail:console] to=${mail.to}\nsubject=${mail.subject}\n${mail.text}\n`);
    return;
  }
  const url =
    env.MAIL_RELAY_SMTP_URL && isMicrosoftRecipient(mail.to)
      ? env.MAIL_RELAY_SMTP_URL
      : env.SMTP_URL;
  await transporterFor(url).sendMail({
    from: env.MAIL_FROM,
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
}
