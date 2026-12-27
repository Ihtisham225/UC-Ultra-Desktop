import { businessWords } from "./business-word";
import { printHeadHtml } from "./print-header";
/**
 * The return slip — printed on the till's 80mm roll and sent on WhatsApp, the
 * same two ways a sale receipt goes out. Pure (no React, no server) so the
 * desktop can carry an identical copy: `src/lib/return-receipt.ts` there.
 * Keep the two in step.
 */

/**
 * What the shop prints on its return slip (Settings → Receipt → Return receipt).
 * Stored on `shops.return_receipt`; a shop that never set it gets the defaults
 * below, which are what the slip always printed.
 */
export interface ReturnReceiptOptions {
  show_logo: boolean;
  show_customer: boolean;
  show_previous_balance: boolean;
  show_reason: boolean;
  show_notes: boolean;
  /** The shop's own customer fields (lib/party-fields) to print, by id. */
  field_ids: string[];
}

/** Anything stored → clean options. `legacyBalance` is the sale receipt's switch, which used to govern both. */
export function normalizeReturnReceiptOptions(raw: unknown, legacyBalance = false): ReturnReceiptOptions {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Partial<Record<keyof ReturnReceiptOptions, unknown>>;
  const flag = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
  return {
    show_logo: flag(o.show_logo, false),
    show_customer: flag(o.show_customer, true),
    show_previous_balance: flag(o.show_previous_balance, legacyBalance),
    show_reason: flag(o.show_reason, true),
    show_notes: flag(o.show_notes, true),
    field_ids: Array.isArray(o.field_ids)
      ? [...new Set(o.field_ids.filter((x): x is string => typeof x === "string" && /^[\w-]{1,40}$/.test(x)))].slice(0, 12)
      : [],
  };
}

export interface ReturnSlip {
  return_number: string | null;
  created_at: string;
  sale_receipt_number: string | null;
  refund_method: string;
  account_name: string | null;
  reason: string | null;
  notes: string | null;
  items_total: number;
  deduction: number;
  total_refund: number;
  /** The customer's khata balance when the return was taken (snapshot). */
  previous_balance?: number | null;
  /** Settings → Receipt → previous balance. */
  show_previous_balance?: boolean;
  /** The refund went onto the customer's khata, not out of the till. */
  credited_to_ledger?: boolean;
  customer: { name: string; phone: string | null } | null;
  /** The customer's own-field answers chosen for the slip (label + value), already filtered. */
  customer_fields?: { label: string; value: string }[];
  /** Settings → Receipt → Return receipt. Missing = the defaults (older servers). */
  options?: ReturnReceiptOptions;
  items: { product_name: string; quantity: number; unit_price: number; line_total: number }[];
  shop: {
    name: string;
    address: string | null;
    phone: string | null;
    currency: string;
    receipt_header: string | null;
    receipt_footer: string | null;
    logo_url?: string | null;
  };
}

/** The options a slip prints with (defaults when an older server sent none). */
export const slipOptions = (r: Pick<ReturnSlip, "options" | "show_previous_balance">): ReturnReceiptOptions =>
  r.options ?? normalizeReturnReceiptOptions(null, !!r.show_previous_balance);

/** The customer rows the slip prints, after the shop's choices. */
export function slipCustomerRows(r: ReturnSlip): { label: string; value: string }[] {
  const o = slipOptions(r);
  const rows: { label: string; value: string }[] = [];
  if (o.show_customer && r.customer) {
    rows.push({ label: "Customer", value: r.customer.name });
    if (r.customer.phone) rows.push({ label: "Phone", value: r.customer.phone });
  }
  if (r.customer) rows.push(...(r.customer_fields ?? []));
  return rows;
}

/** The logo to print, when the shop asked for it and has one. */
export const slipLogo = (r: ReturnSlip): string | null =>
  slipOptions(r).show_logo && r.shop.logo_url ? r.shop.logo_url : null;

type Money = (n: number, currency: string) => string;

