import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Check, Eye, EyeOff, X } from "lucide-react";
import { Field, Notice, Panel } from "../components/ui";
import { useAuth } from "../hooks/useAuth";
import { api, ApiError } from "../lib/api";

function AuthShell({ eyebrow, title, intro, children, footer }: { eyebrow: string; title: string; intro?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <main id="main" className="mx-auto w-full max-w-[460px] px-4 pb-16 pt-12 sm:pt-16">
      <p className="eyebrow mb-3 flex items-center gap-2">
        <span className="pulse-dot h-1.5 w-1.5 rounded-full bg-neon" />
        {eyebrow}
      </p>
      <h1 className="font-display text-4xl font-bold uppercase leading-[0.95] tracking-wide text-ink sm:text-5xl">{title}</h1>
      {intro && <p className="mt-3 text-sm leading-relaxed text-ink-2">{intro}</p>}
      <Panel ticks className="mt-7 p-5 sm:p-6" tilt={false}>
        {children}
      </Panel>
      {footer && <div className="mt-5 text-sm text-ink-2">{footer}</div>}
    </main>
  );
}

const linkCls = "text-neon underline-offset-4 hover:underline";

function PasswordInput({ id, value, onChange, autoComplete, invalid }: { id: string; value: string; onChange: (v: string) => void; autoComplete: string; invalid?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input id={id} name={id} type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required aria-invalid={invalid || undefined} className="field-input !pr-11" />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-ink-3 hover:text-neon">
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

/** Live checklist that mirrors the server's password rules. The server remains the authority. */
function PasswordRules({ password }: { password: string }) {
  const rules = [
    { ok: password.length >= 10, label: "At least 10 characters" },
    { ok: /[A-Za-z]/.test(password), label: "A letter" },
    { ok: /[0-9]/.test(password), label: "A number" },
  ];
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px]" aria-label="Password requirements">
      {rules.map((r) => (
        <li key={r.label} className={`flex items-center gap-1 ${r.ok ? "text-neon" : "text-ink-3"}`}>
          {r.ok ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
          {r.label}
        </li>
      ))}
    </ul>
  );
}

function FormError({ error }: { error: string }) {
  if (!error) return null;
  return (
    <p role="alert" data-testid="form-error" className="mb-4 rounded-[4px] border border-danger/40 bg-danger/[0.06] px-3 py-2 text-sm text-danger">
      {error}
    </p>
  );
}

function Submit({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <button type="submit" disabled={busy} className="btn btn-primary mt-2 w-full" data-magnetic>
      {busy && <span className="spinner" />}
      {children}
      {!busy && <ArrowRight className="h-4 w-4" />}
    </button>
  );
}

export function LoginPage({ onNavigate }: { onNavigate: (t: string) => void }) {
  const { login, completeMfa, status } = useAuth();
  const [mfaToken, setMfaToken] = useState("");
  const [code, setCode] = useState("");
  const [unverified, setUnverified] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mfaToken) {
        await completeMfa(mfaToken, code);
        onNavigate("estimator");
      } else {
        const r = await login(email, password);
        if (r.mfaToken) setMfaToken(r.mfaToken);
        else onNavigate("estimator");
      }
    } catch (err) {
      if (err instanceof ApiError && (err.message.includes("expired") || err.message.includes("Too many wrong"))) { setMfaToken(""); setCode(""); }
      setUnverified(err instanceof ApiError && err.message.startsWith("Please verify your email"));
      setError(err instanceof ApiError ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Optional account"
      title="Sign in"
      intro="Sign in to save analyses, reports and vehicles. You can use every BatteryLens tool without an account."
      footer={
        <>
          New here?{" "}
          <button type="button" className={linkCls} onClick={() => onNavigate("signup")}>Create an account</button>
          <span className="mx-2 text-ink-3">·</span>
          <button type="button" className={linkCls} onClick={() => onNavigate("estimator")}>Continue as guest</button>
        </>
      }
    >
      {status === "unavailable" && <div className="mb-4"><Notice tone="warn" title="Accounts unavailable here.">This page is running without the BatteryLens server, so sign-in cannot work. Everything else still works as a guest.</Notice></div>}
      <form onSubmit={submit} noValidate={false} className="space-y-4">
        <FormError error={error} />
        {unverified && <ResendVerification email={email} />}
        {mfaToken ? (
          <Field label="Authenticator code or recovery code" htmlFor="mfa-code" hint="Enter the 6-digit code from your authenticator app, or one of your recovery codes.">
            <input id="mfa-code" name="mfa-code" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" required autoFocus className="field-input" />
          </Field>
        ) : (
          <>
            <Field label="Email" htmlFor="email">
              <input id="email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required className="field-input" />
            </Field>
            <Field label="Password" htmlFor="password">
              <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="current-password" />
            </Field>
            <div className="text-right text-xs">
              <button type="button" className={linkCls} onClick={() => onNavigate("forgot")}>Forgot password?</button>
            </div>
          </>
        )}
        <Submit busy={busy}>{busy ? "Signing in…" : mfaToken ? "Verify" : "Sign In"}</Submit>
      </form>
    </AuthShell>
  );
}

