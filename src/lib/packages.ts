/**
 * Session packages: "PRP, 6 sessions" sold once and used over months.
 *
 * The package is an ordinary bill. Each session is a bill of its own at 0, so
 * what it used comes off the shelf the day it is done. ⚠️ Sessions left are
 * never stored: bought, less returned, less done.
 *
 * Pure — COPIED verbatim to the desktop, pinned there by src/test/packages.test.ts.
 */

export interface PackageCount {
  /** Sessions in one package, and how many were bought and handed back. */
  sessions_each: number;
  quantity: number;
  returned: number;
  done: number;
  cancelled: boolean;
}

export const sessionsBought = (p: PackageCount): number =>
  Math.max(0, Math.round(p.sessions_each * (p.quantity - p.returned)));

/** What the patient can still have. A package whose bill is gone has none. */
export const sessionsLeft = (p: PackageCount): number =>
  p.cancelled ? 0 : Math.max(0, sessionsBought(p) - p.done);

/** A package the hospital sells. */
export interface SessionPackageDto {
  id: string;
  procedure_id: string;
  procedure_name: string;
  name: string;
  sessions: number;
  price: number;
  is_archived: boolean;
}
export interface SessionPackageInput {
  id?: string | null;
  procedure_id: string;
  name: string;
  sessions: number;
  price: number;
}

export type PhotoLabel = "before" | "after";
export interface PatientPhotoDto {
  id: string;
  url: string;
  label: PhotoLabel | null;
  /** What it hangs off: a session, or a consultation. */
  on: "session" | "visit";
  record_id: string;
  created_at: string;
}

export interface PackageSessionDto {
  id: string;
  /** 1 for the first. */
  nth: number;
  done_at: string;
  doctor_name: string | null;
  notes: string | null;
  receipt_number: string | null;
}

/** A package one patient bought. */
export interface PatientPackageDto extends PackageCount {
  id: string;
  patient_id: string;
  patient_name: string;
  patient_phone: string | null;
  patient_mr_no: string | null;
  name: string;
  procedure_name: string;
  bought_at: string;
  receipt_number: string | null;
  bought: number;
  left: number;
  next_date: string | null;
  sessions: PackageSessionDto[];
}

export type PackageFilter = "due" | "open" | "all";
export interface PackageListInput {
  patient_id?: string | null;
  q?: string;
  filter?: PackageFilter;
  /** Today on this computer: the server can't know the hospital's day. */
  today?: string;
}

/** What one session uses, to be corrected for this patient. */
export interface SessionUse { product_id: string; name: string; unit: string | null; stock: number; quantity: number }

export interface SessionFormData {
  doctors: { id: string; name: string }[];
  uses: SessionUse[];
}

export interface RecordSessionInput {
  patient_package_id: string;
  doctor_id: string | null;
  notes: string | null;
  next_date: string | null;
  used_items: { product_id: string; quantity: number }[];
  /** The consultation it was done on; its bill then takes that order's number. */
  visit_id?: string | null;
}

type Done = { ok: true } | { ok: false; error: string };

/** The catalogue of packages, on the Procedures page. */
export interface PackageCatalogueApi {
  list: () => Promise<SessionPackageDto[]>;
  save: (input: SessionPackageInput) => Promise<Done>;
  setArchived: (id: string, archived: boolean) => Promise<Done>;
  remove: (id: string) => Promise<Done>;
}

/** Each app passes its own: server actions on the web, `rpc()` on a terminal. */
export interface SessionsApi {
  list: (input: PackageListInput) => Promise<PatientPackageDto[]>;
  formData: (patientPackageId: string) => Promise<SessionFormData>;
  /** Everything with stock, to add something the usual list leaves out. */
  items: () => Promise<{ id: string; name: string; unit: string | null; stock: number }[]>;
  record: (input: RecordSessionInput) => Promise<{ ok: true; session_id: string; receipt_number: string; left: number } | { ok: false; error: string }>;
  setNextDate: (patientPackageId: string, date: string | null) => Promise<Done>;
  removeSession: (sessionId: string) => Promise<Done>;
  printSlip: (html: string) => Promise<void> | void;
  photos: PhotosApi;
}

export interface PhotosApi {
  list: (patientId: string) => Promise<PatientPhotoDto[]>;
  /** Already shrunk by the screen. */
  upload: (on: PatientPhotoDto["on"], recordId: string, label: PhotoLabel, file: Blob) => Promise<Done>;
  remove: (id: string) => Promise<Done>;
}

/** "Due today", "Due 3 days ago", "In 5 days". Null when no date is set. */
export function dueWords(next: string | null, today: string): { text: string; late: boolean } | null {
  if (!next) return null;
  const days = Math.round((Date.parse(`${next}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  if (days === 0) return { text: "Due today", late: false };
  const n = Math.abs(days), word = `${n} day${n === 1 ? "" : "s"}`;
  return days < 0 ? { text: `Due ${word} ago`, late: true } : { text: `In ${word}`, late: false };
}

export function localDay(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
