/**
 * The patient register, and the two little registers that hang off it —
 * doctors and patient areas.
 *
 * The DTOs and the screen's api live here rather than in the patients server
 * actions, so the screen can be shared with the desktop terminal. ⚠️ They
 * cannot be exported from a `"use server"` module: Next turns every export of
 * one into a server reference and evaluates it as a value.
 */

import type { PersonLoginApi } from "@/lib/people-login";
import type { ProcedureDto } from "@/lib/procedures";
import type { PatientLoginResult } from "@/lib/tokens";
import type { StartVisitInput, StartVisitResult } from "@/lib/visits";

export interface PatientDto {
  id: string;
  name: string;
  phone: string | null;
  age: string | null;
  gender: string | null;
  notes: string | null;
  created_at: string;
  /** Hospital shops only — null everywhere else. */
  mr_no: string | null;
  cath_id: string | null;
  guardian_name: string | null;
  doctor_id: string | null;
  doctor_name: string | null;
  address_id: string | null;
  address_name: string | null;
  procedure_id: string | null;
  procedure_name: string | null;
  /** Their ledger account, once they have owed something, and what they owe on it. Sent only to a role that sees the ledger. */
  party_id?: string | null;
  balance?: number;
}

export interface PatientInput {
  name: string;
  phone?: string | null;
  age?: string | null;
  gender?: string | null;
  notes?: string | null;
  /**
   * Hospital fields. Every one is optional, so a lab shop's form — which sends
   * none of them — behaves exactly as it did before.
   */
  mr_no?: string | null;
  cath_id?: string | null;
  guardian_name?: string | null;
  doctor_id?: string | null;
  address_id?: string | null;
  procedure_id?: string | null;
}

export interface RegisterEntryDto {
  id: string;
  name: string;
  /** Hidden from the patient form's picker; patients who named it keep it. */
  is_archived: boolean;
  patient_count: number;
  /** Doctors: the staff login they sign in with. */
  user_id?: string | null;
  user_name?: string | null;
  /** Doctors: what a consultation costs; 0 = the hospital's own fee. */
  fee?: number;
  room?: string | null;
  /** Weekdays they see patients, 0 = Sunday; empty = every day. */
  visit_days?: number[];
  hours?: string | null;
}

/** Shown once, when a doctor is given a login. */
export interface NewLogin { username: string; password: string }

export interface RegisterEntryInput {
  id?: string;
  name: string;
  /** Doctors only. Left out = unchanged, null = no login. */
  user_id?: string | null;
  fee?: number | null;
  room?: string | null;
  visit_days?: number[];
  hours?: string | null;
  /** Make them a staff login too. Left empty, the username comes from the name and the password is made up. */
  new_login?: { username?: string | null; password?: string | null } | null;
}

/** What the patient's visit list shows: the lab orders raised for them. */
export interface PatientVisitDto {
  id: string;
  token_number: string;
  test_name: string;
  status: string;
  created_at: string;
}

type Saved = { ok: true; id: string; login?: NewLogin } | { ok: false; error: string };
type Done = { ok: true } | { ok: false; error: string };

/** One of the two little registers beside the patient list. */
export interface RegisterApi {
  list: () => Promise<RegisterEntryDto[]>;
  save: (input: RegisterEntryInput) => Promise<Saved>;
  setArchived: (id: string, archived: boolean) => Promise<Done>;
  remove: (id: string) => Promise<Done>;
  /** Staff logins an entry can be linked to; only the doctors have it. */
  logins?: () => Promise<{ id: string; name: string }[]>;
}

/** Each app passes its own: server actions on the web, `rpc()` on a terminal. */
export interface PatientsApi {
  list: () => Promise<PatientDto[]>;
  create: (
    input: PatientInput,
  ) => Promise<{ ok: true; patient: PatientDto } | { ok: false; error: string }>;
  update: (id: string, input: PatientInput) => Promise<Done>;
  /**
   * Issue the next cath number for a patient.
   *
   * ⚠️ Server-side and atomic — two desks admitting at once must not be handed
   * the same number, which is why a terminal cannot mint one itself.
   */
  issueCathNumber: (
    patientId: string,
  ) => Promise<{ ok: true; cath_id: string } | { ok: false; error: string }>;
  removeMany: (
    ids: string[],
  ) => Promise<{ ok: true; count: number } | { ok: false; error: string }>;
  visits: (patientId: string) => Promise<PatientVisitDto[]>;
  doctors: RegisterApi;
  areas: RegisterApi;
  /** Open a patient's account on the ledger. */
  openLedger?: (partyId: string, name: string) => void;
  /** The procedures a patient can be admitted for; empty for a lab shop. */
  procedures: () => Promise<ProcedureDto[]>;
  /** Open the token desk on this patient. */
  giveToken?: (patientId: string, doctorId: string | null) => void;
  /** "Share app login": the patient's sign-in to the phone app. */
  personLogin?: PersonLoginApi;
  /** A password for the patient's own page. */
  patientLogin?: (patientId: string) => Promise<PatientLoginResult>;
  /** Hospitals with consultations: open the doctor's page, start a visit, print its number. */
  consult?: {
    open: (query: string) => void;
    start: (input: StartVisitInput) => Promise<StartVisitResult>;
    printSlip: (html: string) => Promise<void> | void;
  };
}