export function SignupPage({ onNavigate }: { onNavigate: (t: string) => void }) {
  const { register, status } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState("");
  const mismatch = confirm.length > 0 && confirm !== password;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const r = await register(name, email, password, confirm);
      if (r.verifyMessage) setVerifyMsg(r.verifyMessage);
      else onNavigate("account/garage");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the account.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Optional account"
      title="Create account"
      intro="Keep your EV garage, battery history and PDF reports in one place. Nothing about the estimator changes if you skip this."
      footer={
        <>
          Already have an account?{" "}
          <button type="button" className={linkCls} onClick={() => onNavigate("login")}>Sign in</button>
          <span className="mx-2 text-ink-3">·</span>
          <button type="button" className={linkCls} onClick={() => onNavigate("estimator")}>Continue as guest</button>
        </>
      }
    >
      {status === "unavailable" && <div className="mb-4"><Notice tone="warn" title="Accounts unavailable here.">This page is running without the BatteryLens server, so sign-up cannot work. Everything else still works as a guest.</Notice></div>}
      {verifyMsg ? (
        <div className="space-y-3" data-testid="verify-sent"><Notice title="Verify your email.">{verifyMsg}</Notice><button type="button" className="btn btn-primary w-full" onClick={() => onNavigate("login")}>Go to sign in</button></div>
      ) : (
      <form onSubmit={submit} className="space-y-4">
        <FormError error={error} />
        <Field label="Full name" htmlFor="name">
          <input id="name" name="name" type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={80} className="field-input" />
        </Field>
        <Field label="Email" htmlFor="email">
          <input id="email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required className="field-input" />
        </Field>
        <div>
          <Field label="Password" htmlFor="password">
            <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" />
          </Field>
          <PasswordRules password={password} />
        </div>
        <div>
          <Field label="Confirm password" htmlFor="confirm">
            <PasswordInput id="confirm" value={confirm} onChange={setConfirm} autoComplete="new-password" invalid={mismatch} />
          </Field>
          {mismatch && <p className="mt-1 text-[11px] text-danger">Passwords do not match.</p>}
        </div>
        <Submit busy={busy}>{busy ? "Creating…" : "Create Account"}</Submit>
      </form>
      )}
    </AuthShell>
  );
}

