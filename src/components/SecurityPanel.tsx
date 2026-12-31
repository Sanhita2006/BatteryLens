import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Panel, PanelHeader, Field, Notice } from "./ui";
import { api, ApiError } from "../lib/api";

interface Overview {
  emailVerified: boolean;
  verificationEnforced: boolean;
  mfa: { available: boolean; enabled: boolean; recoveryCodesRemaining: number };
  sessions: Array<{ ref: string; createdAt: string; lastSeen: string; userAgent: string; current: boolean }>;
}

const Err = ({ text }: { text: string }) => (text ? <p role="alert" className="rounded-[4px] border border-danger/40 bg-danger/[0.06] px-3 py-2 text-sm text-danger">{text}</p> : null);
const msgOf = (e: unknown) => (e instanceof ApiError ? e.message : "Something went wrong.");

/** Two-factor authentication and signed-in devices. Shown inside My Profile; guests never see it. */
export function SecurityPanel() {
  const [ov, setOv] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [pw, setPw] = useState("");
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [offCode, setOffCode] = useState("");
  const [off, setOff] = useState(false);
  const [info, setInfo] = useState("");

  const load = useCallback(() => { api<Overview>("GET", "/account/security").then(setOv).catch((e) => setError(msgOf(e))); }, []);
  useEffect(load, [load]);

  const run = async (fn: () => Promise<void>) => { setError(""); setInfo(""); try { await fn(); } catch (e) { setError(msgOf(e)); } };
  const start = (e: FormEvent) => { e.preventDefault(); void run(async () => { setSetup(await api("POST", "/account/mfa/setup", { password: pw })); setPw(""); }); };
  const enable = (e: FormEvent) => { e.preventDefault(); void run(async () => { const r = await api<{ recoveryCodes: string[] }>("POST", "/account/mfa/enable", { code }); setCodes(r.recoveryCodes); setSetup(null); setCode(""); load(); }); };
  const disable = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api("POST", "/account/mfa/disable", { password: pw, code: offCode }); setPw(""); setOffCode(""); setOff(false); setInfo("Two-factor authentication is off."); load(); }); };
  const revoke = (ref: string) => void run(async () => { await api("DELETE", `/account/sessions/${ref}`); load(); });
  const revokeOthers = () => void run(async () => { const r = await api<{ revoked: number }>("POST", "/account/sessions/revoke-others", {}); setInfo(`Signed out ${r.revoked} other device${r.revoked === 1 ? "" : "s"}.`); load(); });

  if (!ov) return error ? <Panel className="p-5 sm:p-6"><Err text={error} /></Panel> : null;
  const others = ov.sessions.filter((s) => !s.current).length;

  return (
    <Panel className="p-5 sm:p-6 lg:col-span-2" >
      <PanelHeader eyebrow="Security" title="Two-factor authentication and devices" />
      <div className="space-y-4" data-testid="security-panel">
        <Err text={error} />
        {info && <p role="status" className="text-xs text-neon">{info}</p>}
        {!ov.emailVerified && <Notice tone="warn" title="Email not verified.">Open the link we emailed you to verify {ov.verificationEnforced ? "your address. Until then you cannot sign in again." : "your address."}</Notice>}

        {codes && (
          <Notice title="Save your recovery codes now.">
            <p className="mb-2">Each code works once if you lose your authenticator. They are shown only this time.</p>
            <p className="num grid grid-cols-2 gap-x-6 gap-y-1 text-ink" data-testid="recovery-codes">{codes.map((c) => <span key={c}>{c}</span>)}</p>
            <button type="button" className="btn btn-ghost mt-3 !py-1.5 !text-[13px]" onClick={() => setCodes(null)}>I have saved them</button>
          </Notice>
        )}

        {!ov.mfa.available ? (
          <p className="text-sm text-ink-2">Two-factor authentication is not enabled on this server (the administrator must set APP_SECRET).</p>
        ) : ov.mfa.enabled ? (
          <div>
            <p className="text-sm text-ink-2">Two-factor authentication is <span className="text-neon">on</span>. Recovery codes left: {ov.mfa.recoveryCodesRemaining}.</p>
            {!off ? <button type="button" className="mt-2 text-xs text-ink-3 underline underline-offset-4 hover:text-danger" onClick={() => setOff(true)}>Turn off two-factor authentication…</button> : (
              <form onSubmit={disable} className="mt-3 max-w-md space-y-3">
                <Field label="Password" htmlFor="mfa-off-pw"><input id="mfa-off-pw" type="password" className="field-input" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></Field>
                <Field label="Authenticator or recovery code" htmlFor="mfa-off-code"><input id="mfa-off-code" className="field-input" required value={offCode} onChange={(e) => setOffCode(e.target.value)} autoComplete="one-time-code" /></Field>
                <div className="flex gap-2"><button type="submit" className="btn btn-ghost !border-danger !text-danger">Turn off</button><button type="button" className="btn btn-ghost" onClick={() => setOff(false)}>Cancel</button></div>
              </form>
            )}
          </div>
        ) : setup ? (
          <form onSubmit={enable} className="max-w-md space-y-3">
            <p className="text-sm text-ink-2">Add this key to an authenticator app (Google Authenticator, Authy, 1Password, ...), choosing “time-based”. Then enter the 6-digit code it shows.</p>
            <p className="num break-all rounded-[4px] border border-line bg-bg-2 px-3 py-2 text-ink" data-testid="mfa-secret">{setup.secret}</p>
            <p className="break-all text-[11px] text-ink-3">Or open: <a className="text-neon underline-offset-4 hover:underline" href={setup.otpauthUri}>{setup.otpauthUri.slice(0, 48)}…</a></p>
            <Field label="6-digit code" htmlFor="mfa-code"><input id="mfa-code" inputMode="numeric" pattern="\d{6}" maxLength={6} className="field-input" required value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" /></Field>
            <button type="submit" className="btn btn-primary">Turn on</button>
          </form>
        ) : (
          <form onSubmit={start} className="max-w-md space-y-3">
            <p className="text-sm text-ink-2">Optional. Adds a one-time code from your phone to every sign-in.</p>
            <Field label="Confirm with your password" htmlFor="mfa-pw"><input id="mfa-pw" type="password" className="field-input" required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></Field>
            <button type="submit" className="btn btn-ghost" data-testid="mfa-start">Set up two-factor authentication</button>
          </form>
        )}

        <div className="border-t border-line pt-4">
          <p className="panel-title">Signed-in devices</p>
          <ul className="mt-2 space-y-2 text-sm">
            {ov.sessions.map((s) => (
              <li key={s.ref} className="flex flex-wrap items-center gap-3 text-ink-2">
                <span className="min-w-0 flex-1 break-words">{(s.userAgent || "Unknown device").slice(0, 70)} · last active {new Date(s.lastSeen).toLocaleString()}{s.current && <span className="ml-2 text-neon">this device</span>}</span>
                {!s.current && <button type="button" className="text-xs text-ink-3 underline underline-offset-4 hover:text-danger" onClick={() => revoke(s.ref)}>Sign out</button>}
              </li>
            ))}
          </ul>
          {others > 0 && <button type="button" className="btn btn-ghost mt-3 !py-1.5 !text-[13px]" onClick={revokeOthers}>Sign out all other devices</button>}
        </div>
      </div>
    </Panel>
  );
}
