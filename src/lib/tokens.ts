/**
 * The token desk: a patient takes a number, pays the fee, waits, and is called.
 *
 * A token is a place in ONE day's queue and starts again at 1 each day. The
 * order number on the same visit is the store's own bill number and never
 * repeats: the token gets the patient into the room, the order number gets them
 * their tests and medicines.
 *
 * Pure — COPIED verbatim to the desktop, pinned there by src/test/clinic-tokens.test.ts.
 */
import { fmtDate, fmtTime } from "@/lib/date-format";
import { inTurn, type TestProgress } from "@/lib/visits";
import { rollSlip, slipRow, type VisitPrintShop } from "@/lib/visit-print";

/** Where the patient is. "booked" = took it online and isn't here yet. */
export type TokenState = "booked" | "waiting" | "in" | "tests" | "ready" | "seen" | "cancelled";
export const TOKEN_STATE_LABEL: Record<TokenState, string> = {
  booked: "Not here yet", waiting: "Waiting", in: "With the doctor", tests: "Out for tests",
  ready: "Results ready", seen: "Done", cancelled: "Cancelled",
};
export type FeeState = "paid" | "due" | "free";

export interface TokenRowDto {
  id: string;
  number: number;
  state: TokenState;
  source: "desk" | "online";
  urgent: boolean;
  skipped: boolean;
  patient_id: string;
  patient_name: string;
  patient_phone: string | null;
  patient_mr_no: string | null;
  patient_age: string | null;
  patient_gender: string | null;
  doctor_id: string | null;
  doctor_name: string | null;
  visit_id: string | null;
  order_number: string | null;
  fee: number;
  fee_state: FeeState;
  free_reason: string | null;
  tests: TestProgress;
  arrived_at: string | null;
  called_at: string | null;
}

export interface TokenDoctorDto {
  id: string;
  name: string;
  room: string | null;
  fee: number;
  /** Seeing patients today. */
  here: boolean;
  hours: string | null;
}

export interface TokenDeskDto {
  day: string;
  doctors: TokenDoctorDto[];
  /** The fee with no doctor named. */
  fee: number;
  rows: TokenRowDto[];
  /** Told to come back today by the doctor, and not here yet. */
  expected: { patient_id: string; patient_name: string; patient_phone: string | null; doctor_id: string | null; doctor_name: string | null }[];
}

export interface TokenQuote { fee: number; /** Set when this visit is free: the paid visit it follows. */ free_since: string | null }

export type FeeChoice = "paid" | "later" | "none";
export interface GiveTokenInput {
  patient_id: string;
  doctor_id: string | null;
  urgent?: boolean;
  fee: FeeChoice;
  account_id?: string | null;
  /** An online token of a patient who has now arrived. */
  token_id?: string | null;
}
export type GiveTokenResult =
  | { ok: true; token: TokenRowDto; /** They already had one today. */ existing: boolean; /** The token stands but the fee didn't go through. */ fee_error?: string }
  | { ok: false; error: string };

type Done = { ok: true } | { ok: false; error: string };

/** Someone on the patient register, as the desk needs them. */
export interface DeskPatient {
  id: string;
  name: string;
  phone: string | null;
  age: string | null;
  gender: string | null;
  mr_no?: string | null;
}
/** What the desk asks of someone who isn't registered yet. The rest is filled in later, on Patients. */
export interface NewPatientInput { name: string; phone: string | null; age: string | null; gender: string | null }
export type RegisterPatientResult = { ok: true; patient: DeskPatient } | { ok: false; error: string };
export const GENDERS = ["Male", "Female", "Other"] as const;

/** What was typed in the patient search, as the start of a new patient: a number is their phone. */
export function newPatientFrom(typed: string): { name: string; phone: string } {
  const t = typed.trim();
  return /^[+\d][\d\s-]{3,}$/.test(t) ? { name: "", phone: t } : { name: t, phone: "" };
}

