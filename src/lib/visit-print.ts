/**
 * What the patient takes away from a visit: the A4 prescription, and a small
 * roll slip with the order number for the lab and pharmacy counters.
 *
 * ⚠️ The doctor's own notes are never printed; `advice` is.
 *
 * Pure — COPIED verbatim to the desktop.
 */
import { fmtDate, fmtDateTime } from "@/lib/date-format";
import { printHeadHtml } from "@/lib/print-header";
import { VISIT_KIND_LABEL, VISIT_ITEM_KINDS, vitalsText, type VisitDto, type VisitItemDto, type VisitItemKind } from "@/lib/visits";

export interface VisitPrintShop {
  name: string;
  address?: string | null;
  phone?: string | null;
  /** Settings → the hospital's own words for a patient's papers. */
  print_note?: string | null;
}

const esc = (v: unknown) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const qtyText = (i: VisitItemDto) => `${Number(i.quantity)}${i.unit ? ` ${i.unit}` : ""}`;
const daysText = (d: number | null) => (d ? `${d} day${d === 1 ? "" : "s"}` : "");

export function buildPrescriptionHtml(visit: VisitDto, shop: VisitPrintShop): string {
  const p = visit.patient;
  const of = (k: VisitItemKind) => visit.items.filter((i) => i.kind === k);
  const field = (label: string, value?: string | null) =>
    value ? `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>` : "";
  const block = (label: string, value: string | null) =>
    value ? `<section><h2>${label}</h2><div class="text">${esc(value)}</div></section>` : "";
  const outside = (i: VisitItemDto) => (i.product_id ? "" : ` <span class="out">buy outside</span>`);

  const medicines = of("medicine");
  const list = (k: VisitItemKind, label: string) => {
    const rows = of(k);
    return rows.length
      ? `<section><h2>${label}</h2><ul>${rows.map((i) =>
          `<li><b>${esc(i.name)}</b>${i.quantity !== 1 ? ` × ${Number(i.quantity)}` : ""}${i.product_id ? "" : ` <span class="out">done outside</span>`}${i.instructions ? ` — ${esc(i.instructions)}` : ""}</li>`).join("")}</ul></section>`
      : "";
  };

  return `<!doctype html>
<html><head><meta charset="utf-8" /><title>Prescription ${esc(visit.number)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, "Segoe UI", "Noto Nastaliq Urdu", sans-serif; color: #111; font-size: 12.5px; line-height: 1.45; }
  header { display: flex; justify-content: space-between; gap: 12mm; border-bottom: 2px solid #111; padding-bottom: 4mm; }
  .shop { font-size: 20px; font-weight: 700; }
  header img { max-height: 20mm; max-width: 60mm; display: block; }
  .muted { color: #555; font-size: 11px; }
  .right { text-align: right; }
  .order { font-size: 24px; font-weight: 700; line-height: 1.1; }
  dl { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2.5mm 8mm; margin: 4mm 0; padding-bottom: 4mm; border-bottom: 1px solid #bbb; }
  dt { font-size: 10px; color: #555; } dd { margin: 0; font-weight: 600; }
  section { margin-top: 5mm; break-inside: avoid; }
  h2 { font-size: 12px; margin: 0 0 1.5mm; }
  .text { white-space: pre-wrap; }
  .rx { break-inside: auto; }
  .rx h2 { font-size: 20px; font-family: Georgia, serif; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th { text-align: left; font-size: 10.5px; color: #555; border-bottom: 1px solid #111; padding: 3px 6px; }
  td { border-bottom: 1px solid #ddd; padding: 6px; vertical-align: top; }
  td.n { width: 8mm; color: #555; }
  ul { margin: 0; padding-left: 5mm; } li { margin: 1mm 0; }
  .out { border: 1px solid #111; border-radius: 3px; padding: 0 4px; font-size: 10px; white-space: nowrap; }
  .sign { margin-top: 18mm; margin-left: auto; width: 60mm; border-top: 1px solid #111; padding-top: 2mm; text-align: center; }
  .foot { margin-top: 8mm; border-top: 1px solid #bbb; padding-top: 2mm; white-space: pre-wrap; }
</style></head><body>
  <header>
    <div>
      ${printHeadHtml(shop.name, (n) => `<div class="shop">${n}</div>`)}
      ${shop.address ? `<div class="muted">${esc(shop.address)}</div>` : ""}
      ${shop.phone ? `<div class="muted">${esc(shop.phone)}</div>` : ""}
      ${visit.doctor_name ? `<div style="margin-top:2mm"><b>${esc(visit.doctor_name)}</b></div>` : ""}
    </div>
    <div class="right">
      <div class="muted">Order no.</div>
      <div class="order">${esc(visit.number)}</div>
      <div class="muted">${esc(fmtDateTime(visit.created_at))}</div>
    </div>
  </header>
  <dl>
    ${field("Patient", p.name)}${field("MR number", p.mr_no)}${field("Age / sex", [p.age, p.gender].filter(Boolean).join(" / "))}${field("Phone", p.phone)}
  </dl>
  ${visit.vitals ? `<div>${esc(vitalsText(visit.vitals))}</div>` : ""}
  ${block("Complaint", visit.complaint)}
  ${block("Diagnosis", visit.diagnosis)}
  ${medicines.length ? `<section class="rx"><h2>Rx</h2><table>
    <thead><tr><th></th><th>Medicine</th><th>Dose</th><th>For</th><th>Quantity</th></tr></thead>
    <tbody>${medicines.map((i, n) => `<tr><td class="n">${n + 1}</td>
      <td><b>${esc(i.name)}</b>${outside(i)}${i.instructions ? `<div>${esc(i.instructions)}</div>` : ""}</td>
      <td>${esc(i.dose)}</td><td>${daysText(i.days)}</td><td>${esc(qtyText(i))}</td></tr>`).join("")}</tbody></table></section>` : ""}
  ${list("test", "Lab tests")}
  ${list("procedure", "Procedures")}
  ${block("Advice", visit.advice)}
  ${visit.follow_up ? `<section><h2>Come back on</h2><div>${esc(fmtDate(visit.follow_up))}</div></section>` : ""}
  <div class="sign">${esc(visit.doctor_name ?? "Doctor")}</div>
  ${shop.print_note ? `<div class="foot muted">${esc(shop.print_note)}</div>` : ""}
  <script>window.onload = function () { window.print(); };</script>
</body></html>`;
}

