/**
 * A doctor's visit and the orders written on it.
 *
 * The visit takes an ORDER NUMBER from the store's normal sequence (1045). The
 * patient carries it to the lab and the pharmacy; the first bill made for it is
 * 1045, the next 1045-2. ⚠️ An order moves no stock and no money: only a bill
 * does, and what is still to be given is worked out from the bills.
 *
 * Pure — COPIED verbatim to the desktop, pinned there by src/test/visits.test.ts.
 */

import type { SessionsApi } from "@/lib/packages";

export type VisitItemKind = "medicine" | "test" | "procedure";
export const VISIT_ITEM_KINDS: VisitItemKind[] = ["medicine", "test", "procedure"];
export const VISIT_KIND_LABEL: Record<VisitItemKind, string> = {
  medicine: "Medicines",
  test: "Lab tests",
  procedure: "Procedures",
};

export type VisitStatus = "open" | "closed" | "cancelled";

export interface Vitals { bp?: string; pulse?: string; temp?: string; weight?: string; sugar?: string }
export const VITAL_FIELDS: { key: keyof Vitals; label: string; placeholder: string }[] = [
  { key: "bp", label: "BP", placeholder: "120/80" },
  { key: "pulse", label: "Pulse", placeholder: "72" },
  { key: "temp", label: "Temp", placeholder: "98.6 F" },
  { key: "weight", label: "Weight", placeholder: "70 kg" },
  { key: "sugar", label: "Sugar", placeholder: "110" },
];

/** Whatever was stored or sent, as the known fields only; null when nothing was written. */
export function vitalsOf(raw: unknown): Vitals | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const out: Vitals = {};
  for (const { key } of VITAL_FIELDS) {
    const v = typeof o[key] === "string" ? (o[key] as string).trim().slice(0, 30) : "";
    if (v) out[key] = v;
  }
  return Object.keys(out).length ? out : null;
}

export const vitalsText = (v: Vitals | null): string =>
  v ? VITAL_FIELDS.filter((f) => v[f.key]).map((f) => `${f.label} ${v[f.key]}`).join(" · ") : "";

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * "1+0+1" for 5 days = 10. Null when the dose isn't written as counts ("apply
 * at night", "5 ml"), so nobody is offered a number that means nothing.
 */
export function suggestQuantity(dose: string | null | undefined, days: number | null | undefined): number | null {
  if (!dose || !days || days <= 0) return null;
  const parts = dose.trim().split(/\s*[+\-–]\s*/);
  if (!parts.length || !parts.every((p) => /^(\d+(\.\d+)?|½|\d+\/\d+)$/.test(p))) return null;
  const n = parts.reduce((a, p) => {
    if (p === "½") return a + 0.5;
    if (p.includes("/")) { const [x, y] = p.split("/").map(Number); return a + (y ? x / y : 0); }
    return a + Number(p);
  }, 0);
  // Half tablets are still handed over whole.
  return n > 0 ? Math.ceil(n * days) : null;
}

export interface OrderedLine { id: string; product_id: string | null; variant_id: string | null; quantity: number }
export interface GivenLine { product_id: string | null; variant_id: string | null; quantity: number }

/**
 * How much of each ordered line the bills have given. Matched by product, so an
 * edited, split or deleted bill corrects itself. The same item ordered twice is
 * filled in order; more than was ordered is not carried anywhere.
 */
export function givenPerLine(lines: OrderedLine[], given: GivenLine[]): Map<string, number> {
  const pool = new Map<string, number>();
  const key = (l: { product_id: string | null; variant_id: string | null }) => `${l.product_id}:${l.variant_id ?? ""}`;
  for (const g of given) if (g.product_id) pool.set(key(g), (pool.get(key(g)) ?? 0) + g.quantity);
  const out = new Map<string, number>();
  for (const l of lines) {
    const have = l.product_id ? pool.get(key(l)) ?? 0 : 0;
    const take = Math.max(0, Math.min(have, l.quantity));
    if (take > 0) pool.set(key(l), have - take);
    out.set(l.id, r2(take));
  }
  return out;
}

