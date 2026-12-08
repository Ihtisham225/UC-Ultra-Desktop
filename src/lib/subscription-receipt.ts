/**
 * The receipt for a subscription payment (UC Ultra → shop owner). Pure: the
 * page passes the payment it already has. Printed as an ordinary A4 page.
 */

export type SubscriptionReceiptInput = {
  receipt_number: string;
  shop_name: string;
  owner_email: string | null;
  plan_name: string;
  period: string;
  kind: string;
  amount: number;
  currency: string;
  method: string;
  reference: string | null;
  period_start: string;
  period_end: string;
  approved_at: string;
  refunded_at: string | null;
  refund_amount: number | null;
  issuer: { name: string; email: string; phone: string };
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const money = (n: number, c: string) => `${c} ${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const PAYMENT_KIND_LABEL: Record<string, string> = { new: "New subscription", renewal: "Renewal", upgrade: "Upgrade" };

export function buildSubscriptionReceiptHtml(r: SubscriptionReceiptInput): string {
  const rows: [string, string][] = [
    ["Receipt no.", r.receipt_number],
    ["Date", day(r.approved_at)],
    ["Store", r.shop_name],
    ...(r.owner_email ? ([["Account", r.owner_email]] as [string, string][]) : []),
    ["Plan", `${r.plan_name} (${r.period === "yearly" ? "yearly" : "monthly"})`],
    ["For", PAYMENT_KIND_LABEL[r.kind] ?? r.kind],
    ["Covers", `${day(r.period_start)} – ${day(r.period_end)}`],
    ["Paid by", r.reference ? `${r.method} · ref ${r.reference}` : r.method],
  ];
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(r.receipt_number)}</title>
<style>
@page{size:A4;margin:18mm}
body{font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#111;font-size:13px}
h1{font-size:20px;margin:0}
.muted{color:#666}
table{width:100%;border-collapse:collapse;margin-top:18px}
td{padding:7px 0;border-bottom:1px solid #eee;vertical-align:top}
td:first-child{color:#666;width:34%}
.total{margin-top:18px;display:flex;justify-content:space-between;font-size:17px;font-weight:700;border-top:2px solid #111;padding-top:10px}
.refund{margin-top:12px;padding:8px 10px;border:1px solid #c00;color:#c00;font-weight:600}
.foot{margin-top:40px;font-size:11px}
</style></head><body>
<div style="display:flex;justify-content:space-between;align-items:flex-start">
<div><h1>UC Ultra</h1><div class="muted">Payment receipt</div></div>
<div style="text-align:right" class="muted">${esc(r.issuer.name)}<br>${esc(r.issuer.email)}${r.issuer.phone ? `<br>${esc(r.issuer.phone)}` : ""}</div>
</div>
<table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>
<div class="total"><span>Amount received</span><span>${esc(money(r.amount, r.currency))}</span></div>
${r.refunded_at ? `<div class="refund">Refunded ${esc(money(r.refund_amount ?? r.amount, r.currency))} on ${esc(day(r.refunded_at))}</div>` : ""}
<div class="foot muted">Thank you. This receipt was issued when the payment was approved. Keep it for your records.</div>
<script>window.onload=function(){window.focus();window.print()}</script>
</body></html>`;
}
