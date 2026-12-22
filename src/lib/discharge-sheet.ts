/**
 * The A4 case sheet a discharge prints.
 *
 * ⚠️⚠️ **This is an INTERNAL document, not a patient's bill.** UHMS headed it
 * "Discharge Slip", but what it carries is the hospital's own margin on the
 * case — what each doctor and staff member was paid out of the procedure fee,
 * what the consumables cost, and what the hospital kept. Nothing on it is owed
 * by the patient, and handing it over would show them the hospital's books. It
 * is headed "Case sheet · internal" for exactly that reason, and the figures
 * are kept identical to UHMS's so a migrated case reads the same.
 *
 * Pure (no React, no server) so both apps can print it.
 */

import { fmtDate, fmtDateTime, type DateFormatId } from "@/lib/date-format";
import {
  additionalLines,
  billedItemsTotal,
  dischargeMoneyOf,
  includedLines,
  testLineTotal,
  type DischargeMoney,
} from "@/lib/discharge";

export interface CaseSheetShop {
  name: string;
  phone?: string | null;
  address?: string | null;
  /**
   * The hospital's own words at the foot of the sheet (`shops.print_notes`
   * → `discharge`). UHMS kept this as a settings column and hospitals use it
   * for a disclaimer or a line about follow-up.
   */
  print_note?: string | null;
}

export interface CaseSheetItem {
  product_name: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  batch_no?: string | null;
  expiry_date?: string | null;
  source_procedure_id?: string | null;
}
export interface CaseSheetTest {
  test_name: string;
  basic_fee: number;
  doctor_fee: number;
  contrast_applied: boolean;
  contrast_fee: number;
  result_fee: number;
  notes?: string | null;
}
export interface CaseSheet {
  number: string | null;
  discharged_at: string;
  notes: string | null;
  payment_method: string;
  patient: {
    name: string;
    mr_no?: string | null;
    age?: string | null;
    gender?: string | null;
    phone?: string | null;
    guardian_name?: string | null;
    doctor_name?: string | null;
  };
  procedures: { procedure_name: string; cost: number }[];
  items: CaseSheetItem[];
  diagnoses: CaseSheetTest[];
  staff: { staff_name: string; charges: number }[];
  doctor_charges: number;
  hospital_charges: number;
  staff_charges: number;
  other_charges: number;
}

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** Money inside a table, without the currency on every cell — named once above. */
const amt = (n: number) =>
  (n < 0 ? "−" : "") +
  Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const field = (label: string, value?: string | null) =>
  value ? `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>` : "";

const row = (label: string, value: string, cls = "") =>
  `<div class="${cls}"><span>${esc(label)}</span><span>${value}</span></div>`;

export function caseSheetMoney(sheet: CaseSheet): DischargeMoney {
  return dischargeMoneyOf({
    procedures: sheet.procedures,
    items: sheet.items,
    diagnoses: sheet.diagnoses,
    doctor_charges: sheet.doctor_charges,
    hospital_charges: sheet.hospital_charges,
    staff_charges: sheet.staff_charges,
    other_charges: sheet.other_charges,
  });
}

