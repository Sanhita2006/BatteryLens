import { SecurityPanel } from "../components/SecurityPanel";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { BookMarked, Car, Download, FileText, History, LogOut, Pencil, Play, Trash2, User as UserIcon } from "lucide-react";
import { Chip, Field, Notice, PageHero, Panel, PanelHeader } from "../components/ui";
import { useAuth } from "../hooks/useAuth";
import {
  api, ApiError, type AnalysisFull, type AnalysisSummary, type Listing, type Report, type User, type Vehicle,
} from "../lib/api";

export type AccountSection = "profile" | "garage" | "history" | "reports" | "listings";
export const SECTIONS: Array<{ id: AccountSection; label: string; icon: typeof UserIcon }> = [
  { id: "profile", label: "My Profile", icon: UserIcon },
  { id: "garage", label: "My EV Garage", icon: Car },
  { id: "history", label: "My Battery History", icon: History },
  { id: "reports", label: "My Reports", icon: FileText },
  { id: "listings", label: "Saved EV Listings", icon: BookMarked },
];

export interface AccountHandlers {
  useVehicle: (v: Vehicle) => void;
  openAnalysis: (a: AnalysisFull) => void;
  openListing: (l: Listing) => void;
}

const fmtDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const fmtSize = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Loads a list from the API and handles the 401 case (session ended) the same way everywhere. */
function useList<T>(path: string, key: string) {
  const { expire } = useAuth();
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      const r = await api<Record<string, T[]>>("GET", path);
      setItems(r[key]);
      setError("");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return expire();
      setError(e instanceof ApiError ? e.message : "Could not load.");
      setItems([]);
    }
  }, [path, key, expire]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { items, error, reload, setError };
}

function useAct() {
  const { expire } = useAuth();
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<void>) => {
    setError("");
    try {
      await fn();
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) expire();
      else setError(e instanceof ApiError ? e.message : "Something went wrong.");
      return false;
    }
  };
  return { error, run, setError };
}

const Empty = ({ children }: { children: ReactNode }) => (
  <p className="rounded-[4px] border border-dashed border-line-strong px-4 py-8 text-center text-sm text-ink-3">{children}</p>
);
const Err = ({ text }: { text: string }) => (text ? <p role="alert" className="mb-3 rounded-[4px] border border-danger/40 bg-danger/[0.06] px-3 py-2 text-sm text-danger">{text}</p> : null);

/** Two-step delete: first click arms the button, second confirms. */
function DeleteButton({ onConfirm, label }: { onConfirm: () => void; label: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3500);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" aria-label={`Delete ${label}`} onClick={() => (armed ? onConfirm() : setArmed(true))} className={`btn btn-ghost !px-2.5 !py-1.5 !text-[13px] ${armed ? "!border-danger !text-danger" : ""}`}>
      <Trash2 className="h-3.5 w-3.5" />
      {armed ? "Confirm?" : <span className="sr-only sm:not-sr-only">Delete</span>}
    </button>
  );
}

