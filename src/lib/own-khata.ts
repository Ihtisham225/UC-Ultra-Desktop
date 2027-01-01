/**
 * A khata between two people, with no store in it: a friend, family, work.
 *
 * The one rule, as on a store's khata (lib/khata-requests): what helps whoever
 * wrote it waits for the other side; what doesn't counts at once. So "I gave"
 * waits and "I got" counts. No answer = it goes on waiting.
 *
 * Pure. COPIED VERBATIM to the phone.
 */
import type { PeopleBalance } from "@/lib/people-login";

export const KHATA_LABELS = ["friend", "family", "work", "other"] as const;
export type KhataLabel = (typeof KHATA_LABELS)[number];
export type KhataSide = "owner" | "other";
export type OwnKhataStatus = "alone" | "invited" | "asking" | "shared" | "stopped";
export type EntryStatus = "counted" | "waiting" | "rejected" | "withdrawn";

interface Written { side: string; gave: boolean }
/** Above zero: the amount adds to what the other owes `me`. */
export const signFor = (e: Written, me: KhataSide): 1 | -1 => ((e.side === me) === e.gave ? 1 : -1);

/** What the other owes `me`, from the entries that count. Below zero, I owe them. */
export function standing(entries: (Written & { amount: number; status: string })[], me: KhataSide): number {
  return Math.round(entries.reduce((n, e) => n + (e.status === "counted" ? signFor(e, me) * e.amount : 0), 0) * 100) / 100;
}
export const entryWaits = (shared: boolean, gave: boolean) => shared && gave;
/** A correction by `by` from one amount to another. */
export const changeWaits = (shared: boolean, e: Written, by: KhataSide, from: number, to: number) => shared && (to - from) * signFor(e, by) > 0.004;
/** Free to edit and delete: nobody else has seen it. What both saw stays locked after sharing stops. */
export const entryFree = (k: { status: string; stopped_at: string | null }, createdAt: string) =>
  k.status !== "shared" && (!k.stopped_at || createdAt > k.stopped_at);

export const balanceFrom = (n: number): PeopleBalance => ({ owes: Math.abs(n) < 0.005 ? "nobody" : n > 0 ? "them" : "you", amount: Math.abs(n) });

// ---- what the phone is sent ----

export interface OwnChangeDto {
  id: string;
  by: "you" | "them";
  from: number;
  to: number;
  reason: string;
  status: "waiting" | "accepted" | "rejected" | "done";
  answer: string | null;
  at: string;
}
export interface OwnLineDto {
  id: string;
  date: string;
  /** From the reader's side, whoever wrote it. */
  gave: boolean;
  by: "you" | "them";
  amount: number;
  note: string | null;
  status: EntryStatus;
  answer: string | null;
  /** What was left after it. Null while it doesn't count. */
  balance: PeopleBalance | null;
  changes: OwnChangeDto[];
  /** What the reader may do with it now. */
  can: { answer: boolean; take_back: boolean; edit: boolean; correct: boolean };
}
export interface OwnKhataDto {
  id: string;
  name: string;
  /** The reader started it. */
  mine: boolean;
  status: OwnKhataStatus;
  currency: string;
  label: KhataLabel | null;
  phone: string | null;
  email: string | null;
  balance: PeopleBalance;
  /** Entries and corrections waiting for the reader. */
  waiting: number;
  /** "asking": who opened the invitation. */
  asking: string | null;
  /** Whoever it was sent to said it isn't them. */
  declined: boolean;
  /** Nothing new can be written: it ended, or it is kept beside a shared one. */
  closed: "stopped" | "paired" | null;
}
export interface OwnKhataPage extends OwnKhataDto {
  /** Newest first. */
  lines: OwnLineDto[];
  reminder: ReminderState | null;
}

export interface OwnInviteDto { id: string; from: string }
/** How they hear that a ledger was added with them. Neither: they aren't on the app, so it takes the link in a message. */
export type ToldDto = { in_app: boolean; emailed: boolean; message: string; whatsapp_to: string | null };
/** The reader's own store already shares its ledger with the other: one account, or a separate one? */
export interface SameStore { same?: string }

// ---- reminders ----

export const REMIND_EVERY = ["once", "day", "week", "month"] as const;
export type RemindEvery = (typeof REMIND_EVERY)[number];
export interface ReminderState {
  /** What the other owes now; 0 = nothing to remind of. */
  owed: number;
  every: RemindEvery | null;
  /** yyyy-mm-dd */
  next_on: string | null;
  sent_today: boolean;
}
/** The day after `day` a repeating reminder goes again. The 31st stays the last day of a shorter month. */
export function nextReminder(day: string, every: RemindEvery): string | null {
  if (every === "once") return null;
  const d = new Date(`${day}T00:00:00.000Z`);
  if (every === "month") {
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 0)).getUTCDate();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, Math.min(d.getUTCDate(), last))).toISOString().slice(0, 10);
  }
  return new Date(d.getTime() + (every === "week" ? 7 : 1) * 86_400_000).toISOString().slice(0, 10);
}

// ---- two records of one account ----

export interface CompareLine { key: string; date: string; title: string; /** Above zero: adds to what the other owes the reader. */ amount: number }
export interface CompareDto {
  id: string;
  name: string;
  other: string;
  currency: string;
  /** What the shared account says, and what their own record says. */
  shared: PeopleBalance;
  yours: PeopleBalance;
  /** yours − shared, as the reader is owed. 0 = they agree. */
  difference: number;
  matched: number;
  /** The record beside it is the other one's, which they invited the reader to see. */
  theirs: boolean;
  /** Missing from the shared one, but already written there and waiting for an answer. */
  asked: CompareLine[];
  only_yours: CompareLine[];
  only_shared: CompareLine[];
}
export interface PairChoice { kind: "khata" | "party"; id: string; name: string; /** The store it is in, for a party of their own business. */ store: string | null; balance: PeopleBalance; /** Same phone or email. */ likely: boolean }