/** The number to show at each counter, and what is waiting there. */
export function buildOrderSlipHtml(
  visit: Pick<VisitDto, "number" | "created_at" | "doctor_name" | "patient" | "items">,
  shop: VisitPrintShop,
): string {
  const p = visit.patient;
  const row = (label: string, value: string | null | undefined) =>
    value ? `<div class="row"><span>${label}</span><span>${esc(value)}</span></div>` : "";
  const groups = VISIT_ITEM_KINDS.map((k) => {
    const rows = visit.items.filter((i) => i.kind === k);
    return rows.length
      ? `<div class="rule"></div><div class="h">${VISIT_KIND_LABEL[k]}</div>${rows.map((i) =>
          `<div class="row"><span>${esc(i.name)}${i.product_id ? "" : " (outside)"}</span><span>${k === "medicine" || i.quantity !== 1 ? esc(qtyText(i)) : ""}</span></div>`).join("")}`
      : "";
  }).join("");
  return `<!doctype html><html><head><meta charset="utf-8" /><title>Order ${esc(visit.number)}</title>
  <style>
    @page { margin: 0; }
    html, body { margin: 0; padding: 0; background: #fff; color: #000; font-family: Arial, Helvetica, "Segoe UI", sans-serif; font-weight: 700; }
    body { width: 100%; max-width: 72mm; margin: 0 auto; }
    .slip { padding: 4mm 3mm 6mm; font-size: 13px; line-height: 1.45; }
    .center { text-align: center; } .title { font-size: 17px; } .small { font-size: 12px; }
    .slip img { display: block; margin: 0 auto 1.5mm; max-height: 22mm; max-width: 48mm; }
    .num { font-size: 34px; margin: 1mm 0; line-height: 1.15; }
    .rule { border-top: 1px solid #000; margin: 6px 0; }
    .row { display: flex; justify-content: space-between; gap: 8px; } .row span:last-child { text-align: right; }
    .h { margin-bottom: 2px; text-decoration: underline; }
  </style></head><body><div class="slip">
    ${printHeadHtml(shop.name, (n) => `<div class="center title">${n}</div>`)}
    ${shop.phone ? `<div class="center small">${esc(shop.phone)}</div>` : ""}
    <div class="rule"></div>
    <div class="center small">Order no.</div>
    <div class="center num">${esc(visit.number)}</div>
    <div class="rule"></div>
    ${row("Patient", p.name)}${row("MR no.", p.mr_no)}${row("Age / sex", [p.age, p.gender].filter(Boolean).join(" / "))}${row("Doctor", visit.doctor_name)}${row("Date", fmtDateTime(visit.created_at))}
    ${groups}
    <div class="rule"></div>
    <div class="center small">Show this number at the lab and the pharmacy.</div>
  </div>
  <script>window.onload = () => { setTimeout(() => { window.focus(); window.print(); }, 150); };</script>
  </body></html>`;
}
