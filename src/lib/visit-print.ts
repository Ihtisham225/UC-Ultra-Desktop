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
import { placeText, stayDay, type StayDto } from "@/lib/admissions";
import type { PatientPackageDto } from "@/lib/packages";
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

const A4_CSS = `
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
  .foot { margin-top: 8mm; border-top: 1px solid #bbb; padding-top: 2mm; white-space: pre-wrap; }`;

/** The shop at the left, the paper's own number and time at the right. */
const a4Head = (shop: VisitPrintShop, doctor: string | null, label: string, number: string, at: string) => `<header>
    <div>
      ${printHeadHtml(shop.name, (n) => `<div class="shop">${n}</div>`)}
      ${shop.address ? `<div class="muted">${esc(shop.address)}</div>` : ""}
      ${shop.phone ? `<div class="muted">${esc(shop.phone)}</div>` : ""}
      ${doctor ? `<div style="margin-top:2mm"><b>${esc(doctor)}</b></div>` : ""}
    </div>
    <div class="right">
      <div class="muted">${label}</div>
      <div class="order">${esc(number)}</div>
      <div class="muted">${esc(fmtDateTime(at))}</div>
    </div>
  </header>`;

/** A stay on paper: its days in order, and what was used. No prices: the case sheet has those. */
export function buildStayHtml(stay: StayDto, shop: VisitPrintShop): string {
  const p = stay.patient;
  const field = (label: string, value?: string | null) => (value ? `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>` : "");
  const notes = [...stay.notes].reverse(), items = [...stay.items].reverse();
  return `<!doctype html>
<html><head><meta charset="utf-8" /><title>Admission ${stay.number}</title><style>${A4_CSS}</style></head><body>
  ${a4Head(shop, stay.doctor_name, "Admission no.", String(stay.number), stay.admitted_at)}
  <dl>
    ${field("Patient", p.name)}${field("MR number", p.mr_no)}${field("Age / sex", [p.age, p.gender].filter(Boolean).join(" / "))}${field("Phone", p.phone)}
    ${field("Ward and bed", placeText(stay))}${field("Admitted", fmtDateTime(stay.admitted_at))}${field("Discharged", stay.discharged_at ? fmtDateTime(stay.discharged_at) : null)}
  </dl>
  ${stay.reason ? `<section><h2>Reason</h2><div class="text">${esc(stay.reason)}</div></section>` : ""}
  ${notes.length ? `<section style="break-inside:auto"><h2>Daily notes</h2><table>
    <thead><tr><th style="width:34mm">When</th><th>Note</th><th style="width:34mm">By</th></tr></thead>
    <tbody>${notes.map((n) => `<tr><td>Day ${stayDay(stay.admitted_at, n.created_at)}<div class="muted">${esc(fmtDateTime(n.created_at))}</div></td>
      <td>${n.vitals ? `<div><b>${esc(vitalsText(n.vitals))}</b></div>` : ""}<div class="text">${esc(n.text)}</div></td><td>${esc(n.author_name)}</td></tr>`).join("")}</tbody></table></section>` : ""}
  ${items.length ? `<section style="break-inside:auto"><h2>Used from stock</h2><table>
    <thead><tr><th style="width:34mm">When</th><th>Item</th><th>Quantity</th><th>By</th></tr></thead>
    <tbody>${items.map((i) => `<tr><td>${esc(fmtDateTime(i.created_at))}</td><td>${esc(i.product_name)}${i.batch_no ? ` <span class="muted">${esc(i.batch_no)}</span>` : ""}</td>
      <td>${Number(i.quantity)}${i.unit ? ` ${esc(i.unit)}` : ""}</td><td>${esc(i.given_by)}</td></tr>`).join("")}</tbody></table></section>` : ""}
  ${shop.print_note ? `<div class="foot muted">${esc(shop.print_note)}</div>` : ""}
  <script>window.onload = function () { window.print(); };</script>
</body></html>`;
}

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
${A4_CSS}</style></head><body>
  ${a4Head(shop, visit.doctor_name, "Order no.", visit.number, visit.created_at)}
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

/** An 80mm slip's page: the shop at the top, then whatever is on it (already escaped). */
export function rollSlip(title: string, shop: VisitPrintShop, inner: string): string {
  return `<!doctype html><html><head><meta charset="utf-8" /><title>${esc(title)}</title>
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
    ${inner}
  </div>
  <script>window.onload = () => { setTimeout(() => { window.focus(); window.print(); }, 150); };</script>
  </body></html>`;
}
export const slipRow = (label: string, value: string | null | undefined): string =>
  value ? `<div class="row"><span>${esc(label)}</span><span>${esc(value)}</span></div>` : "";

/** The patient's copy of a package: what is done, what is left, when to come next. */
export function buildPackageSlipHtml(p: PatientPackageDto, shop: VisitPrintShop): string {
  const last = p.sessions[p.sessions.length - 1];
  return rollSlip(p.name, shop, `
    <div class="center small">${esc(p.name)}</div>
    <div class="center num">${p.done} of ${p.bought}</div>
    <div class="center small">sessions done, ${p.left} left</div>
    <div class="rule"></div>
    ${slipRow("Patient", p.patient_name)}${slipRow("MR no.", p.patient_mr_no)}${last ? slipRow("Last session", fmtDate(last.done_at)) : ""}${slipRow("Doctor", last?.doctor_name)}
    ${p.next_date && p.left > 0 ? `<div class="rule"></div><div class="center small">Next session</div><div class="center title">${esc(fmtDate(p.next_date))}</div>` : ""}`);
}

/** The number to show at each counter, and what is waiting there. */
export function buildOrderSlipHtml(
  visit: Pick<VisitDto, "number" | "created_at" | "doctor_name" | "patient" | "items">,
  shop: VisitPrintShop,
): string {
  const p = visit.patient;
  const row = slipRow;
  const groups = VISIT_ITEM_KINDS.map((k) => {
    const rows = visit.items.filter((i) => i.kind === k);
    return rows.length
      ? `<div class="rule"></div><div class="h">${VISIT_KIND_LABEL[k]}</div>${rows.map((i) =>
          `<div class="row"><span>${esc(i.name)}${i.product_id ? "" : " (outside)"}</span><span>${k === "medicine" || i.quantity !== 1 ? esc(qtyText(i)) : ""}</span></div>`).join("")}`
      : "";
  }).join("");
  return rollSlip(`Order ${visit.number}`, shop, `
    <div class="center small">Order no.</div>
    <div class="center num">${esc(visit.number)}</div>
    <div class="rule"></div>
    ${row("Patient", p.name)}${row("MR no.", p.mr_no)}${row("Age / sex", [p.age, p.gender].filter(Boolean).join(" / "))}${row("Doctor", visit.doctor_name)}${row("Date", fmtDateTime(visit.created_at))}
    ${groups}
    <div class="rule"></div>
    <div class="center small">Show this number at the lab and the pharmacy.</div>`);
}
