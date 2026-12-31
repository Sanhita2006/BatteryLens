/**
 * Account emails. With SMTP configured they are sent through it. Without SMTP:
 *  - production: nothing is sent and NOTHING is logged (a logged link is a working credential);
 *  - development: the link is printed to the console so the flow can be tried locally.
 */
import { isProd } from "./prod";

type Kind = "reset" | "verify";
const TEMPLATES: Record<Kind, (name: string, link: string) => { subject: string; text: string }> = {
  reset: (name, link) => ({
    subject: "Reset your BatteryLens password",
    text: `Hi ${name},\n\nUse this link to choose a new BatteryLens password (valid for 30 minutes, single use):\n${link}\n\nIf you did not ask for this, you can ignore this email.`,
  }),
  verify: (name, link) => ({
    subject: "Confirm your BatteryLens email address",
    text: `Hi ${name},\n\nConfirm your email address to finish setting up your BatteryLens account (valid for 24 hours, single use):\n${link}\n\nIf you did not create an account, you can ignore this email.`,
  }),
};

export function smtpTransportOptions(env: NodeJS.ProcessEnv = process.env) {
  return {
    host: (env.SMTP_HOST || "").trim(),
    port: Number(env.SMTP_PORT || 587),
    secure: env.SMTP_SECURE === "true",
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS || "" } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  };
}
export const fromAddress = () => process.env.SMTP_FROM || process.env.SMTP_USER || "BatteryLens <no-reply@localhost>";

async function send(kind: Kind, to: string, name: string, link: string): Promise<"smtp" | "console"> {
  const host = (process.env.SMTP_HOST || "").trim();
  if (!host) {
    if (isProd()) throw new Error("SMTP is not configured; email not sent.");
    console.log(`\n[BatteryLens dev] SMTP is not configured. ${kind} link for ${to}:\n  ${link}\n`);
    return "console";
  }
  const nodemailer = await import("nodemailer");
  const tpl = TEMPLATES[kind](name, link);
  await nodemailer.createTransport(smtpTransportOptions()).sendMail({ from: fromAddress(), to, subject: tpl.subject, text: tpl.text });
  return "smtp";
}

export const sendResetEmail = (to: string, name: string, link: string) => send("reset", to, name, link);
export const sendVerificationEmail = (to: string, name: string, link: string) => send("verify", to, name, link);