/* ================= Profile ================= */
function ProfileSection({ onNavigate }: { onNavigate: (t: string) => void }) {
  const { user, setUser, logout } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [msg, setMsg] = useState("");
  const [profPw, setProfPw] = useState("");
  const prof = useAct();
  const [cur, setCur] = useState(""); const [next, setNext] = useState(""); const [next2, setNext2] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const pw = useAct();
  const [delPw, setDelPw] = useState("");
  const [delOpen, setDelOpen] = useState(false);
  const del = useAct();
  const chats = useAct();
  const [chatMsg, setChatMsg] = useState("");

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setMsg("");
    await prof.run(async () => {
      const r = await api<{ user: User }>("PATCH", "/account/profile", { name, email, ...(email !== user?.email ? { currentPassword: profPw } : {}) });
      setUser(r.user);
      setMsg(email !== user?.email ? "Profile saved. Check your inbox to verify the new address." : "Profile saved.");
      setProfPw("");
    });
  };
  const changePw = async (e: FormEvent) => {
    e.preventDefault();
    setPwMsg("");
    if (next !== next2) return pw.setError("New passwords do not match.");
    const ok = await pw.run(async () => {
      await api("POST", "/account/password", { currentPassword: cur, newPassword: next });
      setPwMsg("Password changed. Other devices were signed out.");
    });
    if (ok) { setCur(""); setNext(""); setNext2(""); }
  };
  const deleteChats = async () => {
    const ok = await chats.run(async () => {
      const r = await api<{ deleted: number }>("DELETE", "/chats");
      setChatMsg(r.deleted ? `Deleted ${r.deleted} saved assistant chat${r.deleted === 1 ? "" : "s"}.` : "You have no saved assistant chats.");
    });
    if (!ok) setChatMsg("");
  };
  const deleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await del.run(async () => {
      await api("DELETE", "/account", { password: delPw });
    });
    if (ok) { await logout().catch(() => {}); onNavigate("estimator"); }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <SecurityPanel />
      <Panel className="p-5 sm:p-6">
        <PanelHeader icon={<UserIcon className="h-4 w-4" />} eyebrow="Account" title="Profile" />
        <form onSubmit={saveProfile} className="space-y-4">
          <Err text={prof.error} />
          <Field label="Full name" htmlFor="p-name"><input id="p-name" className="field-input" value={name} maxLength={80} required onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Email" htmlFor="p-email"><input id="p-email" type="email" className="field-input" value={email} required onChange={(e) => setEmail(e.target.value)} /></Field>
          {email !== user?.email && <Field label="Current password" htmlFor="p-pw" hint="Required to change your email address."><input id="p-pw" type="password" autoComplete="current-password" className="field-input" value={profPw} required onChange={(e) => setProfPw(e.target.value)} /></Field>}
          <p className="text-[11px] text-ink-3">Member since {user ? new Date(user.createdAt).toLocaleDateString(undefined, { dateStyle: "long" }) : ""}</p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="btn btn-primary" data-testid="save-profile">Save profile</button>
            {msg && <span role="status" className="text-xs text-neon">{msg}</span>}
          </div>
        </form>
      </Panel>

      <Panel className="p-5 sm:p-6">
        <PanelHeader eyebrow="Security" title="Change password" />
        <form onSubmit={changePw} className="space-y-4">
          <Err text={pw.error} />
          <Field label="Current password" htmlFor="pw-cur"><input id="pw-cur" type="password" autoComplete="current-password" className="field-input" value={cur} required onChange={(e) => setCur(e.target.value)} /></Field>
          <Field label="New password" htmlFor="pw-new" hint="At least 10 characters, with a letter and a number."><input id="pw-new" type="password" autoComplete="new-password" className="field-input" value={next} required onChange={(e) => setNext(e.target.value)} /></Field>
          <Field label="Confirm new password" htmlFor="pw-new2"><input id="pw-new2" type="password" autoComplete="new-password" className="field-input" value={next2} required onChange={(e) => setNext2(e.target.value)} /></Field>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="btn btn-primary">Change password</button>
            {pwMsg && <span role="status" className="text-xs text-neon">{pwMsg}</span>}
          </div>
        </form>
      </Panel>

      <Panel className="p-5 sm:p-6 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="panel-title">Session</p>
            <p className="mt-1 text-sm text-ink-2">Signing out keeps all your saved data. Guests keep full access to every tool.</p>
          </div>
          <button type="button" className="btn btn-ghost" onClick={() => void logout().then(() => onNavigate("estimator"))}><LogOut className="h-4 w-4" />Sign out</button>
        </div>
        <div className="mt-5 border-t border-line pt-4" data-testid="chat-privacy">
          <p className="panel-title">AI Assistant chats</p>
          <p className="mt-1 text-sm text-ink-2">While you are signed in, your questions and the assistant's answers are saved to your account. Guest chats are never saved.</p>
          <Err text={chats.error} />
          <div className="mt-2 flex items-center gap-3">
            <button type="button" className="btn btn-ghost" onClick={() => void deleteChats()} data-testid="delete-chats">Delete my saved assistant chats</button>
            {chatMsg && <span role="status" className="text-xs text-neon">{chatMsg}</span>}
          </div>
        </div>
        <div className="mt-5 border-t border-line pt-4">
          {!delOpen ? (
            <button type="button" className="text-xs text-ink-3 underline underline-offset-4 hover:text-danger" onClick={() => setDelOpen(true)}>Delete my account…</button>
          ) : (
            <form onSubmit={deleteAccount} className="max-w-md space-y-3">
              <Notice tone="warn" title="This cannot be undone.">Your garage, history, reports and saved listings are deleted permanently.</Notice>
              <Err text={del.error} />
              <Field label="Confirm with your password" htmlFor="del-pw"><input id="del-pw" type="password" className="field-input" value={delPw} required onChange={(e) => setDelPw(e.target.value)} /></Field>
              <div className="flex gap-2">
                <button type="submit" className="btn btn-ghost !border-danger !text-danger">Delete account</button>
                <button type="button" className="btn btn-ghost" onClick={() => setDelOpen(false)}>Cancel</button>
              </div>
            </form>
          )}
        </div>
      </Panel>
    </div>
  );
}

