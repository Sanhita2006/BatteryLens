import { createContext, useContext, useEffect, useState } from "react";
import { BookmarkPlus, Car, Check, FileDown } from "lucide-react";
import type { EstimatorState } from "../hooks/useEstimator";
import { useAuth } from "../hooks/useAuth";
import { api, ApiError, type AnalysisFull, type Listing, type Vehicle } from "../lib/api";
import type { BuyerInputs, OptionalFeatureKey } from "../lib/batteryEngine";
import { Panel } from "./ui";

/** Which garage vehicle the estimator is currently "using" (so saved analyses can link to it). */
export const VehicleContext = createContext<{ vehicleId: number | null; setVehicleId: (id: number | null) => void; go: (path: string) => void }>({
  vehicleId: null,
  setVehicleId: () => {},
  go: () => {},
});

/* ---------- loaders: they only call the estimator's existing setters. The prediction engine is untouched. ---------- */

export function applyVehicle(s: EstimatorState, v: Vehicle) {
  const next: BuyerInputs = { ...s.inputs };
  const known = { ...s.knownMask };
  next.rated_capacity_kwh = Math.min(200, Math.max(15, v.batteryKwh));
  next.vehicle_age_years = Math.min(20, Math.max(0.5, new Date().getFullYear() - v.year));
  known.vehicle_age_years = true;
  if (v.chemistry === "NCA/LCO" || v.chemistry === "NMC" || v.chemistry === "LFP") next.chemistry = v.chemistry;
  if (v.odometerKm != null) {
    next.odometer_km = Math.min(500000, v.odometerKm);
    known.odometer_km = true;
  }
  s.setInputs(next);
  s.setKnownMask(known);
}

export function applyAnalysis(s: EstimatorState, a: AnalysisFull) {
  s.setInputs(a.inputs as BuyerInputs);
  s.setKnownMask({ ...s.knownMask, ...(a.known as Record<OptionalFeatureKey, boolean>) });
  s.setConditions(a.conditions);
}

export function applyListing(s: EstimatorState, l: Listing) {
  s.setListingText(l.listingText || l.title);
  s.setImportOpen(true);
}

function useGuard() {
  const { expire } = useAuth();
  return (e: unknown, fallback: string) => {
    if (e instanceof ApiError && e.status === 401) {
      expire();
      return "Your session ended. Please sign in again.";
    }
    return e instanceof ApiError ? e.message : fallback;
  };
}

/* ---------- garage picker (top of the estimator sidebar, signed-in only) ---------- */

export function GaragePicker({ s }: { s: EstimatorState }) {
  const { user } = useAuth();
  const { vehicleId, setVehicleId, go } = useContext(VehicleContext);
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [error, setError] = useState("");
  const guard = useGuard();

  const load = async () => {
    try {
      setVehicles((await api<{ vehicles: Vehicle[] }>("GET", "/garage")).vehicles);
    } catch (e) {
      setError(guard(e, "Could not load your garage."));
    }
  };
  useEffect(() => {
    if (user) void load();
    else setVehicles(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);
  if (!user) return null;

  return (
    <Panel className="p-5">
      <p className="eyebrow mb-2 flex items-center gap-2"><Car className="h-3.5 w-3.5 text-neon" />My EV Garage</p>
      {error && <p className="text-xs text-danger">{error}</p>}
      {vehicles && vehicles.length > 0 ? (
        <>
          <label htmlFor="garage-pick" className="sr-only">Prefill from a saved vehicle</label>
          <div className="field-wrap">
            <select
              id="garage-pick"
              className="field-input"
              value={vehicleId ?? ""}
              onChange={(e) => {
                const id = e.target.value ? Number(e.target.value) : null;
                setVehicleId(id);
                const v = vehicles.find((x) => x.id === id);
                if (v) applyVehicle(s, v);
              }}
            >
              <option value="">Prefill from a saved vehicle…</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.name} · {v.year} · {v.batteryKwh} kWh</option>
              ))}
            </select>
          </div>
          <p className="mt-2 text-[11px] leading-snug text-ink-3">Fills age, battery capacity, chemistry and odometer (if saved). Everything stays editable.</p>
        </>
      ) : (
        vehicles && (
          <p className="text-xs leading-relaxed text-ink-2">
            No saved vehicles yet.{" "}
            <button type="button" onClick={() => go("account/garage")} className="text-neon underline-offset-4 hover:underline">Add one to your garage</button> to prefill this form in one click.
          </p>
        )
      )}
    </Panel>
  );
}

/* ---------- save analysis / save PDF (inside the Buyer report panel, signed-in only) ---------- */

