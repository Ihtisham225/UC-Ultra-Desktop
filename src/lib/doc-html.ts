/**
 * One printed document: a title, who and when, an optional table, totals, some
 * paragraphs and places to sign. Quotations, job cards, till closings, branch
 * transfers and instalment agreements are all this shape.
 *
 * It is the 80mm slip. ⚠️ The A4 sheet is the SAME page with lib/receipt-paper's
 * stylesheet on top, so it carries that file's marker classes (doc, meta, sums,
 * head-rule, table-rule, a4-only, roll-only).
 *
 * Pure. ⚠️ COPIED verbatim to the desktop.
 */
import { printHeadHtml } from "./print-header";
import { htmlForPaper, type ReceiptPaperSize } from "./receipt-paper";

export interface DocShop {
  name: string;
  address?: string | null;
  phone?: string | null;
}

export interface PrintDoc {
  title: string;
  meta: [string, string | null | undefined][];
  /** The first column reads left, the rest right. */
  columns?: string[];
  rows?: string[][];
  sums?: { label: string; value: string; big?: boolean }[];
  paragraphs?: { heading?: string; text: string }[];
  sign?: string[];
  footer?: string | null;
}

const esc = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const line = (label: string, value: string, cls = "row") =>
  `<div class="${cls}"><span>${esc(label)}</span><span class="v">${esc(value)}</span></div>`;

export function buildDocHtml(d: PrintDoc, shop: DocShop, paper: ReceiptPaperSize = "roll"): string {
  const cols = d.columns ?? [];
  const rows = d.rows ?? [];
  const table = cols.length
    ? `<table><thead><tr>${cols.map((c, i) => `<th class="${i ? "" : "l"}">${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows
        .map((r) => `<tr>${r.map((c, i) => `<td class="${i ? "" : "l"}">${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`
    : "";
  // Four columns run together on a 72mm roll: the name first, the figures under it.
  const narrow = cols.length > 3
    ? rows.map((r) => `<div class="it"><div class="l">${esc(r[0])}</div><div class="row s"><span>${esc(r.slice(1, -1).filter(Boolean).join(" × "))}</span><span class="v">${esc(r[r.length - 1])}</span></div></div>`).join("")
    : "";
  const html = `<!doctype html><html><head><meta charset="utf-8" /><title>${esc(d.title)}</title>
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
  .doc { font-size: 15px; letter-spacing: .06em; border: 1.5px solid #000; padding: 2px 0; margin: 2px 0 4px; }
  .rule { border-top: 1px solid #000; margin: 7px 0; }
  .row { display: flex; justify-content: space-between; gap: 8px; }
  .v { text-align: right; overflow-wrap: anywhere; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { padding: 2px 1px; text-align: right; vertical-align: top; }
  th { border-bottom: 1px solid #000; }
  .l { text-align: left; overflow-wrap: anywhere; }
  .it { padding: 2px 0; border-bottom: 1px dotted #000; }
  .a4-only { display: none; }
  .big { font-size: 16px; }
  .p { margin-top: 7px; font-size: 12px; white-space: pre-wrap; overflow-wrap: anywhere; }
  .sig { display: flex; gap: 10px; margin-top: 30px; font-size: 11px; text-align: center; }
  .sig div { flex: 1; }
  .sig span { display: block; border-top: 1px solid #000; margin-bottom: 2px; }
</style></head><body><div class="slip">
  ${printHeadHtml(shop.name, (n) => `<div class="c t">${n}</div>`)}
  ${shop.address ? `<div class="c s">${esc(shop.address)}</div>` : ""}
  ${shop.phone ? `<div class="c s">${esc(shop.phone)}</div>` : ""}
  <div class="rule head-rule"></div>
  <div class="c doc">${esc(d.title)}</div>
  <div class="meta">${d.meta.filter(([, v]) => v).map(([l, v]) => line(l, v as string)).join("")}</div>
  ${table ? `<div class="rule table-rule"></div>${narrow ? `<div class="roll-only">${narrow}</div><div class="a4-only">${table}</div>` : table}` : ""}
  ${d.sums?.length ? `<div class="rule table-rule"></div><div class="sums">${d.sums.map((x) => line(x.label, x.value, x.big ? "row big" : "row")).join("")}</div>` : ""}
  ${(d.paragraphs ?? []).filter((p) => p.text.trim()).map((p) => `<div class="p">${p.heading ? `${esc(p.heading)}: ` : ""}${esc(p.text)}</div>`).join("")}
  ${d.sign?.length ? `<div class="sig">${d.sign.map((x) => `<div><span></span>${esc(x)}</div>`).join("")}</div>` : ""}
  ${d.footer ? `<div class="c s" style="margin-top:8px">${esc(d.footer)}</div>` : ""}
</div><script>window.onload = function () { window.print(); };</script></body></html>`;
  return htmlForPaper(html, paper);
}
