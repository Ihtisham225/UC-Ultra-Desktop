import { isHospital } from "./hospital";

/**
 * Which services a hospital runs. A cardiac centre admits and discharges; a
 * skin clinic does quick procedures and sells creams; a diagnostic centre only
 * runs tests. One store type, and each turns on what it does (Settings →
 * Hospital → Business type).
 *
 * ⚠️ Stored as `shops.hospital_services`; null means a hospital from before the
 * switches existed, and it must keep exactly what it had: procedures and
 * admissions, and NO till. Nothing here may default to on that wasn't there.
 *
 * ⚠️ Off only hides. Every record stays and comes back with the switch.
 *
 * Pure — COPIED verbatim to the desktop, pinned there by
 * src/test/hospital-services.test.ts.
 */
export interface HospitalServices {
  /** A doctor sees patients: visits, prescriptions and orders for the counters. */
  consultations: boolean;
  /** Medicines are sold over a counter. */
  pharmacy: boolean;
  /** Tests are billed at the till and worked through the Lab queue. */
  lab: boolean;
  procedures: boolean;
  /** Patients are admitted, and discharged on a case sheet. */
  admissions: boolean;
  /** Each stay is recorded from the day it starts: bed, daily notes, what was used. */
  admission_records: boolean;
  /** Procedures done without admission are billed at the till. */
  walk_in_procedures: boolean;
}

export const DEFAULT_HOSPITAL_SERVICES: HospitalServices = {
  consultations: false,
  pharmacy: false,
  lab: false,
  procedures: true,
  admissions: true,
  admission_records: false,
  walk_in_procedures: false,
};

/** Whatever was stored (or sent), as a whole set. Anything missing keeps its default. */
export function hospitalServicesOf(raw: unknown): HospitalServices {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const on = (k: keyof HospitalServices) => (typeof o[k] === "boolean" ? (o[k] as boolean) : DEFAULT_HOSPITAL_SERVICES[k]);
  const procedures = on("procedures");
  const admissions = on("admissions");
  return {
    consultations: on("consultations"),
    pharmacy: on("pharmacy"),
    lab: on("lab"),
    procedures,
    admissions,
    admission_records: admissions && on("admission_records"),
    // With no discharge to bill them on, the till is the only place left.
    walk_in_procedures: procedures && (on("walk_in_procedures") || !admissions),
  };
}

type HospitalShop = { store_type?: string | null; hospital_services?: unknown; clinic_settings?: unknown } | null | undefined;

/** This shop's services, or null when it isn't a hospital. */
export function servicesFor(shop: HospitalShop): HospitalServices | null {
  return isHospital(shop) ? hospitalServicesOf(shop?.hospital_services) : null;
}

/** Whether these services need a counter that takes money. */
export const needsTill = (s: HospitalServices): boolean => s.pharmacy || s.lab || s.walk_in_procedures;

/** A hospital with a till. False for every other store type — ask their own rule. */
export function hospitalHasTill(shop: HospitalShop): boolean {
  const s = servicesFor(shop);
  // Tokens (lib/clinic-settings) take the consultation fee, which is a bill.
  return !!s && (needsTill(s) || (s.consultations && (shop?.clinic_settings as { tokens?: unknown } | null | undefined)?.tokens === true));
}

/** What a till item is, for a hospital's tabs. */
export type TillKind = "medicine" | "lab" | "procedure" | "service";

export const TILL_KIND_LABEL: Record<TillKind, string> = {
  medicine: "Medicines",
  lab: "Lab tests",
  procedure: "Procedures",
  service: "Services",
};

export function tillKindOf(p: { is_procedure?: boolean | null; is_lab_test?: boolean | null; is_service?: boolean | null }): TillKind {
  if (p.is_procedure) return "procedure";
  if (p.is_lab_test) return "lab";
  return p.is_service ? "service" : "medicine";
}

/**
 * The till's tabs, in order. Services (a consultation fee, a nursing charge)
 * are always there: they belong to no switch.
 */
export function tillKindsFor(s: HospitalServices): TillKind[] {
  const kinds: TillKind[] = [];
  if (s.pharmacy) kinds.push("medicine");
  if (s.lab) kinds.push("lab");
  if (s.walk_in_procedures) kinds.push("procedure");
  kinds.push("service");
  return kinds;
}

/**
 * Why an item can't be rung up at this hospital's till, or null when it can.
 * Three switches can keep a thing off the till, and the till itself used to
 * say only "No results": the item's own "Sold at the till", and the Pharmacy
 * and Lab services. Null for every other store type.
 */
export function offTillReason(
  shop: HospitalShop,
  p: { is_sellable?: boolean | null; is_procedure?: boolean | null; is_lab_test?: boolean | null; is_service?: boolean | null },
): string | null {
  const s = servicesFor(shop);
  if (!s || !hospitalHasTill(shop)) return null;
  if (p.is_sellable === false) return "Not sold at the till";
  const kind = tillKindOf(p);
  if (kind === "medicine" && !s.pharmacy) return "Pharmacy is off";
  if (kind === "lab" && !s.lab) return "Lab is off";
  return null;
}

export interface HospitalSetup {
  key: string;
  label: string;
  hint: string;
  services: HospitalServices;
}

/** Starting setups. Picking one only sets the switches; each can be changed after. */
export const HOSPITAL_SETUPS: HospitalSetup[] = [
  {
    key: "clinic",
    label: "Clinic",
    hint: "A doctor's clinic: consultations, fees and small procedures",
    services: { consultations: true, pharmacy: false, lab: false, procedures: true, admissions: false, admission_records: false, walk_in_procedures: true },
  },
  {
    key: "clinic_pharmacy",
    label: "Clinic + pharmacy",
    hint: "A clinic that also sells medicines",
    services: { consultations: true, pharmacy: true, lab: false, procedures: true, admissions: false, admission_records: false, walk_in_procedures: true },
  },
  {
    key: "skin",
    label: "Skin / aesthetic clinic",
    hint: "Botox, PRP, laser: quick procedures, and creams over the counter",
    services: { consultations: true, pharmacy: true, lab: false, procedures: true, admissions: false, admission_records: false, walk_in_procedures: true },
  },
  {
    key: "diagnostic",
    label: "Diagnostic centre",
    hint: "Lab tests only",
    services: { consultations: false, pharmacy: false, lab: true, procedures: false, admissions: false, admission_records: false, walk_in_procedures: false },
  },
  {
    key: "full",
    label: "Full hospital",
    hint: "Consultations, admissions, procedures, lab and pharmacy",
    services: { consultations: true, pharmacy: true, lab: true, procedures: true, admissions: true, admission_records: true, walk_in_procedures: true },
  },
];

export const hospitalSetup = (key: string | null | undefined): HospitalSetup | null =>
  HOSPITAL_SETUPS.find((s) => s.key === key) ?? null;