export function SaveActions({ s }: { s: EstimatorState }) {
  const { user } = useAuth();
  const { vehicleId, go } = useContext(VehicleContext);
  const [busy, setBusy] = useState<"" | "analysis" | "pdf">("");
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string; link?: string } | null>(null);
  const [last, setLast] = useState<{ id: number; key: string } | null>(null);
  const guard = useGuard();
  if (!user) return null;

  const stateKey = JSON.stringify([s.inputs, s.knownMask, s.conditions]);
  const ev = s.evaluation;
  const title = `${s.presetName || "Custom EV"} · ${Math.round(ev.sohPointPct)}% SoH`;

  const saveAnalysis = async (): Promise<number | null> => {
    const r = await api<{ analysis: { id: number } }>("POST", "/analyses", {
      title,
      vehicleId,
      inputs: s.inputs,
      known: s.knownMask,
      conditions: s.conditions,
      result: {
        sohPointPct: ev.sohPointPct, sohLowPct: ev.sohLowPct, sohHighPct: ev.sohHighPct,
        rangePointKm: ev.rangePointKm, rangeLowKm: ev.rangeLowKm, rangeHighKm: ev.rangeHighKm,
        dashboardClaimedKm: ev.dashboardClaimedKm ?? null,
      },
      shap: {
        base: ev.shapBasePct,
        contributions: ev.shapContributions.slice(0, 8).map(({ feature, label, valueDisplay, shapPct }) => ({ feature, label, valueDisplay, shapPct })),
      },
      narrativeSource: s.geminiNarrative ? s.narrativeSource : "template",
    });
    setLast({ id: r.analysis.id, key: stateKey });
    return r.analysis.id;
  };

  const onAnalysis = async () => {
    setBusy("analysis");
    setMsg(null);
    try {
      await saveAnalysis();
      setMsg({ tone: "ok", text: "Saved to My Battery History.", link: "account/history" });
    } catch (e) {
      setMsg({ tone: "err", text: guard(e, "Could not save the analysis.") });
    } finally {
      setBusy("");
    }
  };

  const onPdf = async () => {
    setBusy("pdf");
    setMsg(null);
    try {
      const analysisId = last && last.key === stateKey ? last.id : null;
      await api("POST", "/reports", { title: `${title} report`, analysisId, pdf: s.getPdfBase64() });
      setMsg({ tone: "ok", text: "PDF saved to My Reports.", link: "account/reports" });
    } catch (e) {
      setMsg({ tone: "err", text: guard(e, "Could not save the PDF.") });
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-[4px] border border-line bg-bg-2/60 px-3 py-2.5" data-testid="save-actions">
      <span className="eyebrow mr-1">Save to my account</span>
      <button type="button" onClick={onAnalysis} disabled={busy !== ""} className="btn btn-ghost !py-1.5 !text-[13px]" data-testid="save-analysis">
        {busy === "analysis" ? <span className="spinner" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
        Save analysis
      </button>
      <button type="button" onClick={onPdf} disabled={busy !== ""} className="btn btn-ghost !py-1.5 !text-[13px]" data-testid="save-pdf">
        {busy === "pdf" ? <span className="spinner" /> : <FileDown className="h-3.5 w-3.5" />}
        Save PDF
      </button>
      {msg && (
        <span key={msg.text} role="status" data-testid="save-msg" className={`fade-swap flex items-center gap-1.5 text-xs ${msg.tone === "ok" ? "text-neon" : "text-danger"}`}>
          {msg.tone === "ok" && <Check className="h-3.5 w-3.5" />}
          {msg.text}
          {msg.link && <button type="button" onClick={() => go(msg.link!)} className="underline underline-offset-4">View</button>}
        </span>
      )}
    </div>
  );
}

/* ---------- save the pasted listing (inside the import panel, signed-in only) ---------- */

export function SaveListingButton({ s }: { s: EstimatorState }) {
  const { user } = useAuth();
  const { go } = useContext(VehicleContext);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const guard = useGuard();
  if (!user) return null;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      await api("POST", "/listings", { title: title.trim() || s.listingText.trim().slice(0, 60) || "Saved listing", url: url.trim(), listingText: s.listingText });
      setMsg({ tone: "ok", text: "Saved to Saved EV Listings." });
      setOpen(false);
      setTitle("");
      setUrl("");
    } catch (e) {
      setMsg({ tone: "err", text: guard(e, "Could not save the listing.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-t border-line pt-3" data-testid="save-listing">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="btn btn-ghost w-full !py-1.5 !text-[13px]">
          <BookmarkPlus className="h-3.5 w-3.5" />
          Save this listing to my account
        </button>
      ) : (
        <div className="space-y-2">
          <div className="field-wrap"><input aria-label="Listing title" className="field-input" placeholder="Title (e.g. Tata Nexon EV, Pune)" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="field-wrap"><input aria-label="Listing link" className="field-input" placeholder="Link (optional, https://…)" value={url} onChange={(e) => setUrl(e.target.value)} /></div>
          <div className="flex gap-2">
            <button type="button" onClick={save} disabled={busy} className="btn btn-primary flex-1 !py-1.5 !text-[13px]">{busy && <span className="spinner" />}Save listing</button>
            <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost !py-1.5 !text-[13px]">Cancel</button>
          </div>
        </div>
      )}
      {msg && (
        <p role="status" className={`fade-swap mt-2 text-xs ${msg.tone === "ok" ? "text-neon" : "text-danger"}`}>
          {msg.text}{" "}
          {msg.tone === "ok" && <button type="button" onClick={() => go("account/listings")} className="underline underline-offset-4">View</button>}
        </p>
      )}
    </div>
  );
}
