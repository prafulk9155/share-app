import { getEnv } from "@/lib/config/env";
import { singleton } from "@/lib/global";
import { logger } from "@/lib/logger";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface Mailer {
  send(message: MailMessage): Promise<void>;
}

/** Development transport: prints the email to the server log. */
class ConsoleMailer implements Mailer {
  async send(message: MailMessage): Promise<void> {
    if (getEnv().NODE_ENV === "production") {
      // Never leak one-time links into production logs.
      logger.warn({ subject: message.subject }, "MAIL_PROVIDER=console in production — email not sent");
      return;
    }
    logger.info({ to: message.to, subject: message.subject, body: message.text }, "email (console transport)");
  }
}

class SmtpMailer implements Mailer {
  private transport: Promise<import("nodemailer").Transporter> | null = null;

  async send(message: MailMessage): Promise<void> {
    const env = getEnv();
    this.transport ??= import("nodemailer").then((nodemailer) => nodemailer.createTransport(env.SMTP_URL!));
    const transport = await this.transport;
    await transport.sendMail({ from: env.MAIL_FROM, ...message });
  }
}

export function getMailer(): Mailer {
  return singleton<Mailer>("mailer", () => (getEnv().MAIL_PROVIDER === "smtp" ? new SmtpMailer() : new ConsoleMailer()));
}
