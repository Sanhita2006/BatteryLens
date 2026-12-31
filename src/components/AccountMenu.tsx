import { useEffect, useRef, useState } from "react";
import { BookMarked, Car, ChevronDown, FileText, History, LogOut, User as UserIcon } from "lucide-react";
import { useAuth } from "../hooks/useAuth";

export const ACCOUNT_LINKS: Array<{ path: string; label: string; icon: typeof UserIcon }> = [
  { path: "account/profile", label: "My Profile", icon: UserIcon },
  { path: "account/garage", label: "My EV Garage", icon: Car },
  { path: "account/history", label: "My Battery History", icon: History },
  { path: "account/reports", label: "My Reports", icon: FileText },
  { path: "account/listings", label: "Saved EV Listings", icon: BookMarked },
];

/** Header slot: "Sign in" for guests, an account dropdown once signed in. Guests lose nothing by ignoring it. */
export function AccountMenu({ onGo, className = "" }: { onGo: (path: string) => void; className?: string }) {
  const { status, user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (status === "loading") return <span className={`inline-block h-[38px] w-[42px] ${className}`} aria-hidden="true" />;

  if (!user) {
    return (
      <button type="button" onClick={() => onGo("login")} className={`btn btn-ghost ${className}`} data-testid="signin-btn" aria-label="Sign in">
        <UserIcon className="h-4 w-4" />
        <span className="hidden xl:inline">Sign in</span>
      </button>
    );
  }

  const first = user.name.split(" ")[0];
  return (
    <div ref={box} className={`relative ${className}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" className="btn btn-ghost" data-testid="account-btn" aria-label="Account menu">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-neon/20 text-[11px] font-bold text-neon">{user.name.trim().charAt(0).toUpperCase()}</span>
        <span className="hidden max-w-[9ch] truncate xl:inline">{first}</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="menu" className="panel absolute right-0 top-[calc(100%+8px)] z-50 w-64 overflow-hidden border border-line-strong bg-bg-2 p-1.5 shadow-2xl fade-swap">
          <div className="border-b border-line px-3 py-2.5">
            <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
            <p className="truncate text-xs text-ink-3">{user.email}</p>
          </div>
          {ACCOUNT_LINKS.map(({ path, label, icon: Icon }) => (
            <button key={path} role="menuitem" type="button" onClick={() => { setOpen(false); onGo(path); }} className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm text-ink-2 transition-colors hover:bg-neon/[0.07] hover:text-neon">
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
          <button role="menuitem" type="button" data-testid="signout-btn" onClick={() => { setOpen(false); void logout().then(() => onGo("estimator")); }} className="mt-1 flex w-full items-center gap-3 border-t border-line px-3 py-2 text-left text-sm text-ink-2 transition-colors hover:bg-danger/10 hover:text-danger">
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/** The same links inside the mobile menu. */
export function MobileAccountLinks({ onGo }: { onGo: (path: string) => void }) {
  const { status, user, logout } = useAuth();
  if (status === "loading") return null;
  const row = "flex w-full items-center gap-3 border-l-2 border-transparent px-3 py-2.5 text-left text-sm text-ink-2 transition-colors hover:border-neon/50 hover:text-ink";
  return (
    <div className="mt-3 border-t border-line pt-3" data-testid="mobile-account">
      {!user ? (
        <>
          <button type="button" className={row} onClick={() => onGo("login")}><UserIcon className="h-4 w-4" />Sign in</button>
          <button type="button" className={row} onClick={() => onGo("signup")}><UserIcon className="h-4 w-4" />Create account</button>
        </>
      ) : (
        <>
          <p className="px-3 pb-1 text-xs text-ink-3">Signed in as {user.email}</p>
          {ACCOUNT_LINKS.map(({ path, label, icon: Icon }) => (
            <button key={path} type="button" className={row} onClick={() => onGo(path)}><Icon className="h-4 w-4" />{label}</button>
          ))}
          <button type="button" className={`${row} hover:!text-danger`} onClick={() => void logout().then(() => onGo("estimator"))}><LogOut className="h-4 w-4" />Sign out</button>
        </>
      )}
    </div>
  );
}