/** Each app passes its own: server actions on the web, `rpc()` on a terminal. */
export interface TokensApi {
  desk: () => Promise<TokenDeskDto>;
  quote: (patientId: string, doctorId: string | null) => Promise<TokenQuote>;
  give: (input: GiveTokenInput) => Promise<GiveTokenResult>;
  /** Registers someone new. On the server at once: the token is given to them in the next breath. */
  register: (input: NewPatientInput) => Promise<RegisterPatientResult>;
  /** People on the register with this name or phone, so nobody is entered twice. */
  similar: (name: string, phone: string) => Promise<DeskPatient[]>;
  takeFee: (tokenId: string, accountId: string | null) => Promise<Done>;
  /** Let them be seen without paying. */
  waiveFee: (tokenId: string) => Promise<Done>;
  setUrgent: (tokenId: string, urgent: boolean) => Promise<Done>;
  /** Back from their tests with the reports, or back after being called and not found. */
  back: (tokenId: string) => Promise<Done>;
  cancel: (tokenId: string) => Promise<Done>;
  printSlip: (html: string) => Promise<void> | void;
  /** Sign-in details for the patient's own page. */
  patientLogin?: (patientId: string) => Promise<PatientLoginResult>;
  openVisit?: (visitId: string) => void;
}

export type PatientLoginResult =
  | { ok: true; url: string; /** What they type to sign in: their MR number, else their phone. */ user: string; password: string; name: string; /** The page's address as a QR image. */ qr: string | null }
  | { ok: false; error: string };

export const rowsInTurn = (rows: TokenRowDto[]): TokenRowDto[] =>
  [...rows].sort((a, b) => inTurn(
    { token_number: a.number, urgent: a.urgent, skipped: a.skipped, ready: a.state === "ready", created_at: a.arrived_at ?? "" },
    { token_number: b.number, urgent: b.urgent, skipped: b.skipped, ready: b.state === "ready", created_at: b.arrived_at ?? "" },
  ));

/** The board on the waiting-room screen: per doctor, who is in and who is next. No names. */
export interface BoardColumn { key: string; doctor: string; room: string | null; now: number[]; next: number[] }
export function boardOf(desk: TokenDeskDto): BoardColumn[] {
  const keys = new Map<string, BoardColumn>();
  for (const r of rowsInTurn(desk.rows)) {
    if (r.state !== "in" && r.state !== "waiting" && r.state !== "ready") continue;
    const key = r.doctor_id ?? "";
    const col = keys.get(key) ?? {
      key, doctor: r.doctor_name ?? "Any doctor", room: desk.doctors.find((d) => d.id === r.doctor_id)?.room ?? null, now: [], next: [],
    };
    (r.state === "in" ? col.now : col.next).push(r.number);
    keys.set(key, col);
  }
  return [...keys.values()].sort((a, b) => a.doctor.localeCompare(b.doctor));
}

export interface TokenSlip {
  number: number;
  day: string;
  patient_name: string;
  patient_mr_no: string | null;
  doctor_name: string | null;
  room: string | null;
  order_number: string | null;
  fee: string | null;
  given_at: string | null;
}
const escSlip = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The patient's slip: the token large, and the order number they will need afterwards. */
export function buildTokenSlipHtml(t: TokenSlip, shop: VisitPrintShop): string {
  return rollSlip(`Token ${t.number}`, shop, `
    <div class="center small">Token no.</div>
    <div class="center num" style="font-size:64px;line-height:1">${t.number}</div>
    <div class="center title">${escSlip(t.doctor_name ?? "Any doctor")}</div>
    ${t.room ? `<div class="center small">Room ${escSlip(t.room.replace(/^room\s+/i, ""))}</div>` : ""}
    <div class="rule"></div>
    ${slipRow("Patient", t.patient_name)}${slipRow("MR no.", t.patient_mr_no)}${slipRow("Date", `${fmtDate(t.day)}${t.given_at ? ` ${fmtTime(t.given_at)}` : ""}`)}${slipRow("Fee", t.fee)}${slipRow("Order no.", t.order_number)}
    <div class="rule"></div>
    <div class="center small">Please wait until your number is called.</div>
    ${t.order_number ? `<div class="center small">Show the order no. at the lab and pharmacy.</div>` : ""}`);
}

/** How a patient signs in to their own page, to hand over once. */
export function buildPatientLoginSlipHtml(l: { url: string; user: string; password: string; name: string }, shop: VisitPrintShop, qrDataUrl?: string | null): string {
  return rollSlip("Your patient page", shop, `
    <div class="center title">Your patient page</div>
    <div class="center small">See your prescriptions and reports</div>
    ${qrDataUrl ? `<img src="${qrDataUrl}" alt="" style="width:36mm;max-height:36mm;height:36mm;margin:2mm auto" />` : ""}
    <div class="center small" style="word-break:break-all">${escSlip(l.url)}</div>
    <div class="rule"></div>
    ${slipRow("Name", l.name)}${slipRow("Sign in with", l.user)}${slipRow("Password", l.password)}
    <div class="rule"></div>
    <div class="center small">Keep this slip private. Change the password after you sign in.</div>`);
}