/** What is left of a line. Something bought outside is never waiting here. */
export const openQuantity = (l: { product_id: string | null; quantity: number; given: number }): number =>
  l.product_id ? Math.max(0, r2(l.quantity - l.given)) : 0;

export type OrderState = "nothing" | "not_billed" | "part" | "billed" | "closed" | "cancelled";

export function orderState(
  status: string,
  items: { product_id: string | null; quantity: number; given: number }[],
): OrderState {
  if (status === "cancelled") return "cancelled";
  const own = items.filter((i) => i.product_id);
  if (!own.length) return "nothing";
  if (own.every((i) => openQuantity(i) === 0)) return "billed";
  if (status === "closed") return "closed";
  return own.some((i) => i.given > 0) ? "part" : "not_billed";
}

export const ORDER_STATE_LABEL: Record<OrderState, string> = {
  nothing: "Nothing to bill",
  not_billed: "Not billed",
  part: "Part billed",
  billed: "Billed",
  closed: "Closed",
  cancelled: "Cancelled",
};

/** The number of the nth bill made for an order. */
export const orderBillNumber = (number: string, nth: number): string => (nth <= 1 ? number : `${number}-${nth}`);

/**
 * The order numbers someone may mean by what they typed, likeliest first:
 * "#1045" and "1045-2" are order 1045, and "12" is INV-12 in a store whose
 * numbers start INV-. ⚠️ What was typed comes before it with a "-2" taken off:
 * INV-12 ends like a second bill and isn't one.
 */
