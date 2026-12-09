import nodemailer from "nodemailer";
import { env } from "../config/env.js";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailProvider {
  sendEmail(message: EmailMessage): Promise<void>;
}

class ConsoleEmailProvider implements EmailProvider {
  async sendEmail(message: EmailMessage): Promise<void> {
    console.log(
      `\n[EMAIL DEV] To: ${message.to}\nSubject: ${message.subject}\nBody: ${message.text}\n`,
    );
  }
}

class SmtpEmailProvider implements EmailProvider {
  private transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpPort === 465,
    auth:
      env.smtpUser && env.smtpPass
        ? { user: env.smtpUser, pass: env.smtpPass }
        : undefined,
  });

  async sendEmail(message: EmailMessage): Promise<void> {
    if (!env.smtpHost || !env.smtpUser) {
      throw new Error("SMTP email credentials are not configured");
    }
    await this.transporter.sendMail({
      from: env.smtpFrom,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  }
}

export function getEmailProvider(): EmailProvider {
  if (env.emailProvider === "smtp") return new SmtpEmailProvider();
  return new ConsoleEmailProvider();
}
