import 'dotenv/config';
import nodemailer from 'nodemailer';

let transporter;

/** True only when SMTP credentials have been supplied by the operator. */
export function isMailerConfigured() {
  return Boolean(process.env.SMTP_USER && process.env.SMTP_PASS && (process.env.EMAIL_FROM || process.env.SMTP_USER));
}

/** Lazily build one pooled SMTP transport for transactional and campaign email. */
export function getMailer() {
  if (!isMailerConfigured()) return null;
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      pool: true,
      maxConnections: 3,
      maxMessages: 50,
      connectionTimeout: 15000,
      greetingTimeout: 10000,
      socketTimeout: 30000
    });
  }
  return transporter;
}