export function orderNumbersOf(typed: string, prefix?: string | null): string[] {
  const raw = typed.trim().replace(/^#/, "").trim();
  if (!raw) return [];
  const bare = [raw, raw.replace(/-\d{1,3}$/, "")].filter(Boolean);
  return [...new Set([...bare, ...(prefix ? bare.map((n) => `${prefix}${n}`) : [])])];
}

export interface VisitItemDto {
  id: string;
  kind: VisitItemKind;
  /** Null = not done here: the patient buys it outside. */
  product_id: string | null;
  variant_id: string | null;
  name: string;
  dose: string | null;
  days: number | null;
  instructions: string | null;
  quantity: number;
  unit: string | null;
  /** On this order's bills so far. */
  given: number;
}

export interface VisitBillDto { id: string; receipt_number: string | null; total: number; created_at: string }

export interface VisitPatientDto {
  id: string;
  name: string;
  phone: string | null;
  age: string | null;
  gender: string | null;
  mr_no: string | null;
  guardian_name: string | null;
  /** The register's own note: allergies are usually written here. */
  notes: string | null;
}

export interface VisitDto {
  id: string;
  number: string;
  status: VisitStatus;
  state: OrderState;
  created_at: string;
  /** Sent back on save, so two people can't overwrite each other. */
  updated_at: string;
  patient: VisitPatientDto;
  doctor_id: string | null;
  doctor_name: string | null;
  complaint: string | null;
  vitals: Vitals | null;
  diagnosis: string | null;
  notes: string | null;
  advice: string | null;
  follow_up: string | null;
  called_at: string | null;
  seen_at: string | null;
  tests_sent_at?: string | null;
  token_number?: number | null;
  items: VisitItemDto[];
  bills: VisitBillDto[];
}

/** Where someone is in the queue: waiting, in with the doctor, out for tests, or finished with. */
export type QueueState = "waiting" | "in" | "tests" | "seen";
export const queueState = (v: { called_at: string | null; seen_at: string | null; tests_sent_at?: string | null }): QueueState =>
  v.seen_at ? "seen" : v.called_at ? "in" : v.tests_sent_at ? "tests" : "waiting";

export interface TestProgress {
  done: number;
  total: number;
  /** Ordered here and not billed yet, so the lab hasn't got them. */
  unbilled: number;
}
/** Every test they were sent for is back. Tests done outside are never known here. */
export const resultsReady = (t: TestProgress | null | undefined): boolean => !!t && t.total > 0 && t.done === t.total && t.unbilled === 0;

interface InTurn { token_number?: number | null; urgent?: boolean; skipped?: boolean; ready?: boolean; created_at: string }
/**
 * Who comes first: urgent, then those back with their results (they have waited
 * once already), then by token; someone called and not found goes last. A
 * patient with no token comes after those with one, by when they came.
 */
export function inTurn(a: InTurn, b: InTurn): number {
  const rank = (x: InTurn) => (x.skipped ? 3 : x.urgent ? 0 : x.ready ? 1 : 2);
  const none = Number.MAX_SAFE_INTEGER;
  return rank(a) - rank(b)
    || (a.token_number ?? none) - (b.token_number ?? none)
    || a.created_at.localeCompare(b.created_at);
}

/** How long a visit stays on the waiting list; one never finished with drops off by itself. */
export const QUEUE_HOURS = 18;

/** Is this visit on a doctor's own list? One with no doctor named belongs to whoever is free. */
export const onListOf = (v: { doctor_id: string | null }, doctorId: string | null): boolean =>
  !doctorId || !v.doctor_id || v.doctor_id === doctorId;

/** Those a doctor may call next, in turn. Someone who still owes a fee taken first isn't one. */
export const waitingFor = <T extends {
  doctor_id: string | null; called_at: string | null; seen_at: string | null; created_at: string;
  tests_sent_at?: string | null; ready?: boolean; fee_due?: boolean; token_number?: number | null; urgent?: boolean; skipped?: boolean;
}>(rows: T[], doctorId: string | null): T[] =>
  rows.filter((r) => {
    const s = queueState(r);
    return (s === "waiting" || (s === "tests" && r.ready)) && !r.fee_due && onListOf(r, doctorId);
  }).sort(inTurn);

/** "just now", "12 min", "1 h 5 min" */
export function waitedWords(since: string, now: number): string {
  const min = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
  if (min < 1) return "just now";
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
}

export interface QueueDto {
  /** The doctor this login is linked to. */
  me: { id: string; name: string } | null;
  rows: VisitRowDto[];
  /** This login sees only its own patients (lib/clinic-settings). */
  own_only?: boolean;
}

/** A row of the day's list. */
export interface VisitRowDto {
  id: string;
  number: string;
  state: OrderState;
  created_at: string;
  patient_id: string;
  patient_name: string;
  patient_phone: string | null;
  patient_mr_no: string | null;
  patient_age: string | null;
  patient_gender: string | null;
  doctor_id: string | null;
  doctor_name: string | null;
  called_at: string | null;
  seen_at: string | null;
  diagnosis: string | null;
  medicines: number;
  tests: number;
  procedures: number;
  /** Today's token, for a hospital that gives them (lib/tokens). */
  token_number?: number | null;
  urgent?: boolean;
  /** Called before and not found. */
  skipped?: boolean;
  /** Can't be called until the desk has taken the fee. */
  fee_due?: boolean;
  tests_sent_at?: string | null;
  progress?: TestProgress | null;
  /** Back with their results. */
  ready?: boolean;
}

export interface VisitItemInput {
  id?: string | null;
  kind: VisitItemKind;
  product_id: string | null;
  variant_id: string | null;
  name: string;
  dose?: string | null;
  days?: number | null;
  instructions?: string | null;
  quantity: number;
  unit?: string | null;
}

export interface SaveVisitInput {
  id: string;
  updated_at: string;
  doctor_id: string | null;
  complaint: string | null;
  vitals: Vitals | null;
  diagnosis: string | null;
  notes: string | null;
  advice: string | null;
  follow_up: string | null;
  items: VisitItemInput[];
}

/** Something the doctor can order from this hospital. */
export interface VisitChoice {
  product_id: string | null;
  variant_id: string | null;
  name: string;
  unit: string | null;
  price: number;
  /** Null when it holds no stock (a test, a procedure). */
  stock: number | null;
}

export interface VisitFormData {
  doctors: { id: string; name: string }[];
  /** The doctor this login is linked to. */
  me?: string | null;
  medicine: VisitChoice[];
  test: VisitChoice[];
  procedure: VisitChoice[];
  /** Names written before that aren't sold here, to pick instead of retyping. */
  written: Record<VisitItemKind, string[]>;
}

export interface PatientRecordDto {
  patient: VisitPatientDto;
  visits: VisitDto[];
  tests: {
    id: string; /** The bill that ordered it, so a visit can show its own results. */ sale_id?: string | null;
    test_name: string; token_number: string; status: string; created_at: string; notes: string | null;
    results: { name: string; value: string | null; unit: string | null; normal_range: string | null }[];
  }[];
  bills: { id: string; receipt_number: string | null; total: number; created_at: string; lines: string[] }[];
  /** Recorded stays (lib/admissions), newest first. */
  stays?: { id: string; number: number; status: string; ward: string | null; bed: string | null; reason: string | null; admitted_at: string; discharged_at: string | null; notes: { text: string; created_at: string }[] }[];
  discharges: { id: string; number: string | null; discharged_at: string; procedures: string[]; notes: string | null }[];
}

/** An order as a counter sees it: what to give, and nothing about why. */
export interface CounterOrderDto {
  id: string;
  number: string;
  created_at: string;
  doctor_name: string | null;
  patient: VisitPatientDto;
  items: VisitItemDto[];
  /** Lines this person's role can't see, by kind. */
  hidden: Partial<Record<VisitItemKind, number>>;
  bills: string[];
}

export interface UnbilledOrderDto { id: string; number: string; patient_name: string; created_at: string; cancelled: boolean }

type Done = { ok: true } | { ok: false; error: string };
export interface StartVisitInput {
  patient_id: string;
  doctor_id?: string | null;
  /** A second visit on the same day, instead of carrying on with the open one. */
  force_new?: boolean;
  /** The patient is already with the doctor, so they don't join the waiting list. */
  in_room?: boolean;
}
export type StartVisitResult =
  | { ok: true; id: string; number: string; /** Carried on with one already open today. */ existing: boolean }
  | { ok: false; error: string };

/** Each app passes its own: server actions on the web, `rpc()` on a terminal. */
export interface VisitsApi {
  list: (input: { from: string | null; to: string | null; q: string }) => Promise<VisitRowDto[]>;
  start: (input: StartVisitInput) => Promise<StartVisitResult>;
  get: (id: string) => Promise<VisitDto | null>;
  save: (input: SaveVisitInput) => Promise<{ ok: true; visit: VisitDto } | { ok: false; error: string }>;
  setStatus: (id: string, status: VisitStatus) => Promise<Done>;
  /** Today's patients not finished with yet, every doctor's. */
  queue: () => Promise<QueueDto>;
  /** Take the next patient. Refused when another doctor already has them. */
  call: (id: string) => Promise<Done>;
  /** Finished with, or back on the waiting list. */
  finish: (id: string, seen: boolean) => Promise<Done>;
  /** Out for tests: they come back to the front of the queue once the results are in. */
  sendForTests?: (id: string) => Promise<Done>;
  /** Called and not there: after everyone still waiting. */
  notHere?: (id: string) => Promise<Done>;
  record: (patientId: string) => Promise<PatientRecordDto | null>;
  formData: () => Promise<VisitFormData>;
  /** A4 through whatever this app prints A4 with. */
  printA4: (html: string, name: string) => Promise<void> | void;
  /** Open the till on this order number. */
  openTill?: (number: string) => void;
  /** Open the ward page to admit this patient. */
  admit?: (patientId: string, visitId: string) => void;
  /** Session packages and photos, for a hospital that has them. */
  sessions?: SessionsApi;
  /** The 80mm roll. */
  printSlip: (html: string) => Promise<void> | void;
}

const RECENT = "ucu.visitDoctor";
/** The doctor last chosen on this computer: a consulting room usually has one. */
export function lastDoctor(): string | null {
  try { return localStorage.getItem(RECENT); } catch { return null; }
}
export function rememberDoctor(id: string | null): void {
  try { if (id) localStorage.setItem(RECENT, id); } catch { /* private window */ }
}
