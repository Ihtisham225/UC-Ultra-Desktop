/**
 * How each cheque was paid — Reports → Cheques → Statement, and the page the
 * shop prints for the person whose cheque it is.
 *
 * Everything is worked out here from the cheques themselves, so the screen, the
 * print, the CSV and the phone can't disagree. A cheque always splits whole:
 * amount = paid in parts + cleared by the bank + bounced + still left.
 *
 * Pure. ⚠️ COPIED verbatim to the desktop and the phone, and pinned by the
 * desktop's `cheque-statement.test.ts`.
 */
import { fmtDate, fmtDateTime } from "@/lib/date-format";
import { printHeadHtml } from "./print-header";

export interface ChequeStatementPayment {
  id: string;
  /** yyyy-mm-dd */
  date: string;
  amount: number;
  account_name: string | null;
  notes: string | null;
}

export interface ChequeStatementRow {
  id: string;
  number: string;
  bank: string | null;
  direction: "received" | "issued";
  amount: number;
  /** The date written on the cheque, yyyy-mm-dd. */
  cheque_date: string;
  status: "pending" | "cleared" | "bounced";
  /** yyyy-mm-dd it cleared or bounced, if it has. */
  settled_on: string | null;
  /** The account the bank cleared it into (or out of). */
  account_name: string | null;
  party_id: string | null;
  /** May be empty: a cheque can be added with no name. */
  party: string;
  party_number: number | null;
  phone: string | null;
  /** Oldest first. */
  payments: ChequeStatementPayment[];
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/* ---------- One cheque ---------- */

export interface ChequeLine {
  key: string;
  date: string | null;
  label: string;
  note: string | null;
  /** Null on a bounce: no money moved. */
  amount: number | null;
  /** Left on the cheque after this line. */
  left: number;
}

export interface ChequeStory {
  lines: ChequeLine[];
  paid: number;
  bank: number;
  bounced: number;
  left: number;
  state: "waiting" | "part" | "paid" | "cleared" | "bounced";
  /** "Paid in full", "30,000.00 left"… */
  stateLabel: string;
}

type Amount = (n: number) => string;

export function chequeStory(c: ChequeStatementRow, amt: Amount = plainAmount): ChequeStory {
  let left = c.amount;
  const lines: ChequeLine[] = c.payments.map((p) => {
    left = Math.max(0, r2(left - p.amount));
    return { key: p.id, date: p.date, label: p.account_name ?? "Payment", note: p.notes, amount: p.amount, left };
  });
  const paid = r2(c.payments.reduce((a, p) => a + p.amount, 0));
  const rest = left;
  const base = { lines, paid, bank: 0, bounced: 0, left: 0 };
  if (c.status === "bounced") {
    lines.push({ key: "bounced", date: c.settled_on, label: "Cheque bounced", note: null, amount: null, left: rest });
    return { ...base, bounced: rest, state: "bounced", stateLabel: paid > 0 ? `Bounced, ${amt(rest)} not paid` : "Bounced" };
  }
  if (c.status === "cleared") {
    if (rest === 0) return { ...base, state: "paid", stateLabel: "Paid in full" };
    lines.push({ key: "bank", date: c.settled_on, label: "Cleared by the bank", note: c.account_name, amount: rest, left: 0 });
    return { ...base, bank: rest, state: "cleared", stateLabel: paid > 0 ? "Paid in full" : "Cleared by the bank" };
  }
  return { ...base, left: rest, state: paid > 0 ? "part" : "waiting", stateLabel: paid > 0 ? `${amt(rest)} left` : "Not paid yet" };
}

/* ---------- Finding cheques ---------- */

export interface ChequePerson {
  /** The party's id, or "name:…" for a name typed on a cheque that is on no register. */
  id: string;
  name: string;
  phone: string | null;
  party_number: number | null;
}

const nameKey = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
export const NO_NAME = "No name";

/**
 * Whose cheque each one is. A typed name joins the person of exactly that name,
 * unless two people share it; then it stays on its own rather than being given
 * to the wrong one.
 */
export function chequePeople(rows: ChequeStatementRow[]) {
  const byName = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!r.party_id) continue;
    const k = nameKey(r.party);
    byName.set(k, (byName.get(k) ?? new Set()).add(r.party_id));
  }
  const keyOf = (r: ChequeStatementRow): string => {
    if (r.party_id) return r.party_id;
    const k = nameKey(r.party);
    const same = byName.get(k);
    return same?.size === 1 ? [...same][0] : `name:${k}`;
  };
  const people = new Map<string, ChequePerson>();
  // Registered people first, so a typed name never hides their phone and ID.
  for (const r of [...rows].sort((a, b) => Number(!a.party_id) - Number(!b.party_id))) {
    const id = keyOf(r);
    if (!people.has(id)) people.set(id, { id, name: r.party.trim() || NO_NAME, phone: r.phone, party_number: r.party_number });
  }
  return { keyOf, people: [...people.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}

export type ChequeWay = "all" | "received" | "issued";
export type ChequeStateFilter = "all" | "open" | "paid" | "bounced";

export interface ChequeQuery {
  person: string;
  cheque: string;
  way: ChequeWay;
  state: ChequeStateFilter;
  /** Dates written on the cheques, inclusive; null = every date. */
  range: { from: string; to: string } | null;
}

/** The cheques asked for, by the date written on them. One picked cheque ignores the way and state filters. */
export function findCheques(rows: ChequeStatementRow[], keyOf: (r: ChequeStatementRow) => string, q: ChequeQuery): ChequeStatementRow[] {
  return rows
    .filter((r) => {
      if (q.cheque ? r.id !== q.cheque : q.person && keyOf(r) !== q.person) return false;
      if (q.range && (r.cheque_date < q.range.from || r.cheque_date > q.range.to)) return false;
      if (q.cheque) return true;
      if (q.way !== "all" && r.direction !== q.way) return false;
      return q.state === "all" || (q.state === "open" ? r.status === "pending" : q.state === "paid" ? r.status === "cleared" : r.status === "bounced");
    })
    .sort((a, b) => a.cheque_date.localeCompare(b.cheque_date) || a.number.localeCompare(b.number));
}

export interface ChequeTotals { count: number; amount: number; paid: number; bank: number; bounced: number; left: number }

/** ⚠️ Received and given cheques are money going opposite ways: never add the two together. */
export function chequeTotals(rows: ChequeStatementRow[], direction: "received" | "issued"): ChequeTotals {
  const t: ChequeTotals = { count: 0, amount: 0, paid: 0, bank: 0, bounced: 0, left: 0 };
  for (const r of rows) {
    if (r.direction !== direction) continue;
    const s = chequeStory(r);
    t.count += 1;
    t.amount = r2(t.amount + r.amount);
    t.paid = r2(t.paid + s.paid);
    t.bank = r2(t.bank + s.bank);
    t.bounced = r2(t.bounced + s.bounced);
    t.left = r2(t.left + s.left);
  }
  return t;
}

/** Lines of the totals box, leaving out what didn't happen. */
export function totalLines(t: ChequeTotals): { label: string; amount: number; strong?: boolean }[] {
  return [
    { label: t.count === 1 ? "Cheque amount" : `${t.count} cheques`, amount: t.amount },
    ...(t.paid > 0 || t.bank === 0 ? [{ label: "Paid in parts", amount: t.paid }] : []),
    ...(t.bank > 0 ? [{ label: "Cleared by the bank", amount: t.bank }] : []),
    ...(t.bounced > 0 ? [{ label: "Bounced", amount: t.bounced }] : []),
    { label: "Left to pay", amount: t.left, strong: true },
  ];
}

/* ---------- CSV ---------- */

export interface ChequeCsvRow { cheque: ChequeStatementRow; line: ChequeLine | null; state: string }

/** One row per payment; a cheque with none still has a row of its own. */
export const chequeCsvRows = (rows: ChequeStatementRow[]): ChequeCsvRow[] =>
  rows.flatMap((cheque): ChequeCsvRow[] => {
    const s = chequeStory(cheque);
    return s.lines.length ? s.lines.map((line) => ({ cheque, line, state: s.stateLabel })) : [{ cheque, line: null, state: s.stateLabel }];
  });

/* ---------- Print ---------- */

/** Grouped, 2dp, no currency — it is named once, in the totals. */
export function plainAmount(n: number): string {
  return Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const esc = (v: unknown) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/**
 * The statement as one slip. It is laid out for the 80mm roll and carries the
 * marker classes lib/receipt-paper restyles, so A4 and A5 say the same thing.
 */
export function buildChequeStatementHtml(args: {
  shop: { name: string; phone?: string | null; address?: string | null };
  currency: string;
  rows: ChequeStatementRow[];
  /** Set when the statement is one person's: they head it, instead of each cheque naming them. */
  person: ChequePerson | null;
  range: { from: string; to: string } | null;
}): string {
  const { shop, currency, rows, person, range } = args;
  const row = (label: string, value: string, cls = "") => `<div class="row ${cls}"><span>${esc(label)}</span><span class="v">${esc(value)}</span></div>`;

  const cheque = (c: ChequeStatementRow) => {
    const s = chequeStory(c);
    const who = c.party.trim() || NO_NAME;
    const lines = s.lines
      .map((l) => `<tr>
        <td class="c-date">${l.date ? esc(fmtDate(l.date)) : ""}</td>
        <td class="c-by">${esc(l.label)}${l.note ? `<div class="note">${esc(l.note)}</div>` : ""}</td>
        <td class="num">${l.amount === null ? "" : plainAmount(l.amount)}</td>
        <td class="num">${plainAmount(l.left)}</td>
      </tr>`)
      .join("");
    return `<section class="chq">
      <div class="chq-head"><span>Cheque #${esc(c.number)}</span><span>${plainAmount(c.amount)}</span></div>
      <div class="chq-sub">${esc([c.bank, `dated ${fmtDate(c.cheque_date)}`, c.direction === "received" ? (person ? "received" : `from ${who}`) : person ? "given" : `to ${who}`].filter(Boolean).join(" · "))}</div>
      ${lines ? `<table class="pay"><thead><tr><th class="c-date">Date</th><th class="c-by">Paid by</th><th class="num">Amount</th><th class="num">Left</th></tr></thead><tbody>${lines}</tbody></table>` : ""}
      <div class="chq-state">${esc(s.stateLabel)}</div>
    </section>`;
  };

  const sums = (["received", "issued"] as const)
    .map((d) => ({ d, t: chequeTotals(rows, d) }))
    .filter(({ t }) => t.count > 0);
  const totals = sums
    .map(({ d, t }) => `<div class="sums">
      ${sums.length > 1 ? `<div class="row way"><span>${d === "received" ? "Cheques received" : "Cheques given"}</span></div>` : ""}
      ${totalLines(t).map((l) => row(l.label, l.strong ? `${currency} ${plainAmount(l.amount)}` : plainAmount(l.amount), l.strong ? "total" : "")).join("")}
    </div>`)
    .join("");

  return `<!doctype html><html><head><meta charset="utf-8" /><title>Cheque statement</title>
<style>
  @page { size: 80mm auto; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; max-width: 80mm; color: #000; background: #fff;
    font-family: Arial, Helvetica, "Segoe UI", sans-serif; font-weight: 700; font-variant-numeric: tabular-nums; }
  .slip { container-type: inline-size; padding: 4mm 3mm 6mm; font-size: 12px; line-height: 1.45; }
  .c { text-align: center; }
  .t { font-size: 18px; text-transform: uppercase; letter-spacing: .04em; }
  .s { font-size: 12px; }
  .doc { text-align: center; margin: 6px 0; padding: 3px 0; border-top: 1px dashed #000; border-bottom: 1px dashed #000; font-size: 14px; }
  .row { display: flex; justify-content: space-between; gap: 8px; }
  .row .v { text-align: right; }
  .sums .v { white-space: nowrap; }
  .chq { border-top: 1px dashed #000; margin-top: 6px; padding-top: 5px; break-inside: avoid; }
  .chq-head { display: flex; justify-content: space-between; gap: 8px; font-size: 1.12em; font-weight: 700; break-after: avoid; }
  .chq-sub { font-size: .92em; break-after: avoid; }
  .chq-state { text-align: right; margin-top: 2px; font-weight: 700; }
  table.pay { width: 100%; border-collapse: collapse; margin: 3px 0; font-size: .92em; }
  table.pay th, table.pay td { text-align: left; vertical-align: top; padding: 2px 4px 2px 0; }
  table.pay th { border-bottom: 1px solid #000; }
  table.pay .num { text-align: right; white-space: nowrap; width: 1%; padding-right: 0; padding-left: 5px; }
  table.pay .c-date { white-space: nowrap; width: 1%; }
  table.pay .c-by { overflow-wrap: anywhere; }
  .note { font-size: .92em; }
  .sums { border-top: 1px dashed #000; margin-top: 8px; padding-top: 5px; }
  .sums .total { font-size: 14px; border-top: 1px solid #000; margin-top: 3px; padding-top: 3px; }
  /* A sheet has room the roll doesn't. Goes by the slip's own width, not the
     paper's: a roll slip printed on a wide sheet is still 80mm wide. */
  @container (min-width: 120mm) {
    .chq { margin-top: 4mm; padding-top: 3mm; border-top: 1px solid #000; }
    table.pay th, table.pay td { padding: 1.4mm 5mm 1.4mm 2mm; }
    table.pay .num { padding: 1.4mm 2mm 1.4mm 8mm; min-width: 34mm; }
    .sums { border-top: 0; }
  }
</style></head><body><div class="slip">
  <div class="c">
    ${printHeadHtml(shop.name, (n) => `<div class="t">${n}</div>`)}
    ${shop.address ? `<div class="s">${esc(shop.address)}</div>` : ""}
    ${shop.phone ? `<div class="s">${esc(shop.phone)}</div>` : ""}
  </div>
  <div class="doc">CHEQUE STATEMENT</div>
  <div class="meta">
    ${person ? row("Name", person.name) : ""}
    ${person?.party_number ? row("ID", `#${person.party_number}`) : ""}
    ${person?.phone ? row("Phone", person.phone) : ""}
    ${range ? row("Cheques dated", `${fmtDate(range.from)} – ${fmtDate(range.to)}`) : ""}
    ${row("Printed", fmtDateTime(new Date()))}
  </div>
  ${rows.map(cheque).join("")}
  ${totals}
</div><script>window.onload = function () { window.focus(); window.print(); };</script></body></html>`;
}
