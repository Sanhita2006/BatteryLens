// `npm run check:smtp` verifies the SMTP connection and login with YOUR settings (no email is sent).
// `npm run check:smtp -- you@example.com` also sends one real test email to that address.
// It never prints the password.
import "../server/env";
import { fromAddress, smtpTransportOptions } from "../server/mailer";

const opts = smtpTransportOptions();
if (!opts.host) {
  console.error("SMTP_HOST is not set. Set SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS and SMTP_FROM in .env.local (see README, 'Password-reset email').");
  process.exit(2);
}
if (!!opts.auth?.user !== !!process.env.SMTP_PASS) {
  console.error("SMTP_USER and SMTP_PASS must be set together.");
  process.exit(2);
}
console.log(`Connecting to ${opts.host}:${opts.port} (${opts.secure ? "implicit TLS" : "STARTTLS if offered"}), ${opts.auth ? `login as ${opts.auth.user}` : "no login"} ...`);
const nodemailer = await import("nodemailer");
const t = nodemailer.createTransport(opts);
try {
  await t.verify();
  console.log("SMTP connection and authentication OK.");
} catch (e) {
  console.error(`SMTP verification FAILED: ${(e as Error).message.slice(0, 300)}`);
  process.exit(1);
}
const to = process.argv[2];
if (to) {
  try {
    const info = await t.sendMail({ from: fromAddress(), to, subject: "BatteryLens SMTP test", text: "This is a test message from `npm run check:smtp`. SMTP delivery works." });
    console.log(`Test email accepted by the server for ${to} (message id ${info.messageId}). Check the inbox (and spam) to confirm delivery.`);
  } catch (e) {
    console.error(`Sending FAILED: ${(e as Error).message.slice(0, 300)}`);
    process.exit(1);
  }
}