export function ForgotPage({ onNavigate }: { onNavigate: (t: string) => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ message: string; devLink?: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const r = await api<{ message: string; devResetLink?: string }>("POST", "/auth/forgot", { email });
      setDone({ message: r.message, devLink: r.devResetLink });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send the reset link.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Password reset"
      title="Forgot password"
      intro="Enter your account email. If it matches an account, we send a link that works for 30 minutes."
      footer={<button type="button" className={linkCls} onClick={() => onNavigate("login")}>Back to sign in</button>}
    >
      {done ? (
        <div className="space-y-3" data-testid="forgot-done">
          <Notice title="Check your inbox.">{done.message}</Notice>
          {done.devLink && (
            <p className="break-all text-xs text-ink-2">
              Development mode link: <a className={linkCls} href={done.devLink}>{done.devLink}</a>
            </p>
          )}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <FormError error={error} />
          <Field label="Email" htmlFor="email">
            <input id="email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required className="field-input" />
          </Field>
          <Submit busy={busy}>{busy ? "Sending…" : "Send reset link"}</Submit>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPage({ token, onNavigate }: { token: string; onNavigate: (t: string) => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const mismatch = confirm.length > 0 && confirm !== password;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (password !== confirm) return setError("Passwords do not match.");
    setBusy(true);
    try {
      await api("POST", "/auth/reset", { token, password });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reset the password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell eyebrow="Password reset" title="New password" footer={<button type="button" className={linkCls} onClick={() => onNavigate("login")}>Back to sign in</button>}>
      {done ? (
        <div className="space-y-4" data-testid="reset-done">
          <Notice title="Password updated.">You were signed out everywhere. Sign in with your new password.</Notice>
          <button type="button" className="btn btn-primary w-full" onClick={() => onNavigate("login")}>Go to sign in</button>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <FormError error={error} />
          <div>
            <Field label="New password" htmlFor="password">
              <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" />
            </Field>
            <PasswordRules password={password} />
          </div>
          <div>
            <Field label="Confirm new password" htmlFor="confirm">
              <PasswordInput id="confirm" value={confirm} onChange={setConfirm} autoComplete="new-password" invalid={mismatch} />
            </Field>
            {mismatch && <p className="mt-1 text-[11px] text-danger">Passwords do not match.</p>}
          </div>
          <Submit busy={busy}>{busy ? "Saving…" : "Set new password"}</Submit>
        </form>
      )}
    </AuthShell>
  );
}

function ResendVerification({ email }: { email: string }) {
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    setErr("");
    try { await api("POST", "/auth/resend-verification", { email }); setSent(true); } catch (e) { setErr(e instanceof ApiError ? e.message : "Could not send."); }
  };
  return (
    <div className="mb-4 text-xs text-ink-2" data-testid="resend-verification">
      {sent ? "If that account needs verification, a new link has been sent." : <button type="button" className={linkCls} onClick={go}>Send a new verification link</button>}
      {err && <span className="ml-2 text-danger">{err}</span>}
    </div>
  );
}

export function VerifyPage({ token, onNavigate }: { token: string; onNavigate: (t: string) => void }) {
  const [state, setState] = useState<"working" | "ok" | "bad">("working");
  const called = useRef(false);
  useEffect(() => {
    if (called.current) return; // a verification link is single use: never fire twice (e.g. React StrictMode)
    called.current = true;
    api("POST", "/auth/verify", { token }).then(() => setState("ok")).catch(() => setState("bad"));
  }, [token]);
  return (
    <AuthShell eyebrow="Email verification" title="Verify email" footer={<button type="button" className={linkCls} onClick={() => onNavigate("login")}>Back to sign in</button>}>
      {state === "working" && <p className="text-sm text-ink-2">Checking your link…</p>}
      {state === "ok" && <div className="space-y-4" data-testid="verify-done"><Notice title="Email verified.">You can now sign in.</Notice><button type="button" className="btn btn-primary w-full" onClick={() => onNavigate("login")}>Go to sign in</button></div>}
      {state === "bad" && <div data-testid="verify-bad"><Notice tone="warn" title="Link not valid.">This verification link is invalid, already used or expired. Sign in and request a new one.</Notice></div>}
    </AuthShell>
  );
}
