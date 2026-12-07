import "server-only";

import nodemailer from "nodemailer";

import { isProductionRuntime, type MailConfig } from "@/lib/auth-config";

/**
 * Account emails (password reset, address verification). Never awaited by the caller and never throws, so the
 * response time and status are the same whether or not the account exists (no user enumeration).
 * Without SMTP: development prints the link to the server console; production sends nothing.
 */
export function deliverAuthEmail(mail: MailConfig, message: { to: string; subject: string; text: string; link: string }): void {
  if (mail.smtp) {
    const transport = nodemailer.createTransport({
      host: mail.smtp.host,
      port: mail.smtp.port,
      secure: mail.smtp.port === 465,
      auth: mail.smtp.user ? { user: mail.smtp.user, pass: mail.smtp.password } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
    transport
      .sendMail({ from: mail.smtp.from, to: message.to, subject: message.subject, text: message.text })
      .catch(() => console.error(`[auth] "${message.subject}" email could not be sent (SMTP error).`));
    return;
  }
  if (!isProductionRuntime()) {
    console.info(`\n[auth] DEV ONLY - SMTP is not configured, so the email was not sent.\n[auth] ${message.subject}: ${message.link}\n`);
    return;
  }
  console.warn(`[auth] "${message.subject}" requested, but SMTP is not configured: nothing was sent.`);
}