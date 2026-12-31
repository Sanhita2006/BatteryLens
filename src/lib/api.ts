/** Thin client for the optional account API. Every request carries the CSRF header the server requires. */

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public field?: string,
  ) {
    super(message);
  }
  /** status 0 = the server could not be reached at all (static preview, offline, server down). */
  get unreachable() {
    return this.status === 0;
  }
}

export const UNREACHABLE_MESSAGE = "The account service is not reachable from here. Everything else on the site still works as a guest.";

export async function api<T = unknown>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: { "X-Requested-With": "BatteryLens", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, UNREACHABLE_MESSAGE);
  }
  const ct = res.headers.get("content-type") || "";
  if (!ct.includes("application/json")) {
    // A static host answers /api/... with an HTML page or 404: that means "no account service here".
    throw new ApiError(0, UNREACHABLE_MESSAGE);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error || "Request failed.", (data as { field?: string }).field);
  return data as T;
}

/* ---------- shared shapes ---------- */
export interface User { id: number; name: string; email: string; createdAt: string }
export interface Vehicle { id: number; name: string; model: string; year: number; batteryKwh: number; chemistry: string | null; odometerKm: number | null; notes: string; createdAt: string }
export interface VehicleInput { name: string; model: string; year: number; batteryKwh: number; chemistry: string | null; odometerKm: number | null; notes: string }
export interface AnalysisSummary {
  id: number; vehicleId: number | null; title: string; createdAt: string;
  sohPct: number; sohLowPct: number; sohHighPct: number; rangeKm: number; rangeLowKm: number; rangeHighKm: number; dashboardClaimedKm: number | null;
}
export interface AnalysisFull extends AnalysisSummary {
  inputs: { vehicle_age_years: number; odometer_km: number; dc_fast_charge_share: number; pct_charges_to_100: number; avg_climate_temp_c: number; rated_capacity_kwh: number; chemistry: "NCA/LCO" | "NMC" | "LFP"; dashboard_claimed_km: number | null };
  known: Record<string, boolean>;
  conditions: { driving_temp_c: number; speed_kmh: number; ac_on: boolean };
}
export interface Report { id: number; analysisId: number | null; title: string; filename: string; sizeBytes: number; createdAt: string }
export interface Listing { id: number; title: string; url: string; price: string; notes: string; listingText: string; createdAt: string; updatedAt: string }
export interface ListingInput { title: string; url: string; price: string; notes: string; listingText: string }
