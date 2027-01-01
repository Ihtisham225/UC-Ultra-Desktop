/**
 * How a customer, supplier or patient signs in to the phone app: which phone
 * number or email names them, and the message a store sends them.
 *
 * Pure, and COPIED verbatim to the desktop, whose Share login window reads the
 * same shapes.
 */

import type { KhataRequestDto } from "@/lib/khata-requests";

export type PersonKind = "customer" | "supplier" | "patient";

/** The country a store's local numbers belong to, by its currency. Shared currencies are left out. */
const DIAL: Record<string, string> = {
  PKR: "92", GBP: "44", AED: "971", SAR: "966", KWD: "965", BHD: "973", OMR: "968", QAR: "974", JOD: "962",
  EGP: "20", INR: "91", NGN: "234", KES: "254", ZAR: "27", BRL: "55", MXN: "52", USD: "1",
};
const DIALS = [...new Set(Object.values(DIAL))];
export const dialCodeFor = (currency: string | null | undefined): string | null => DIAL[(currency ?? "").toUpperCase()] ?? null;

const whole = (d: string) => (d.length >= 10 && d.length <= 15 && !d.startsWith("0") ? d : "");

/**
 * A stored number in full international digits, "" when it can't be told.
 *
 * ⚠️ One sign-in serves every store, so a local number is not enough: the same
 * eight digits belong to two different people in Kuwait and Bahrain. Never
 * compare these with `partyPhoneKey`, which only tells numbers in ONE store apart.
 */
export function phoneKeyOf(raw: string | null | undefined, dial: string | null): string {
  const text = (raw ?? "").trim();
  let d = text.replace(/\D/g, "");
  if (text.startsWith("+")) return whole(d);
  if (d.startsWith("00")) return whole(d.slice(2));
  // A Pakistani mobile reads the same whatever the store's currency.
  if (/^03\d{9}$/.test(d)) return `92${d.slice(1)}`;
  if (!dial) return "";
  if (d.startsWith(dial) && d.length >= dial.length + 8) return whole(d);
  d = d.replace(/^0/, "");
  return d.length >= 7 ? whole(dial + d) : "";
}

export const emailKeyOf = (raw: string | null | undefined): string => {
  const e = (raw ?? "").trim().toLowerCase();
  return e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : "";
};

/** What someone may have meant by the number they typed to sign in. */
export function typedPhoneKeys(raw: string): string[] {
  const text = raw.trim(), d = text.replace(/\D/g, "");
  if (text.startsWith("+") || d.startsWith("00") || /^03\d{9}$/.test(d)) return [phoneKeyOf(text, null)].filter(Boolean);
  return [...new Set([whole(d), ...DIALS.map((c) => phoneKeyOf(text, c))])].filter(Boolean);
}

export const MIN_PASSWORD = 8;
export function passwordProblem(next: string): string | null {
  if (next.length < MIN_PASSWORD) return `The new password needs at least ${MIN_PASSWORD} characters.`;
  return next.length > 100 ? "That password is too long." : null;
}

export type ShareLoginResult =
  | {
      ok: true;
      name: string;
      /** "password" = a new password is in the message; "link" = they have their own, so only this store's link is. */
      sent: "password" | "link";
      sign_in: string;
      /** ⚠️ Shown once, never stored readable. */
      password: string | null;
      link: string;
      message: string;
      /** Where the message goes, full international digits; null when they have no phone. */
      whatsapp_to: string | null;
      email: string | null;
      /** They use the app, so it waits for them there and no message is needed. */
      in_app: boolean;
    }
  | { ok: false; error: string };

export interface PersonLoginState {
  /** "none" = not shared yet; "invited" = has not opened this store's link; "asking" = said yes in the app, and the store has to say if it is them; "removed" = they said it isn't them. */
  status: "none" | "invited" | "asking" | "active" | "removed";
  /** They have a password of their own, so sharing again sends only the link. */
  has_password: boolean;
  /** A confirmed email: they reset a forgotten password themselves. */
  can_reset_alone: boolean;
}

/** How the Share login window reaches the server: actions on the web, rpc on the desktop. */
export interface PersonLoginApi {
  state: (kind: PersonKind, id: string) => Promise<PersonLoginState>;
  share: (kind: PersonKind, id: string, newPassword?: boolean) => Promise<ShareLoginResult>;
  stop: (kind: PersonKind, id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}
export interface PersonToShare { kind: PersonKind; id: string; name: string }

/** ⚠️ Read inside the phone app's world: nothing here may mention a plan or a price. */
export function shareMessage(m: { name: string; store: string; patient: boolean; link: string; signIn: string; password: string | null; /** They open their own store with this email. */ ownStore?: boolean }): string {
  const what = m.patient ? "your visits, prescriptions and reports" : "your account, bills and payments";
  const lines = [`Assalam-o-Alaikum ${m.name},`, "", `${m.store} has shared ${what} with you on the UC Ultra app. It is free.`, ""];
  if (m.password) {
    lines.push(`1. Get the app: ${m.link}`, `2. Sign in with: ${m.signIn}`, `3. Password: ${m.password}`, "", "You will choose your own password the first time. Please don't share this message.");
  } else {
    lines.push(`Open this link on your phone to add ${m.store}:`, m.link, "", m.ownStore ? `Sign in the way you open your own store: ${m.signIn}, with Google, Apple or your password.` : `Sign in with ${m.signIn} and the password you already use.`);
  }
  return lines.join("\n");
}

/** What a person sees of one store. */
export interface PeopleStoreDto {
  link: string;
  kind: "party" | "patient";
  store: { name: string; phone: string | null; address: string | null; logo_url: string | null; currency: string };
  name: string;
  /** False while the store can't be opened right now. */
  available: boolean;
  balances: PeopleBalance[];
  /** A patient's next visit, yyyy-mm-dd. */
  next_visit: string | null;
}
export interface PeopleBalance { owes: "you" | "them" | "nobody"; amount: number }
export interface PeopleLine {
  key: string; date: string; title: string; detail: string; charge: number; paid: number; balance: number;
  /** The line's name for "Not right" (lib/khata-requests). */
  ref?: string;
  changes?: KhataRequestDto[];
  /** Taken off the account, listed with what it said. */
  gone?: boolean;
}
export interface PeopleBook extends PeopleBalance {
  /** Whose debt the running balance counts: "you" = above zero, you owe the store. */
  side: "you" | "them";
  /** Newest first. */
  lines: PeopleLine[];
}
export interface PeopleBill { id: string; number: string | null; at: string; total: number; paid: number; lines: string[] }
export interface PeopleLedgerDto {
  store: PeopleStoreDto["store"];
  name: string;
  books: PeopleBook[];
  bills: PeopleBill[];
  /** What the store bought from them. */
  supplied: PeopleBill[];
  /** What either side asked about this account, newest first. */
  requests?: KhataRequestDto[];
  /** They owe something here, so "I paid" makes sense. */
  can_pay?: boolean;
}
