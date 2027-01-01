/**
 * A khata two sides share: what one asks the other, and how it is shown.
 *
 * The one rule: an entry that helps whoever wrote it waits for the other side;
 * one that doesn't counts at once. No answer = it goes on waiting.
 *
 * Pure. COPIED VERBATIM to the desktop and the phone.
 */
export type KhataRequestKind = "payment" | "dispute" | "correction";
export type KhataRequestStatus = "waiting" | "accepted" | "rejected" | "withdrawn" | "done";

export interface KhataRequestDto {
  id: string;
  kind: KhataRequestKind;
  status: KhataRequestStatus;
  party_id: string;
  person: string;
  /** The line it is about; null for a payment. */
  line_ref: string | null;
  title: string;
  old_amount: number | null;
  amount: number;
  /** yyyy-mm-dd */
  date: string;
  old_date: string | null;
  note: string | null;
  photo_url: string | null;
  answer: string | null;
  created_at: string;
  answered_at: string | null;
  /** A payment of the same size already on the khata around that day, which may be the same money. */
  similar?: { amount: number; date: string } | null;
}
/** Which khatas are shared. `live`: with someone who can answer now. Otherwise only entries up to `seen_until` are locked. */
export interface KhataLock { party_id: string; live: boolean; seen_until: string | null }

/** Whose move it is. The person asks about payments and lines, the store about corrections. */
export const waitsForStore = (r: Pick<KhataRequestDto, "kind" | "status">) => r.status === "waiting" && r.kind !== "correction";
export const waitsForPerson = (r: Pick<KhataRequestDto, "kind" | "status">) => r.status === "waiting" && r.kind === "correction";

export function entryLocked(locks: KhataLock[], partyId: string | null | undefined, createdAt?: string | null): boolean {
  const l = partyId ? locks.find((x) => x.party_id === partyId) : undefined;
  if (!l) return false;
  return l.live || (!!l.seen_until && (!createdAt || new Date(createdAt) <= new Date(l.seen_until)));
}

/**
 * One name for a line on every screen. A bill is named by the bill: its khata
 * row can be replaced when it is edited.
 */
export function lineRef(l: { key: string; sale_id?: string | null; purchase_id?: string | null }): string {
  if (l.key.startsWith("d-")) {
    if (l.sale_id) return `sale:${l.sale_id}`;
    if (l.purchase_id) return `purchase:${l.purchase_id}`;
  }
  return l.key;
}
/** Lines the Correct form can change. A bill is changed on the bill itself, a return or cheque on its own page. */
export const canCorrectLine = (l: { key: string; sale_id?: string | null; purchase_id?: string | null }) =>
  /^(d|r|p)-/.test(l.key) && !l.sale_id && !l.purchase_id;

interface Line { key: string; date: string; title: string; detail: string; charge: number; paid: number; balance: number }
export type WithChanges<T> = T & {
  /** Newest first: corrections made, asked or refused, and what the person said of the line. */
  changes?: KhataRequestDto[];
  /** The line itself is gone; it is listed so what was there can still be read. */
  gone?: boolean;
};

/** The lines (NEWEST FIRST) with what was changed or said about each, and the cancelled ones put back where they stood. */
export function withChanges<T extends Line>(lines: T[], requests: KhataRequestDto[], refOf: (l: T) => string = lineRef): WithChanges<T>[] {
  const about = new Map<string, KhataRequestDto[]>();
  for (const r of requests) {
    if (!r.line_ref || r.status === "withdrawn") continue;
    about.set(r.line_ref, [...(about.get(r.line_ref) ?? []), r]);
  }
  if (!about.size) return lines;
  const newest = (a: KhataRequestDto, b: KhataRequestDto) => b.created_at.localeCompare(a.created_at);
  const out: WithChanges<T>[] = lines.map((l) => {
    const ref = refOf(l), mine = about.get(ref);
    about.delete(ref);
    return mine ? { ...l, changes: mine.sort(newest) } : l;
  });
  for (const [ref, mine] of about) {
    mine.sort(newest);
    const last = mine.find((r) => r.kind === "correction" && (r.status === "done" || r.status === "accepted"));
    if (!last) continue;
    const at = out.findIndex((l) => l.date <= last.date);
    const i = at < 0 ? out.length : at;
    out.splice(i, 0, {
      key: `gone-${ref}`, date: last.date, kind: "debt", title: last.title, detail: "", account: null, charge: 0, paid: 0,
      balance: out[i]?.balance ?? 0, payment_ids: [], receipt_id: null, changes: mine, gone: true,
    } as unknown as WithChanges<T>);
  }
  return out;
}

export const MAX_REASON = 300;

/** Someone who said yes in the app to the ledger this store shared, matched only by a phone number nobody proved. */
export interface PersonAsking { id: string; party_id: string; /** The store's own name for them. */ person: string; /** Their name in the app, and part of their email or number. */ who: string }
