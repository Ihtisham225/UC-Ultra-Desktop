import { hospitalServicesOf, servicesFor } from "./hospital-services";

/**
 * How a hospital with Consultations runs its front desk: tokens, the fee, what
 * a doctor's login sees, and the patient's own page (Settings → Hospital).
 *
 * ⚠️ `shops.clinic_settings`; null = none of it. Everything here defaults to OFF,
 * so a hospital from before these existed works exactly as it did.
 *
 * Pure — COPIED verbatim to the desktop, pinned there by src/test/clinic-tokens.test.ts.
 */
export interface ClinicSettings {
  /** Patients take a token at the desk and are called by it. */
  tokens: boolean;
  /** "doctor" = each doctor counts from 1; "all" = one queue for the hospital. */
  numbering: "doctor" | "all";
  /** The fee when no doctor is named, or the doctor has none of their own. */
  fee: number;
  /** The service that bills `fee`. Written by the server only. */
  fee_product_id: string | null;
  /** A patient whose fee is still owed can't be called in. */
  fee_first: boolean;
  /** Coming back to the same doctor within this many days of a paid visit is free. 0 = never. */
  free_days: number;
  /** A doctor's login opens only their own patients, and those no doctor was named for. */
  own_patients_only: boolean;
  /** Patients can sign in to their own page. */
  portal: boolean;
  /** …and take a token there. */
  online_tokens: boolean;
  /** Online tokens for one doctor in one day. */
  online_limit: number;
  /** How far ahead: 0 = today only. */
  days_ahead: number;
  /** IANA zone the day turns over in, noted from the browser that saved this. */
  timezone: string | null;
}

export const DEFAULT_CLINIC_SETTINGS: ClinicSettings = {
  tokens: false, numbering: "doctor", fee: 0, fee_product_id: null, fee_first: true, free_days: 0,
  own_patients_only: false, portal: false, online_tokens: false, online_limit: 20, days_ahead: 1, timezone: null,
};

/** What a store that opens with consultations starts on. */
export const NEW_CLINIC_SETTINGS: ClinicSettings = { ...DEFAULT_CLINIC_SETTINGS, tokens: true, own_patients_only: true };

const whole = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === "number" ? Math.round(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Whatever was stored (or sent), as a whole set. */
export function clinicSettingsOf(raw: unknown): ClinicSettings {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_CLINIC_SETTINGS;
  const on = (k: keyof ClinicSettings) => (typeof o[k] === "boolean" ? (o[k] as boolean) : (d[k] as boolean));
  const tokens = on("tokens"), portal = on("portal");
  return {
    tokens,
    numbering: o.numbering === "all" ? "all" : "doctor",
    fee: typeof o.fee === "number" && o.fee > 0 && o.fee < 10_000_000 ? Math.round(o.fee * 100) / 100 : 0,
    fee_product_id: typeof o.fee_product_id === "string" ? o.fee_product_id : null,
    fee_first: on("fee_first"),
    free_days: whole(o.free_days, 0, 90, d.free_days),
    own_patients_only: on("own_patients_only"),
    portal,
    // Nothing to take one from, or nobody signed in to take it.
    online_tokens: tokens && portal && on("online_tokens"),
    online_limit: whole(o.online_limit, 1, 500, d.online_limit),
    days_ahead: whole(o.days_ahead, 0, 7, d.days_ahead),
    timezone: typeof o.timezone === "string" && o.timezone ? o.timezone : null,
  };
}

type ClinicShop = { store_type?: string | null; hospital_services?: unknown; clinic_settings?: unknown; timezone?: string | null } | null | undefined;

/** This hospital's desk settings; everything off for a store without consultations. */
export function clinicFor(shop: ClinicShop): ClinicSettings {
  return servicesFor(shop)?.consultations ? clinicSettingsOf(shop?.clinic_settings) : DEFAULT_CLINIC_SETTINGS;
}

export const tokensOn = (shop: ClinicShop): boolean => clinicFor(shop).tokens;

/** For a store just being set up. */
export const startingClinicSettings = (services: unknown): ClinicSettings | null =>
  hospitalServicesOf(services).consultations ? NEW_CLINIC_SETTINGS : null;

/** The hospital's day right now, "yyyy-mm-dd". ⚠️ Never the server's: tokens restart at the hospital's midnight. */
export function clinicDay(shop: ClinicShop, at: Date = new Date()): string {
  for (const tz of [shop?.timezone, clinicSettingsOf(shop?.clinic_settings).timezone, "Asia/Karachi"]) {
    if (!tz) continue;
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
    } catch { /* not a zone this computer knows */ }
  }
  return at.toISOString().slice(0, 10);
}

/** "yyyy-mm-dd" plus n days. */
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}
export const weekdayOf = (day: string): number => new Date(`${day}T00:00:00.000Z`).getUTCDay();

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Does this doctor see patients that day? No days named = every day. */
export const seesPatientsOn = (visitDays: number[] | null | undefined, day: string): boolean =>
  !visitDays?.length || visitDays.includes(weekdayOf(day));
export const visitDaysText = (visitDays: number[] | null | undefined): string =>
  !visitDays?.length || visitDays.length === 7 ? "Every day" : WEEKDAYS.filter((_, i) => visitDays.includes(i)).join(", ");