export function buildCaseSheetHtml(args: {
  shop: CaseSheetShop;
  sheet: CaseSheet;
  currency: string;
  dateFormat?: DateFormatId;
}): string {
  const { shop, sheet, currency, dateFormat } = args;
  const money = caseSheetMoney(sheet);
  const included = includedLines(sheet.items);
  const billed = additionalLines(sheet.items);

  const procTable = sheet.procedures.length
    ? `<table class="entries">
         <thead><tr><th>Procedure</th><th class="num">Fee</th></tr></thead>
         <tbody>${sheet.procedures
           .map((p) => `<tr><td>${esc(p.procedure_name)}</td><td class="num">${amt(p.cost)}</td></tr>`)
           .join("")}</tbody>
         <tfoot><tr><td class="strong">Procedures earned</td><td class="num strong">${amt(money.procedures)}</td></tr></tfoot>
       </table>`
    : "";

  const itemsTable = billed.length
    ? `<h2>Products added on top</h2>
       <table class="entries">
         <thead><tr><th>Product</th><th>Batch</th><th class="num">Qty</th><th class="num">Cost</th><th class="num">Billed at</th></tr></thead>
         <tbody>${billed
           .map(
             (i) => `<tr>
               <td>${esc(i.product_name)}</td>
               <td class="muted">${esc(i.batch_no || "—")}${
                 i.expiry_date ? `<div class="sub">exp ${esc(fmtDate(i.expiry_date, dateFormat))}</div>` : ""
               }</td>
               <td class="num">${amt(i.quantity)}</td>
               <td class="num">${amt(i.unit_cost * i.quantity)}</td>
               <td class="num">${amt(i.unit_price * i.quantity)}</td>
             </tr>`,
           )
           .join("")}</tbody>
         <tfoot><tr>
           <td colspan="3" class="strong">Cost / billed value</td>
           <td class="num strong">${amt(money.additionalProductsCost)}</td>
           <td class="num strong">${amt(billedItemsTotal(sheet.items))}</td>
         </tr></tfoot>
       </table>
       <p class="muted small">Only the <em>cost</em> comes off the total below — the billed value is what these would have been worth.</p>`
    : "";

  const includedBlock = included.length
    ? `<h2>Included with the procedure — no extra charge</h2>
       <table class="entries">
         <thead><tr><th>Product</th><th>Batch</th><th class="num">Qty</th><th class="num">Cost</th></tr></thead>
         <tbody>${included
           .map(
             (i) => `<tr>
               <td>${esc(i.product_name)}</td>
               <td class="muted">${esc(i.batch_no || "—")}</td>
               <td class="num">${amt(i.quantity)}</td>
               <td class="num">${amt(i.unit_cost * i.quantity)}</td>
             </tr>`,
           )
           .join("")}</tbody>
         <tfoot><tr><td colspan="3" class="strong">Included products cost</td><td class="num strong">${amt(
           money.includedProductsCost,
         )}</td></tr></tfoot>
       </table>`
    : "";

  const testsTable = sheet.diagnoses.length
    ? `<h2>Tests</h2>
       <table class="entries">
         <thead><tr><th>Test</th><th class="num">Basic</th><th class="num">Doctor</th><th class="num">Contrast</th><th class="num">Result</th><th class="num">Total</th></tr></thead>
         <tbody>${sheet.diagnoses
           .map(
             (t) => `<tr>
               <td>${esc(t.test_name)}${t.notes ? `<div class="sub">${esc(t.notes)}</div>` : ""}</td>
               <td class="num">${amt(t.basic_fee)}</td>
               <td class="num">${amt(t.doctor_fee)}</td>
               <td class="num">${t.contrast_applied ? amt(t.contrast_fee) : "—"}</td>
               <td class="num">${amt(t.result_fee)}</td>
               <td class="num strong">${amt(testLineTotal(t))}</td>
             </tr>`,
           )
           .join("")}</tbody>
         <tfoot><tr><td colspan="5" class="strong">Tests cost</td><td class="num strong">${amt(money.tests)}</td></tr></tfoot>
       </table>`
    : "";

  const staffRows = sheet.staff.length
    ? sheet.staff.map((s) => row(`Staff · ${s.staff_name}`, `− ${amt(s.charges)}`)).join("")
    : money.staffCharges > 0
      ? row("Staff charges", `− ${amt(money.staffCharges)}`)
      : "";

  const deductions = [
    money.includedProductsCost > 0 ? row("Included products", `− ${amt(money.includedProductsCost)}`) : "",
    money.additionalProductsCost > 0 ? row("Additional products", `− ${amt(money.additionalProductsCost)}`) : "",
    money.tests > 0 ? row("Tests", `− ${amt(money.tests)}`) : "",
    money.doctorCharges > 0 ? row("Doctor charges", `− ${amt(money.doctorCharges)}`) : "",
    money.hospitalCharges > 0 ? row("Hospital charges", `− ${amt(money.hospitalCharges)}`) : "",
    staffRows,
    money.otherCharges > 0 ? row("Other charges", `− ${amt(money.otherCharges)}`) : "",
  ].join("");

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Case sheet${sheet.number ? ` ${esc(sheet.number)}` : ""}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: Arial, Helvetica, "Segoe UI", sans-serif; color: #111; font-size: 12px; }
  .sheet-head {
    display: flex; justify-content: space-between; align-items: flex-start;
    gap: 12mm; border-bottom: 2px solid #111; padding-bottom: 4mm; margin-bottom: 4mm;
  }
  .shop { font-size: 18px; font-weight: 700; }
  .doc { font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
  .right { text-align: right; }
  .muted { color: #555; }
  .small { font-size: 10.5px; }
  .strong { font-weight: 700; }
  .sub { color: #555; font-size: 10.5px; margin-top: 1px; }
  .internal {
    border: 1px solid #111; padding: 2px 8px; border-radius: 999px;
    font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em;
    display: inline-block; margin-top: 2mm;
  }
  dl.patient { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm 8mm; margin: 0 0 5mm; }
  dl.patient dt { font-size: 10px; text-transform: uppercase; letter-spacing: .03em; color: #555; font-weight: 700; }
  dl.patient dd { margin: 0; font-weight: 600; }
  h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #555; margin: 5mm 0 2mm; }
  table.entries { width: 100%; border-collapse: collapse; }
  table.entries th, table.entries td { border-bottom: 1px solid #ddd; padding: 5px 6px; vertical-align: top; }
  table.entries th { border-bottom: 1px solid #111; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .03em; }
  table.entries tfoot td { border-bottom: 0; border-top: 1px solid #111; }
  table.entries .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .totals { margin-top: 5mm; margin-left: auto; width: 86mm; }
  .totals div { display: flex; justify-content: space-between; padding: 3px 0; font-variant-numeric: tabular-nums; }
  .totals .grand { border-top: 2px solid #111; margin-top: 3px; padding-top: 5px; font-size: 14px; font-weight: 700; }
  .loss { color: #b00020; }
  .notes { margin-top: 6mm; white-space: pre-wrap; }
  .sign { display: flex; gap: 16mm; margin-top: 14mm; }
  .sign div { flex: 1; font-size: 11px; color: #555; }
  .sign span { display: block; border-top: 1px solid #111; margin-bottom: 3px; height: 12mm; }
</style>
</head>
<body>
  <header class="sheet-head">
    <div>
      <div class="shop">${esc(shop.name)}</div>
      ${shop.address ? `<div class="muted small">${esc(shop.address)}</div>` : ""}
      ${shop.phone ? `<div class="muted small">${esc(shop.phone)}</div>` : ""}
      <div class="internal">Internal — not a patient bill</div>
    </div>
    <div class="right">
      <div class="doc">Case sheet</div>
      ${sheet.number ? `<div class="strong">${esc(sheet.number)}</div>` : ""}
      <div class="muted small">${esc(fmtDateTime(sheet.discharged_at, dateFormat))}</div>
      <div class="muted small">Amounts in ${esc(currency)}</div>
    </div>
  </header>

  <dl class="patient">
    ${field("Patient", sheet.patient.name)}
    ${field("MR number", sheet.patient.mr_no)}
    ${field("Age", sheet.patient.age)}
    ${field("Sex", sheet.patient.gender)}
    ${field("Guardian", sheet.patient.guardian_name)}
    ${field("Phone", sheet.patient.phone)}
    ${field("Doctor", sheet.patient.doctor_name)}
  </dl>

  ${procTable}
  ${itemsTable}
  ${includedBlock}
  ${testsTable}

  <div class="totals">
    ${row("Procedures earned", amt(money.procedures), "strong")}
    ${deductions}
    ${row(
      money.isLoss ? "Net loss on the case" : "Net kept by the hospital",
      `<span class="${money.isLoss ? "loss" : ""}">${amt(money.total)}</span>`,
      "grand",
    )}
  </div>

  ${sheet.payment_method ? `<p class="muted small">Marked: ${esc(sheet.payment_method)}</p>` : ""}
  ${sheet.notes ? `<div class="notes"><h2>Notes</h2>${esc(sheet.notes)}</div>` : ""}

  ${shop.print_note ? `<div class="notes">${esc(shop.print_note)}</div>` : ""}

  <div class="sign">
    <div><span></span>Prepared by</div>
    <div><span></span>Checked by</div>
  </div>
  <script>window.onload = function () { window.print(); };</script>
</body>
</html>`;
}