/* ================= Garage ================= */
const blankVehicle = { name: "", model: "", year: String(new Date().getFullYear() - 2), batteryKwh: "", chemistry: "", odometerKm: "", notes: "" };

function GarageSection({ h, onNavigate }: { h: AccountHandlers; onNavigate: (t: string) => void }) {
  const { items, error, reload } = useList<Vehicle>("/garage", "vehicles");
  const [form, setForm] = useState(blankVehicle);
  const [editId, setEditId] = useState<number | null>(null);
  const act = useAct();
  const set = (k: keyof typeof blankVehicle) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = {
      name: form.name, model: form.model, year: Number(form.year), batteryKwh: Number(form.batteryKwh),
      chemistry: form.chemistry || null, odometerKm: form.odometerKm === "" ? null : Number(form.odometerKm), notes: form.notes,
    };
    const ok = await act.run(async () => {
      await (editId ? api("PUT", `/garage/${editId}`, body) : api("POST", "/garage", body));
    });
    if (ok) { setForm(blankVehicle); setEditId(null); void reload(); }
  };
  const edit = (v: Vehicle) => {
    setEditId(v.id);
    setForm({ name: v.name, model: v.model, year: String(v.year), batteryKwh: String(v.batteryKwh), chemistry: v.chemistry ?? "", odometerKm: v.odometerKm == null ? "" : String(v.odometerKm), notes: v.notes });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <Panel className="h-fit p-5">
        <PanelHeader icon={<Car className="h-4 w-4" />} eyebrow={editId ? "Editing" : "New vehicle"} title={editId ? "Edit vehicle" : "Add a vehicle"} />
        <form onSubmit={submit} className="space-y-3" data-testid="vehicle-form">
          <Err text={act.error} />
          <Field label="Nickname" htmlFor="v-name"><input id="v-name" className="field-input" required maxLength={80} placeholder="Daily commuter" value={form.name} onChange={set("name")} /></Field>
          <Field label="Make & model" htmlFor="v-model"><input id="v-model" className="field-input" required maxLength={80} placeholder="Tata Nexon EV" value={form.model} onChange={set("model")} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Model year" htmlFor="v-year"><input id="v-year" type="number" className="field-input" required min={1990} max={new Date().getFullYear() + 1} value={form.year} onChange={set("year")} /></Field>
            <Field label="Battery (kWh)" htmlFor="v-kwh"><input id="v-kwh" type="number" step="0.1" className="field-input" required min={15} max={200} value={form.batteryKwh} onChange={set("batteryKwh")} /></Field>
          </div>
          <Field label="Chemistry (optional)" htmlFor="v-chem">
            <select id="v-chem" className="field-input" value={form.chemistry} onChange={set("chemistry")}>
              <option value="">Not sure</option><option value="NMC">NMC</option><option value="NCA/LCO">NCA/LCO</option><option value="LFP">LFP</option>
            </select>
          </Field>
          <Field label="Odometer, km (optional)" htmlFor="v-odo"><input id="v-odo" type="number" className="field-input" min={0} max={500000} value={form.odometerKm} onChange={set("odometerKm")} /></Field>
          <Field label="Notes (optional)" htmlFor="v-notes"><input id="v-notes" className="field-input" maxLength={1000} value={form.notes} onChange={set("notes")} /></Field>
          <div className="flex gap-2">
            <button type="submit" className="btn btn-primary flex-1" data-testid="save-vehicle">{editId ? "Save changes" : "Save vehicle"}</button>
            {editId && <button type="button" className="btn btn-ghost" onClick={() => { setEditId(null); setForm(blankVehicle); }}>Cancel</button>}
          </div>
        </form>
      </Panel>

      <div className="space-y-4">
        <Err text={error} />
        {items === null ? <p className="text-sm text-ink-3">Loading…</p> : items.length === 0 ? (
          <Empty>Your garage is empty. Add a vehicle to prefill the estimator in one click.</Empty>
        ) : items.map((v) => (
          <Panel key={v.id} className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3" data-testid="vehicle-row">
              <div className="min-w-0">
                <p className="truncate font-display text-xl font-semibold uppercase tracking-wide text-ink">{v.name}</p>
                <p className="text-sm text-ink-2">{v.model}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Chip>{v.year}</Chip><Chip tone="neon">{v.batteryKwh} kWh</Chip>{v.chemistry && <Chip>{v.chemistry}</Chip>}{v.odometerKm != null && <Chip>{v.odometerKm.toLocaleString()} km</Chip>}
                </div>
                {v.notes && <p className="mt-2 text-xs text-ink-3">{v.notes}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="btn btn-primary !py-1.5 !text-[13px]" onClick={() => { h.useVehicle(v); onNavigate("estimator"); }}><Play className="h-3.5 w-3.5" />Use in estimator</button>
                <button type="button" className="btn btn-ghost !px-2.5 !py-1.5 !text-[13px]" aria-label={`Edit ${v.name}`} onClick={() => edit(v)}><Pencil className="h-3.5 w-3.5" /><span className="sr-only sm:not-sr-only">Edit</span></button>
                <DeleteButton label={v.name} onConfirm={() => void act.run(() => api("DELETE", `/garage/${v.id}`).then(() => {})).then(reload)} />
              </div>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}

/* ================= History ================= */
function HistorySection({ h, onNavigate }: { h: AccountHandlers; onNavigate: (t: string) => void }) {
  const { items, error, reload } = useList<AnalysisSummary>("/analyses", "analyses");
  const vehicles = useList<Vehicle>("/garage", "vehicles").items ?? [];
  const act = useAct();
  const open = async (id: number) => {
    await act.run(async () => {
      const r = await api<{ analysis: AnalysisFull }>("GET", `/analyses/${id}`);
      h.openAnalysis(r.analysis);
      onNavigate("estimator");
    });
  };
  return (
    <div className="space-y-4">
      <Err text={error || act.error} />
      {items === null ? <p className="text-sm text-ink-3">Loading…</p> : items.length === 0 ? (
        <Empty>No saved analyses yet. Run an estimate and choose “Save analysis” in the Buyer report panel.</Empty>
      ) : items.map((a) => (
        <Panel key={a.id} className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4" data-testid="analysis-row">
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-semibold uppercase tracking-wide text-ink">{a.title}</p>
              <p className="text-xs text-ink-3">{fmtDate(a.createdAt)}{a.vehicleId ? ` · ${vehicles.find((v) => v.id === a.vehicleId)?.name ?? "vehicle"}` : ""}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Chip tone="neon">SoH {a.sohPct.toFixed(1)}% ({a.sohLowPct.toFixed(0)}–{a.sohHighPct.toFixed(0)})</Chip>
                <Chip>Range {Math.round(a.rangeKm)} km ({Math.round(a.rangeLowKm)}–{Math.round(a.rangeHighKm)})</Chip>
                {a.dashboardClaimedKm != null && <Chip>Dash claim {Math.round(a.dashboardClaimedKm)} km</Chip>}
              </div>
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn btn-primary !py-1.5 !text-[13px]" onClick={() => void open(a.id)}><Play className="h-3.5 w-3.5" />Reopen</button>
              <DeleteButton label={a.title} onConfirm={() => void act.run(() => api("DELETE", `/analyses/${a.id}`).then(() => {})).then(reload)} />
            </div>
          </div>
        </Panel>
      ))}
    </div>
  );
}

/* ================= Reports ================= */
function ReportsSection() {
  const { items, error, reload } = useList<Report>("/reports", "reports");
  const act = useAct();
  return (
    <div className="space-y-4">
      <Err text={error || act.error} />
      {items === null ? <p className="text-sm text-ink-3">Loading…</p> : items.length === 0 ? (
        <Empty>No saved reports yet. Choose “Save PDF” in the Buyer report panel to keep a copy here.</Empty>
      ) : items.map((r) => (
        <Panel key={r.id} className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-4" data-testid="report-row">
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-semibold uppercase tracking-wide text-ink">{r.title}</p>
              <p className="text-xs text-ink-3">{fmtDate(r.createdAt)} · PDF · {fmtSize(r.sizeBytes)}</p>
            </div>
            <div className="flex gap-2">
              <a className="btn btn-primary !py-1.5 !text-[13px]" href={`/api/reports/${r.id}/download`} download={r.filename} data-testid="report-download"><Download className="h-3.5 w-3.5" />Download</a>
              <DeleteButton label={r.title} onConfirm={() => void act.run(() => api("DELETE", `/reports/${r.id}`).then(() => {})).then(reload)} />
            </div>
          </div>
        </Panel>
      ))}
    </div>
  );
}

/* ================= Listings ================= */
const blankListing = { title: "", url: "", price: "", notes: "", listingText: "" };

function ListingsSection({ h, onNavigate }: { h: AccountHandlers; onNavigate: (t: string) => void }) {
  const { items, error, reload } = useList<Listing>("/listings", "listings");
  const [form, setForm] = useState(blankListing);
  const [editId, setEditId] = useState<number | null>(null);
  const act = useAct();
  const set = (k: keyof typeof blankListing) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await act.run(async () => {
      await (editId ? api("PUT", `/listings/${editId}`, form) : api("POST", "/listings", form));
    });
    if (ok) { setForm(blankListing); setEditId(null); void reload(); }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <Panel className="h-fit p-5">
        <PanelHeader icon={<BookMarked className="h-4 w-4" />} eyebrow={editId ? "Editing" : "New listing"} title={editId ? "Edit listing" : "Save a listing"} />
        <form onSubmit={submit} className="space-y-3" data-testid="listing-form">
          <Err text={act.error} />
          <Field label="Title" htmlFor="l-title"><input id="l-title" className="field-input" required maxLength={120} value={form.title} onChange={set("title")} /></Field>
          <Field label="Link (optional)" htmlFor="l-url"><input id="l-url" className="field-input" placeholder="https://…" value={form.url} onChange={set("url")} /></Field>
          <Field label="Asking price (optional)" htmlFor="l-price"><input id="l-price" className="field-input" maxLength={40} value={form.price} onChange={set("price")} /></Field>
          <Field label="Listing text (optional)" htmlFor="l-text"><textarea id="l-text" rows={4} className="field-input" value={form.listingText} onChange={set("listingText")} /></Field>
          <Field label="Notes (optional)" htmlFor="l-notes"><input id="l-notes" className="field-input" maxLength={2000} value={form.notes} onChange={set("notes")} /></Field>
          <div className="flex gap-2">
            <button type="submit" className="btn btn-primary flex-1">{editId ? "Save changes" : "Save listing"}</button>
            {editId && <button type="button" className="btn btn-ghost" onClick={() => { setEditId(null); setForm(blankListing); }}>Cancel</button>}
          </div>
        </form>
      </Panel>
      <div className="space-y-4">
        <Err text={error} />
        {items === null ? <p className="text-sm text-ink-3">Loading…</p> : items.length === 0 ? (
          <Empty>No saved listings yet. Paste a listing in the estimator’s import panel and save it, or add one here.</Empty>
        ) : items.map((l) => (
          <Panel key={l.id} className="p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3" data-testid="listing-row">
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-semibold uppercase tracking-wide text-ink">{l.title}</p>
                <p className="text-xs text-ink-3">{fmtDate(l.createdAt)}{l.price ? ` · ${l.price}` : ""}</p>
                {l.url && <a href={l.url} target="_blank" rel="noopener noreferrer" className="mt-1 block break-all text-xs text-neon underline-offset-4 hover:underline">{l.url}</a>}
                {l.notes && <p className="mt-2 text-xs text-ink-2">{l.notes}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {l.listingText && <button type="button" className="btn btn-primary !py-1.5 !text-[13px]" onClick={() => { h.openListing(l); onNavigate("estimator"); }}><Play className="h-3.5 w-3.5" />Load in estimator</button>}
                <button type="button" className="btn btn-ghost !px-2.5 !py-1.5 !text-[13px]" aria-label={`Edit ${l.title}`} onClick={() => { setEditId(l.id); setForm({ title: l.title, url: l.url, price: l.price, notes: l.notes, listingText: l.listingText }); }}><Pencil className="h-3.5 w-3.5" /><span className="sr-only sm:not-sr-only">Edit</span></button>
                <DeleteButton label={l.title} onConfirm={() => void act.run(() => api("DELETE", `/listings/${l.id}`).then(() => {})).then(reload)} />
              </div>
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}

/* ================= Page ================= */
export default function AccountPage({ section, onNavigate, handlers }: { section: AccountSection; onNavigate: (t: string) => void; handlers: AccountHandlers }) {
  const { status, user } = useAuth();

  if (status === "loading") return <main id="main" className="mx-auto max-w-[1440px] px-4 py-24 text-sm text-ink-3 sm:px-6">Loading your account…</main>;

  if (!user) {
    return (
      <main id="main" className="mx-auto w-full max-w-[560px] px-4 pb-20 pt-16" data-testid="account-guest">
        <p className="eyebrow mb-3">Optional account</p>
        <h1 className="font-display text-4xl font-bold uppercase leading-[0.95] tracking-wide text-ink sm:text-5xl">Your account</h1>
        <Panel ticks className="mt-7 space-y-4 p-6">
          {status === "unavailable" ? (
            <Notice tone="warn" title="Accounts unavailable here.">This page is running without the BatteryLens server, so there is no account service to talk to. The estimator, validation and methodology pages work normally.</Notice>
          ) : (
            <p className="text-sm leading-relaxed text-ink-2">Sign in to keep your EV garage, battery history, PDF reports and saved listings. Everything else on BatteryLens works without an account.</p>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn btn-primary" onClick={() => onNavigate("login")}>Sign in</button>
            <button type="button" className="btn btn-ghost" onClick={() => onNavigate("signup")}>Create account</button>
            <button type="button" className="btn btn-ghost" onClick={() => onNavigate("estimator")}>Back to dashboard</button>
          </div>
        </Panel>
      </main>
    );
  }

  return (
    <main id="main">
      <PageHero eyebrow={`Signed in as ${user.email}`} title={`Hello, ${user.name.split(" ")[0]}`}>
        Your saved vehicles, battery results and PDF reports. The dashboard stays one click away.
      </PageHero>
      <div className="mx-auto max-w-[1440px] px-4 pb-6 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center gap-2" role="tablist" aria-label="Account sections" data-testid="account-tabs">
          {SECTIONS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" role="tab" aria-selected={section === id} onClick={() => onNavigate(`account/${id}`)} className={`btn !py-2 !text-[13px] ${section === id ? "btn-primary" : "btn-ghost"}`}>
              <Icon className="h-3.5 w-3.5" />{label}
            </button>
          ))}
          <button type="button" onClick={() => onNavigate("estimator")} className="btn btn-ghost !py-2 !text-[13px] sm:ml-auto">← Back to dashboard</button>
        </div>
        <div key={section} className="page-in">
          {section === "profile" && <ProfileSection onNavigate={onNavigate} />}
          {section === "garage" && <GarageSection h={handlers} onNavigate={onNavigate} />}
          {section === "history" && <HistorySection h={handlers} onNavigate={onNavigate} />}
          {section === "reports" && <ReportsSection />}
          {section === "listings" && <ListingsSection h={handlers} onNavigate={onNavigate} />}
        </div>
      </div>
    </main>
  );
}
