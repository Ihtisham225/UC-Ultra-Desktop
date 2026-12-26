/**
 * Ward records: one record for a patient from the day they are admitted to the
 * day they leave. Who and where, what was noted each day, and what was used.
 *
 * ⚠️ What is used leaves the shelf that day, from its batch. The case sheet
 * then starts from it, so nobody types the stay out again and nothing is taken
 * twice (lib/admissions-server).
 *
 * Pure — COPIED verbatim to the desktop, pinned there by src/test/admissions.test.ts.
 */
import type { DischargesApi } from "@/lib/discharges";
import type { Vitals } from "@/lib/visits";

export type StayStatus = "admitted" | "discharged" | "cancelled";
export const STAY_LABEL: Record<StayStatus, string> = { admitted: "In now", discharged: "Discharged", cancelled: "Cancelled" };

export interface StayPatient { id: string; name: string; phone: string | null; age: string | null; gender: string | null; mr_no: string | null }

export interface StayRowDto {
  id: string;
  number: number;
  status: StayStatus;
  patient: StayPatient;
  doctor_id: string | null;
  doctor_name: string | null;
  ward: string | null;
  bed: string | null;
  reason: string | null;
  admitted_at: string;
  discharged_at: string | null;
}
export interface StayNoteDto { id: string; text: string; vitals: Vitals | null; author_id: string | null; author_name: string | null; created_at: string }
export interface StayItemDto {
  id: string;
  product_id: string;
  variant_id: string | null;
  purchase_item_id: string | null;
  product_name: string;
  quantity: number;
  unit: string | null;
  batch_no: string | null;
  given_by: string | null;
  created_at: string;
  /** For the case sheet: what it sells at, and what it cost. */
  unit_price: number;
  unit_cost: number;
}
export interface StayDto extends StayRowDto {
  visit_id: string | null;
  notes: StayNoteDto[];
  items: StayItemDto[];
  discharge: { id: string; number: string | null } | null;
}

export interface StayFormData {
  doctors: { id: string; name: string }[];
  /** Wards and beds written before, to pick from. */
  wards: string[];
  /** Beds somebody is in. */
  taken: { ward: string | null; bed: string }[];
  /** The patient asked for, when the page was opened for one. */
  patient: StayPatient | null;
}
export interface StayProduct { product_id: string; variant_id: string | null; name: string; unit: string | null; stock: number }

export interface AdmitInput {
  patient_id: string;
  doctor_id: string | null;
  ward: string | null;
  bed: string | null;
  reason: string | null;
  visit_id?: string | null;
}
export type StayPatch = Pick<AdmitInput, "doctor_id" | "ward" | "bed" | "reason">;

type Done = { ok: true } | { ok: false; error: string };

/** Each app passes its own: server actions on the web, `rpc()` on a terminal. */
export interface AdmissionsApi {
  list: (input: { view: "in" | "past"; q: string }) => Promise<StayRowDto[]>;
  get: (id: string) => Promise<StayDto | null>;
  formData: (patientId?: string | null) => Promise<StayFormData>;
  products: () => Promise<StayProduct[]>;
  admit: (input: AdmitInput) => Promise<{ ok: true; id: string; number: number } | { ok: false; error: string }>;
  update: (id: string, patch: StayPatch) => Promise<Done>;
  addNote: (id: string, text: string, vitals: Vitals | null) => Promise<Done>;
  removeNote: (noteId: string) => Promise<Done>;
  addItem: (id: string, item: { product_id: string; variant_id: string | null; quantity: number }) => Promise<Done>;
  removeItem: (itemId: string) => Promise<Done>;
  cancel: (id: string) => Promise<Done>;
  /** The case sheet's own form and save, for discharging from here. */
  discharges: Pick<DischargesApi, "formData" | "save">;
  printA4: (html: string, name: string) => Promise<void> | void;
}

/** "Ward 2 · Bed 5". Empty when neither was written. */
export const placeText = (s: { ward: string | null; bed: string | null }): string =>
  [s.ward, s.bed && `Bed ${s.bed}`].filter(Boolean).join(" · ");

/** One bed is one place however it was typed: "bed 5 " in "ward A" is "5" in "Ward a". */
export const bedKey = (ward: string | null | undefined, bed: string | null | undefined): string => {
  const flat = (v: string | null | undefined) => (v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const b = flat(bed).replace(/^bed\s+/, "");
  return b ? `${flat(ward)}|${b}` : "";
};

/** Which day of the stay a moment falls on, by this computer's calendar. The day of admission is 1. */
export function stayDay(admittedAt: string, at: string | Date = new Date()): number {
  const day = (v: string | Date) => { const d = new Date(v); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  return Math.max(1, Math.round((day(at) - day(admittedAt)) / 86_400_000) + 1);
}