const esc = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const qtyText = (n: number) => String(Number(n.toFixed(3)));

/**
 * The khata line on the slip: printed only when the shop has "previous
 * balance" on AND the customer owed something — the same rule as the sale
 * receipt (lib/receipt-ledger), so a walk-in or a settled customer prints none.
 */
export function returnSlipBalance(r: Pick<ReturnSlip, "previous_balance" | "show_previous_balance" | "options">): number | null {
  if (!slipOptions(r).show_previous_balance) return null;
  const n = Number(r.previous_balance);
  return r.previous_balance == null || !Number.isFinite(n) || n <= 0 ? null : Math.round(n * 100) / 100;
}

/**
 * A return credited to the khata moves the customer's balance, so the slip
 * says where it now stands (with the toggle on): what they owed before, and
 * what they owe after — or what the shop owes them, when the return was worth
 * more than their balance.
 */
export function returnSlipLedger(
  r: Pick<ReturnSlip, "previous_balance" | "show_previous_balance" | "credited_to_ledger" | "total_refund" | "options">,
): { previous: number; after: number } | null {
  if (!slipOptions(r).show_previous_balance || !r.credited_to_ledger || r.previous_balance == null) return null;
  const previous = Math.round(Number(r.previous_balance) * 100) / 100;
  if (!Number.isFinite(previous)) return null;
  return { previous, after: Math.round((previous - Number(r.total_refund)) * 100) / 100 };
}

/** "Balance now" or, below zero, what the shop owes them. */
export function balanceAfterLabel(after: number): { label: string; amount: number } {
  return after >= 0 ? { label: "Balance now", amount: after } : { label: `${businessWords().One} owes you`, amount: -after };
}

/** How the refund went out: the account when one was chosen, else the method. */
export function refundedVia(r: Pick<ReturnSlip, "account_name" | "refund_method" | "credited_to_ledger">): string {
  if (r.credited_to_ledger) return "Customer's ledger";
  if (r.account_name) return r.account_name;
  const m = r.refund_method;
  return m === "other" ? "Store credit / other" : m.charAt(0).toUpperCase() + m.slice(1);
}

/** The slip as WhatsApp text — what the customer gets on their phone. */
export function buildReturnMessage(r: ReturnSlip, money: Money, date: string): string {
  const m = (n: number) => money(n, r.shop.currency);
  const out: string[] = [`*${r.shop.name}*`];
  if (r.customer?.name) out.push(`Assalam-o-Alaikum ${r.customer.name},`);
  out.push("", `*Return ${r.return_number ?? ""}*`.trim());
  if (r.sale_receipt_number) out.push(`Against receipt #${r.sale_receipt_number}`);
  out.push(date, "");
  for (const i of r.items) out.push(`${qtyText(i.quantity)} × ${i.product_name} — ${m(i.line_total)}`);
  out.push("");
  if (r.deduction > 0) out.push(`Items: ${m(r.items_total)}`, `Deduction: -${m(r.deduction)}`);
  out.push(`*Refunded: ${m(r.total_refund)}*`, `Via: ${refundedVia(r)}`);
  const led = returnSlipLedger(r);
  const owed = led ? null : returnSlipBalance(r);
  if (led) {
    const after = balanceAfterLabel(led.after);
    out.push("", `Previous balance: ${m(led.previous)}`, `*${after.label}: ${m(after.amount)}*`);
  } else if (owed !== null) out.push("", `Previous balance: ${m(owed)}`);
  const o = slipOptions(r);
  for (const f of r.customer ? r.customer_fields ?? [] : []) out.push(`${f.label}: ${f.value}`);
  if (o.show_reason && r.reason) out.push(`Reason: ${r.reason}`);
  if (o.show_notes && r.notes) out.push(`Note: ${r.notes}`);
  if (r.shop.receipt_footer) out.push("", r.shop.receipt_footer);
  return out.join("\n");
}

