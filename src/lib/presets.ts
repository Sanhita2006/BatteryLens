import type { BuyerInputs, OptionalFeatureKey } from "./batteryEngine";

export interface VehiclePreset {
  inputs: BuyerInputs;
  known: Record<OptionalFeatureKey, boolean>;
  /** Short display fields for the preset selector cards. */
  tag: string;
  blurb: string;
}

// Preset inputs are carried over unchanged from the original App.tsx.
export const PRESETS: Record<string, VehiclePreset> = {
  "4-yr City EV (24°C, 65k km)": {
    tag: "City",
    blurb: "Mild climate, mostly home charging",
    inputs: {
      vehicle_age_years: 4.0,
      odometer_km: 65000,
      dc_fast_charge_share: 0.35,
      pct_charges_to_100: 0.45,
      avg_climate_temp_c: 24,
      rated_capacity_kwh: 60,
      chemistry: "NCA/LCO",
      dashboard_claimed_km: 340,
    },
    known: {
      vehicle_age_years: true,
      odometer_km: true,
      avg_climate_temp_c: true,
      pct_charges_to_100: false,
      dc_fast_charge_share: false,
    },
  },
  "6-yr Hot Fast-Charger (40°C, 110k km)": {
    tag: "Hot / Fast-charge",
    blurb: "Heavy DC use in a hot climate",
    inputs: {
      vehicle_age_years: 6.0,
      odometer_km: 110000,
      dc_fast_charge_share: 0.8,
      pct_charges_to_100: 0.85,
      avg_climate_temp_c: 40,
      rated_capacity_kwh: 64,
      chemistry: "NCA/LCO",
      dashboard_claimed_km: 355,
    },
    known: {
      vehicle_age_years: true,
      odometer_km: true,
      avg_climate_temp_c: true,
      pct_charges_to_100: true,
      dc_fast_charge_share: true,
    },
  },
  "3-yr Cold Commuter (4°C, 42k km)": {
    tag: "Cold commuter",
    blurb: "Cold winters, regular 100% charging",
    inputs: {
      vehicle_age_years: 3.0,
      odometer_km: 42000,
      dc_fast_charge_share: 0.25,
      pct_charges_to_100: 0.6,
      avg_climate_temp_c: 4,
      rated_capacity_kwh: 58,
      chemistry: "NCA/LCO",
      dashboard_claimed_km: 325,
    },
    known: {
      vehicle_age_years: true,
      odometer_km: true,
      avg_climate_temp_c: true,
      pct_charges_to_100: true,
      dc_fast_charge_share: true,
    },
  },
};

export const DEFAULT_PRESET = "4-yr City EV (24°C, 65k km)";