/** The slip as a standalone 80mm page, ready for window.print(). */
export function buildReturnPrintHtml(r: ReturnSlip, money: Money, date: string): string {
  const m = (n: number) => esc(money(n, r.shop.currency));
  const row = (label: string, value: string) =>
    `<div class="row"><span>${esc(label)}</span><span class="v">${value}</span></div>`;
  const items = r.items
    .map(
      (i) => `<tr><td class="d">${esc(i.product_name)}</td><td class="q">${esc(qtyText(i.quantity))}</td>` +
        `<td class="a">${m(i.line_total)}</td></tr>`,
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8" />
<title>Return ${esc(r.return_number ?? "")}</title>
<style>
  @page { margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000;
    font-family: Arial, Helvetica, "Segoe UI", sans-serif; font-weight: 700; font-variant-numeric: tabular-nums; }
  body { width: 100%; max-width: 72mm; margin: 0 auto; }
  .slip { padding: 4mm 3mm 6mm; font-size: 13px; line-height: 1.45; }
  .c { text-align: center; }
  .t { font-size: 18px; text-transform: uppercase; letter-spacing: .04em; }
  .s { font-size: 12px; }
  .rule { border-top: 1px solid #000; margin: 7px 0; }
  .row { display: flex; justify-content: space-between; gap: 8px; }
  .v { text-align: right; }
  table { width: 100%; border-collapse: collapse; }
  th, td { padding: 2px 0; vertical-align: top; }
  th { font-size: 11px; text-align: left; border-bottom: 1px solid #000; }
  .q, .a { text-align: right; white-space: nowrap; padding-left: 6px; }
  .total { display: flex; justify-content: space-between; font-size: 16px; margin-top: 4px; }
</style></head><body><div class="slip">
  ${printHeadHtml(r.shop.name, (n) => `<div class="c t">${n}</div>`, { ownLogo: slipLogo(r) })}
  ${r.shop.address ? `<div class="c s">${esc(r.shop.address)}</div>` : ""}
  ${r.shop.phone ? `<div class="c s">${esc(r.shop.phone)}</div>` : ""}
  ${r.shop.receipt_header ? `<div class="c s">${esc(r.shop.receipt_header)}</div>` : ""}
  <div class="rule head-rule"></div>
  <div class="c doc">RETURN RECEIPT</div>
  <div class="meta">
  ${row("Return", esc(r.return_number ?? ""))}
  ${r.sale_receipt_number ? row("Against bill", esc(r.sale_receipt_number)) : ""}
  ${row("Date", esc(date))}
  ${slipCustomerRows(r).map((f) => row(f.label, esc(f.value))).join("")}
  </div>
  <div class="rule table-rule"></div>
  <table><thead><tr><th>Description</th><th class="q">Qty</th><th class="a">Amt</th></tr></thead><tbody>${items}</tbody></table>
  <div class="rule table-rule"></div>
  <div class="sums">
  ${r.deduction > 0 ? row("Items", m(r.items_total)) + row("Deduction", `-${m(r.deduction)}`) : ""}
  <div class="total"><span>REFUNDED</span><span>${m(r.total_refund)}</span></div>
  ${row("Via", esc(refundedVia(r)))}
  ${(() => {
    const led = returnSlipLedger(r);
    if (led) {
      const after = balanceAfterLabel(led.after);
      return `<div class="rule"></div>${row("Previous balance", m(led.previous))}${row(after.label, m(after.amount))}`;
    }
    const owed = returnSlipBalance(r);
    return owed !== null ? `<div class="rule"></div>${row("Previous balance", m(owed))}` : "";
  })()}
  </div>
  ${slipOptions(r).show_reason && r.reason ? `<div class="s">Reason: ${esc(r.reason)}</div>` : ""}
  ${slipOptions(r).show_notes && r.notes ? `<div class="s">Note: ${esc(r.notes)}</div>` : ""}
  ${r.shop.receipt_footer ? `<div class="rule foot"></div><div class="c s">${esc(r.shop.receipt_footer)}</div>` : ""}
</div><script>window.onload = function () { window.print(); };</script></body></html>`;
}
