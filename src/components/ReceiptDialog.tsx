import { clothSettingsOf, isCloth, pieceNote, pieceTotals, slipUnit } from "@/lib/cloth";
import { PrintShopHeading } from "@/components/PrintShopHeading";
import { printHeadHtml } from "@/lib/print-header";
import { buildKitchenSlipHtml, orderBanner } from "@/lib/cafe-order";
import { receiptFieldRows } from "@/lib/party-fields";
import { Fragment, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Printer, MessageCircle, Sparkles, ChefHat } from "lucide-react";
import { formatMoney, formatAmount, orderNumberLabel } from "@/lib/format";
import { soldAs, formatUnitQty } from "@/lib/sale-units";
import { rpc } from "@/lib/apiClient";
import { getById } from "@/lib/localDb";
import { withLocalShelves } from "@/lib/receiptShelves";
import { buildReceiptMessage } from "@/lib/whatsapp-receipt";
import { openWhatsApp } from "@/lib/whatsapp-open";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { useShop } from "@/contexts/ShopContext";
import { termsToPrintHtml } from "@/lib/rich-text";
import { OtherPaperButton } from "@/components/OtherPaperButton";
import { printReceipt, printRollSlip } from "@/lib/print-receipt";
import type { ReceiptPaperSize } from "@/lib/receipt-paper";
import { receiptLedger } from "@/lib/receipt-ledger";
import { qrSvg } from "@/lib/qr-svg";
import { raastForBill, type RaastQrSettings } from "@/lib/raast-qr";
import { matchPosShortcut, shortcutLabel } from "@/lib/pos-shortcuts";
import { useIsMac } from "@/hooks/useIsMac";
import { fmtDateTime } from "@/lib/date-format";
import { billReturnTotals, hasBillReturns, returnedLines, takenLine } from "@/lib/bill-returns";
import { billSaving, lineDiscount, offLabel } from "@/lib/discount";
import { planAccess } from "@/lib/trustedClock";

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");

/**
 * Sold at a discounted price (lib/discount): the normal price cut through and
 * the % off, under the line. Printed per billed unit, like the @ column.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- receipt lines are loosely typed throughout
const discountRow = (item: any, currency: string): string => {
  const d = lineDiscount(item);
  if (!d) return "";
  return `<tr class="sub"><td colspan="5">Was <s>${escapeHtml(formatAmount(d.originalUnitPrice, currency))}</s> &middot; <b>${escapeHtml(offLabel(d.pct))}</b></td></tr>`;
};

/** Where the item is kept, when Settings → Receipt says to print it. */
const shelfFor = (sale: { shop?: { show_shelf_on_receipt?: boolean } | null }, item: { shelf?: string | null }): string | null =>
  sale.shop?.show_shelf_on_receipt && item.shelf ? item.shelf : null;

const withLineBreaks = (value?: string | null) => escapeHtml(value ?? "").replace(/\n/g, "<br />");

/**
 * What the shop's receipt settings let onto the slip. Both the printed HTML and
 * the on-screen paper go through these, so a toggle can never show on one and
 * not the other — and the Settings preview, which renders the same paper,
 * shows exactly what will print.
 */
interface ReceiptGateSale {
  shop?: { show_previous_balance_on_receipt?: boolean; show_notes_on_receipt?: boolean } | null;
  previous_balance?: number | string | null;
  balance_due?: number | string | null;
  notes?: unknown;
}
const ledgerFor = (sale: ReceiptGateSale) =>
  sale.shop?.show_previous_balance_on_receipt ? receiptLedger(sale) : null;
/** The shop's bank QR, on a bill with something left to pay (lib/raast-qr). */
const payQrFor = (sale: { shop?: { raast_qr?: RaastQrSettings | null } | null; balance_due?: number | string | null }): string | null =>
  raastForBill(sale.shop?.raast_qr, Number(sale.balance_due ?? 0));
const noteFor = (sale: ReceiptGateSale): string | null =>
  sale.shop?.show_notes_on_receipt && typeof sale.notes === "string" && sale.notes.trim()
    ? sale.notes.trim()
    : null;

/** A cloth shop's "14 Taan · 14×20" under an item, and the bill's total of them (lib/cloth). */
const pieceNoteFor = (sale: any, item: any) => pieceNote(item, clothSettingsOf(sale.shop?.cloth_settings));
const pieceTotalsFor = (sale: any) => pieceTotals(sale.items ?? [], clothSettingsOf(sale.shop?.cloth_settings));

/** The shop's logo, when Settings → Receipt says to print it and there is one. */
const logoFor = (sale: { shop?: { show_logo_on_receipt?: boolean; logo_url?: string | null } | null }): string | null =>
  sale.shop?.show_logo_on_receipt && sale.shop.logo_url ? sale.shop.logo_url : null;

/** A customer as the receipt sees them; `custom_fields` are the shop's own fields' answers. */
type ReceiptCustomer = { name: string; phone: string | null; custom_fields?: unknown };
/** The shop's own customer fields set to print, that this customer filled in. */
const customFieldRowsFor = (sale: any, customer: ReceiptCustomer | null) =>
  customer ? receiptFieldRows(sale.shop?.party_fields, customer.custom_fields) : [];

export const buildReceiptPrintHtml = ({ sale, customer, currency, withTerms }: { sale: any; customer: ReceiptCustomer | null; currency: string; withTerms: boolean }) => {
  const showCustomer = sale.shop?.show_customer_on_receipt === true;
  const showImei = sale.shop?.show_imei_on_receipt === true;
  // Patient details always print on a lab sale — they identify whose sample it
  // is, which is not the same kind of optional nicety as the customer name.
  const labOrders: any[] = sale.lab_orders ?? [];
  const metaRows = [
    { label: "Receipt", value: orderNumberLabel(sale.receipt_number) },
    { label: "Date", value: fmtDateTime(sale.created_at) },
    ...(showCustomer && customer ? [{ label: "Customer", value: customer.name }] : []),
    ...(showCustomer && customer?.phone ? [{ label: "Phone", value: customer.phone }] : []),
    ...customFieldRowsFor(sale, customer),
    ...(sale.patient_name ? [{ label: "Patient", value: String(sale.patient_name) }] : []),
    ...(sale.patient_age || sale.patient_gender
      ? [{ label: "Age / Sex", value: [sale.patient_age, sale.patient_gender].filter(Boolean).join(" / ") }]
      : []),
    ...(sale.patient_phone ? [{ label: "Phone", value: String(sale.patient_phone) }] : []),
  ];

  // An oil shop's slip doubles as the customer's service reminder: the plate
  // identifies the car and the next reading is when to come back. Printed
  // whenever the sale has a record, like the patient rows — it is not a
  // "show customer details" nicety.
  const oil = sale.oil_change ?? null;
  const oilRows = oil
    ? [
        { label: "Vehicle", value: String(oil.vehicle_number ?? "") },
        ...(oil.make || oil.model_number
          ? [{ label: "Make / model", value: [oil.make, oil.model_number].filter(Boolean).join(" ") }]
          : []),
        ...(oil.visitor_name ? [{ label: "Name", value: String(oil.visitor_name) }] : []),
        ...(oil.phone ? [{ label: "Phone", value: String(oil.phone) }] : []),
        ...(oil.oil_changer ? [{ label: "Oil changer", value: String(oil.oil_changer) }] : []),
        ...(oil.current_km != null
          ? [{ label: "Current KM", value: Number(oil.current_km).toLocaleString() }]
          : []),
        ...(oil.next_km != null
          ? [{ label: "Next change at", value: `${Number(oil.next_km).toLocaleString()} km` }]
          : []),
      ]
    : [];

  // What kind of sale it was — Take away, Oil change, Dine-in · Table 4 — as
  // the slip's headline, boxed between double rules under the shop's name.
  const banner = orderBanner(sale);
  const bannerHtml = banner
    ? `<div class="banner"><div class="banner-title">${escapeHtml(banner.title)}</div>${
        banner.sub ? `<div class="banner-sub">${escapeHtml(banner.sub)}</div>` : ""
      }</div>`
    : "";

  // The car's details print under "VEHICLE" whenever the slip already says what
  // the sale was: a Take away bill with a car on it is a take-away, not an oil
  // change (NIAZ OIL, 2026-11-24). Only an untyped older bill says OIL CHANGE.
  const oilHtml = oilRows.length > 0
    ? `<div class="rule"></div>
       <div class="center small">${banner ? "VEHICLE" : "OIL CHANGE"}</div>
       <div class="meta">${oilRows
         .map((r) => `<div class="row"><span>${escapeHtml(r.label)}</span><span class="value">${escapeHtml(r.value)}</span></div>`)
         .join("")}</div>`
    : "";

  const labHtml = labOrders.length > 0
    ? `<div class="rule"></div>
       <div class="center small">LAB TOKEN${labOrders.length > 1 ? "S" : ""}</div>
       <div class="meta">${labOrders
         .map((o) => `<div class="row"><span>${escapeHtml(String(o.test_name ?? ""))}</span><span class="value">${escapeHtml(String(o.token_number ?? ""))}</span></div>`)
         .join("")}</div>`
    : "";

  // Description / Qty / Unit / @ / Amt, the way a counter bill reads: the unit
  // has its own column so "4.00 LIT" can't be mistaken for four bottles.
  // Quantities and prices are what was rung up, not the base units the line is
  // stored in — the customer is holding bottles.
  const itemsHtml = `
    <table class="items">
      <thead>
        <tr>
          <th class="d">Description</th>
          <th class="q">Qty</th>
          <th class="u">Unit</th>
          <th class="r">@</th>
          <th class="a">Amt</th>
        </tr>
      </thead>
      <tbody>
        ${sale.items
          // With returns inside the bill, the table shows what was TAKEN; what
          // came back is its own section below (lib/bill-returns).
          .filter((item: any) => Number(item.quantity) > 0 || Number(item.returned_quantity ?? 0) > 0)
          .map((raw: any) => {
            const item = takenLine(raw);
            const sold = soldAs(item);
            const imeis = showImei
              ? [item.imei1, item.imei2]
                  .filter(Boolean)
                  .map((v: string) => `<tr class="sub"><td colspan="5">IMEI ${escapeHtml(v)}</td></tr>`)
                  .join("")
              : "";
            const shelf = shelfFor(sale, item);
            const shelfRow = shelf ? `<tr class="sub"><td colspan="5">Shelf: ${escapeHtml(shelf)}</td></tr>` : "";
            return `
              <tr>
                <td class="d">${escapeHtml(item.product_name ?? "")}</td>
                <td class="q">${escapeHtml(formatUnitQty(sold.quantity))}</td>
                <td class="u">${escapeHtml(slipUnit(sale.shop, sold.unit))}</td>
                <td class="r">${escapeHtml(formatAmount(sold.unitPrice, currency))}</td>
                <td class="a">${escapeHtml(formatAmount(item.line_total, currency))}</td>
              </tr>
              ${pieceNoteFor(sale, item) ? `<tr class="sub"><td colspan="5">${escapeHtml(pieceNoteFor(sale, item))}</td></tr>` : ""}
              ${discountRow(item, currency)}
              ${imeis}
              ${shelfRow}`;
          })
          .join("")}
    </tbody>
    </table>`;

  const withReturns = hasBillReturns(sale.items);
  const returnTotals = withReturns ? billReturnTotals(sale.items) : null;
  const returnsHtml = withReturns
    ? `<div class="rule"></div>
       <div class="center small">RETURNED</div>
       <table class="items">
         <tbody>
           ${returnedLines(sale.items as any[])
             .map((item: any) => {
               const back = soldAs(item);
               return `
                 <tr>
                   <td class="d">${escapeHtml(item.product_name ?? "")}</td>
                   <td class="q">${escapeHtml(formatUnitQty(back.quantity))}</td>
                   <td class="u">${escapeHtml(slipUnit(sale.shop, back.unit))}</td>
                   <td class="r">${escapeHtml(formatAmount(back.unitPrice, currency))}</td>
                   <td class="a">-${escapeHtml(formatAmount(item.line_total, currency))}</td>
                 </tr>`;
             })
             .join("")}
         </tbody>
       </table>`
    : "";

  const ledger = ledgerFor(sale);
  const note = noteFor(sale);
  const payQr = payQrFor(sale);
  const taan = pieceTotalsFor(sale);
  const summaryRows = [
    taan
      ? `<div class="row"><span>${escapeHtml(taan.pieces)}</span><span class="value">${escapeHtml(taan.meters)} metres</span></div>`
      : "",
    ...(returnTotals
      ? [
          `<div class="row"><span>Sold</span><span class="value">${escapeHtml(formatMoney(returnTotals.taken, currency))}</span></div>`,
          `<div class="row"><span>Returned</span><span class="value">-${escapeHtml(formatMoney(returnTotals.returned, currency))}</span></div>`,
        ]
      : []),
    `<div class="row"><span>${returnTotals ? "Net" : "Subtotal"}</span><span class="value">${escapeHtml(formatMoney(sale.subtotal, currency))}</span></div>`,
    billSaving(sale.items ?? []) > 0
      ? `<div class="row"><span>You saved</span><span class="value">${escapeHtml(formatMoney(billSaving(sale.items ?? []), currency))}</span></div>`
      : "",
    Number(sale.discount) > 0
      ? `<div class="row"><span>Discount</span><span class="value">-${escapeHtml(formatMoney(sale.discount, currency))}</span></div>`
      : "",
    Number(sale.tax) > 0 && sale.shop?.show_tax_line !== false
      ? `<div class="row"><span>Tax</span><span class="value">${escapeHtml(formatMoney(sale.tax, currency))}</span></div>`
      : "",
    `<div class="total-row"><span>TOTAL</span><span class="value">${escapeHtml(formatMoney(sale.total, currency))}</span></div>`,
    // One line per tender, so the slip shows 300 cash + 500 wallet rather than
    // collapsing a split payment into whichever method happened to be biggest.
    ...((sale.payments ?? []).length > 0
      ? (sale.payments as Array<{ account_name: string; amount: number }>).map(
          (p) => `<div class="row small"><span>Paid (${escapeHtml(p.account_name)})</span><span class="value">${escapeHtml(formatMoney(p.amount, currency))}</span></div>`,
        )
      : [`<div class="row small"><span>Paid (${escapeHtml(sale.payment_method ?? "")})</span><span class="value">${escapeHtml(formatMoney(sale.amount_paid, currency))}</span></div>`]),
    Number(sale.change_due) > 0
      ? `<div class="row small"><span>Change</span><span class="value">${escapeHtml(formatMoney(sale.change_due, currency))}</span></div>`
      : "",
    // With an old balance on the khata, the three-line block below replaces
    // BALANCE DUE — "this bill" in it IS the balance due, so both would repeat.
    !ledger && Number(sale.balance_due ?? 0) > 0
      ? `<div class="total-row" style="font-size:14px;"><span>BALANCE DUE</span><span class="value">${escapeHtml(formatMoney(sale.balance_due, currency))}</span></div>`
      : "",
    ledger
      ? `<div class="rule"></div>` +
        `<div class="row small"><span>${escapeHtml(ledger.previousLabel)}</span><span class="value">${escapeHtml(formatMoney(ledger.previous, currency))}</span></div>` +
        `<div class="row small"><span>This bill</span><span class="value">${escapeHtml(formatMoney(ledger.thisBill, currency))}</span></div>` +
        `<div class="total-row" style="font-size:14px;"><span>${escapeHtml(ledger.totalLabel)}</span><span class="value">${escapeHtml(formatMoney(ledger.total, currency))}</span></div>`
      : "",
    note
      ? `<div class="rule"></div><div class="small note">Note: ${withLineBreaks(note)}</div>`
      : "",
  ]
    .filter(Boolean)
    .join("");

  return `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>Receipt ${escapeHtml(orderNumberLabel(sale.receipt_number))}</title>
      <style>
        @page { margin: 0; }
        * { box-sizing: border-box; }
        html, body {
          margin: 0;
          padding: 0;
          background: #ffffff;
          color: #000000;
          /* Courier's thin strokes print faint on a thermal head. Arial's real
             bold face prints dark and stays crisp — unlike a synthetic
             double-strike, which just smudges. */
          font-family: Arial, Helvetica, "Segoe UI", sans-serif;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
        }
        body {
          /* The page the driver hands us is the full 80mm roll, but an 80mm
             head only prints 576 dots = 72mm of it, leaving ~3.75mm dead on
             each side. Anything drawn out there is physically cut off, so cap
             the slip at that 72mm print window rather than the paper width.
             A 100% width keeps it correct on a 58mm roll too, where the page
             is already narrower than the cap. */
          width: 100%;
          max-width: 72mm;
          margin: 0 auto;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .receipt {
          width: 100%;
          /* Side padding keeps text off both edges, and buys a few mm of slack
             for heads whose print window is a shade narrower than nominal. */
          padding: 4mm 3mm 6mm;
          font-size: 13px;
          line-height: 1.45;
        }
        .center { text-align: center; }
        .title {
          font-size: 18px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .small { font-size: 12px; }
        .note {
          white-space: pre-line;
          word-break: break-word;
        }
        .rule {
          border-top: 1px solid #000000;
          margin: 7px 0;
        }
        .row {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 8px;
        }
        .row > :first-child {
          flex: 0 1 auto;
          min-width: 0;
          overflow-wrap: break-word;
        }
        .row > .value {
          flex: 1 1 auto;
          min-width: 0;
          text-align: right;
          word-break: break-word;
        }
        /* Money never breaks: a long account name wraps beside it instead.
           (It used to squeeze the amount to one letter a line.) */
        .sums .row > .value, .sums .total-row > .value {
          flex: 0 0 auto;
          white-space: nowrap;
        }
        /* The itemised table. Description takes whatever is left after the
           four numeric columns, which are sized to their widest realistic
           content so the money columns stay aligned down the slip. */
        .items {
          width: 100%;
          border-collapse: collapse;
          font-weight: 400;
          font-size: 12px;
          table-layout: fixed;
        }
        .items th {
          font-weight: 700;
          text-align: left;
          border-bottom: 1px solid #000;
          padding: 0 0 2px;
        }
        .items td {
          vertical-align: top;
          padding: 3px 0;
          word-break: break-word;
          overflow-wrap: anywhere;
        }
        .items .d { width: auto; padding-right: 3px; }
        .items .q { width: 12%; text-align: right; padding-right: 3px; }
        .items .u { width: ${isCloth(sale.shop) ? "11%" : "13%"}; text-align: left; padding-right: 3px; }
        .items .r { width: ${isCloth(sale.shop) ? "19%" : "21%"}; text-align: right; padding-right: 3px; }
        .items .a { width: ${isCloth(sale.shop) ? "28%" : "22%"}; text-align: right; }
        .items th.q, .items th.r, .items th.a { text-align: right; }
        .items tr.sub td { padding: 0 0 3px; font-size: 11px; }
        .item {
          margin-bottom: 6px;
          /* Item lines print in Arial Regular so the bold header, totals and
             footer stand out against them. Arial ships Regular and Bold only,
             so this is the smallest real step down that exists — a 500 or 600
             would just snap back to Bold. */
          font-weight: 400;
        }
        .item-name {
          white-space: normal;
          word-break: break-word;
          overflow-wrap: anywhere;
          margin-bottom: 2px;
        }
        .total-row {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 8px;
          font-size: 16px;
          font-weight: 700;
          border-top: 2px solid #000000;
          margin-top: 5px;
          padding-top: 5px;
        }
        .value {
          text-align: right;
        }
        /* Terms can run several lines, so print them lighter and tighter than
           the body — they are reference text, not the transaction. */
        .terms {
          font-size: 11px;
          font-weight: 400;
          line-height: 1.35;
          word-break: break-word;
        }
        .terms ul, .terms ol { margin: 2px 0; padding-inline-start: 4mm; }
        .terms li { margin: 0; }
        .terms p { margin: 0 0 2px; }
        .a4-only { display: none; }
        .banner { margin: 6px 0 8px; padding: 3px 0; border-top: 3px double #000; border-bottom: 3px double #000; text-align: center; }
        .banner-title { font-size: 17px; font-weight: 800; letter-spacing: 0.2em; text-transform: uppercase; }
        .banner-sub { font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; }
      </style>
    </head>
    <body>
      <div class="receipt" dir="ltr">
        <div class="center">
          ${printHeadHtml(sale.shop?.name ?? "", (n) => `<div class="title">${n}</div>`, { ownLogo: logoFor(sale) })}
          ${sale.shop?.address ? `<div class="small note">${withLineBreaks(sale.shop.address)}</div>` : ""}
          ${sale.shop?.phone ? `<div class="small">${escapeHtml(sale.shop.phone)}</div>` : ""}
          ${sale.shop?.receipt_header ? `<div class="small note" style="margin-top:4px;">${withLineBreaks(sale.shop.receipt_header)}</div>` : ""}
        </div>

        <div class="doc a4-only">SALES RECEIPT</div>
        ${bannerHtml || `<div class="rule head-rule"></div>`}

        <div class="small meta">
          ${metaRows
            .map(
              (row) => `<div class="row"><span>${escapeHtml(row.label)}</span><span class="value">${escapeHtml(row.value)}</span></div>`
            )
            .join("")}
        </div>

        ${oilHtml}

        ${labHtml}

        <div class="rule table-rule"></div>

        <div>${itemsHtml}</div>
        ${returnsHtml}

        <div class="rule table-rule"></div>

        <div class="sums">${summaryRows}</div>

        ${payQr ? `<div class="rule"></div><div class="center small" style="page-break-inside:avoid;"><div style="margin-bottom:4px;">Scan to pay ${escapeHtml(formatMoney(sale.balance_due, currency))}</div>${qrSvg(payQr)}${sale.shop?.raast_qr?.label ? `<div>${escapeHtml(sale.shop.raast_qr.label)}</div>` : ""}</div>` : ""}

        ${sale.shop?.receipt_footer ? `<div class="rule foot"></div><div class="center small note">${withLineBreaks(sale.shop.receipt_footer)}</div>` : ""}

        ${withTerms && sale.shop?.receipt_terms ? `<div class="rule"></div><div class="terms">${termsToPrintHtml(sale.shop.receipt_terms)}</div>` : ""}

        <div class="center small" style="margin-top:8px;">** Thank you **</div>
      </div>
      <script>
        window.onload = () => {
          setTimeout(() => {
            window.focus();
            window.print();
          }, 150);
        };
      </script>
    </body>
  </html>`;
};

/**
 * The receipt paper itself — shared by the receipt dialog and the live preview
 * in Settings → Receipt, so the preview can never drift from what the counter
 * actually hands over. Everything it shows comes off `sale`, including the shop
 * settings on `sale.shop`; the preview passes the form's unsaved values there.
 */
export const ReceiptPaper = ({
  sale,
  customer,
  withTerms,
}: {
  sale: any;
  customer: ReceiptCustomer | null;
  withTerms: boolean;
}) => {
  const cur = sale.shop?.currency ?? "USD";
  const terms: string = sale.shop?.receipt_terms ?? "";
  const ledger = ledgerFor(sale);
  const note = noteFor(sale);
  const payQr = payQrFor(sale);
  // Solid rules print crisper than dashed on a thermal head; the preview
  // mirrors the printed slip so what the cashier sees is what comes out.
  const dashed = "border-t border-black my-2";
  return (
    <div
      id="receipt-print"
      dir="ltr"
      className="w-full max-w-[72mm] mx-auto bg-white text-black font-sans font-bold text-[13px] leading-[1.45] [font-variant-numeric:tabular-nums]"
      style={{ direction: "ltr", unicodeBidi: "isolate" }}
    >
      <div className="text-center">
        <PrintShopHeading name={sale.shop?.name ?? ""} ownLogo={logoFor(sale)} logoClassName="mx-auto mb-1.5 block max-h-[22mm] max-w-[48mm] object-contain">
          <div className="font-bold text-base uppercase tracking-[0.08em]">{sale.shop?.name}</div>
        </PrintShopHeading>
        {sale.shop?.address && <div className="text-[11px] whitespace-pre-line break-words">{sale.shop.address}</div>}
        {sale.shop?.phone && <div className="text-[11px]">{sale.shop.phone}</div>}
        {sale.shop?.receipt_header && <div className="text-[11px] mt-1 whitespace-pre-line break-words">{sale.shop.receipt_header}</div>}
      </div>

      {(() => {
        const banner = orderBanner(sale);
        return banner ? (
          <div className="mt-1.5 mb-2 border-y-[3px] border-double border-black py-0.5 text-center">
            <div className="text-[17px] font-extrabold uppercase tracking-[0.2em]">{banner.title}</div>
            {banner.sub && <div className="text-[12px] uppercase tracking-[0.12em]">{banner.sub}</div>}
          </div>
        ) : null;
      })()}

      {/* The banner's double rules already close the header. */}
      {!orderBanner(sale) && <div className={dashed} />}

      <div className="text-[11px] space-y-0.5">
        <div className="flex items-start justify-between gap-2"><span className="shrink-0">Receipt</span><span className="min-w-0 max-w-[58%] text-right break-words">{orderNumberLabel(sale.receipt_number)}</span></div>
        <div className="flex items-start justify-between gap-2"><span className="shrink-0">Date</span><span className="min-w-0 max-w-[58%] text-right break-words">{fmtDateTime(sale.created_at)}</span></div>
        {sale.shop?.show_customer_on_receipt && customer && (
          <div className="flex items-start justify-between gap-2"><span className="shrink-0">Customer</span><span className="min-w-0 max-w-[58%] text-right break-words">{customer.name}</span></div>
        )}
        {sale.shop?.show_customer_on_receipt && customer?.phone && (
          <div className="flex items-start justify-between gap-2"><span className="shrink-0">Phone</span><span className="min-w-0 max-w-[58%] text-right break-words">{customer.phone}</span></div>
        )}
        {customFieldRowsFor(sale, customer).map((r) => (
          <div key={r.label} className="flex items-start justify-between gap-2"><span className="shrink-0">{r.label}</span><span className="min-w-0 max-w-[58%] text-right break-words">{r.value}</span></div>
        ))}
        {sale.patient_name && (
          <div className="flex items-start justify-between gap-2"><span className="shrink-0">Patient</span><span className="min-w-0 max-w-[58%] text-right break-words">{sale.patient_name}</span></div>
        )}
        {(sale.patient_age || sale.patient_gender) && (
          <div className="flex items-start justify-between gap-2"><span className="shrink-0">Age / Sex</span><span className="min-w-0 max-w-[58%] text-right break-words">{[sale.patient_age, sale.patient_gender].filter(Boolean).join(" / ")}</span></div>
        )}
        {sale.patient_phone && (
          <div className="flex items-start justify-between gap-2"><span className="shrink-0">Phone</span><span className="min-w-0 max-w-[58%] text-right break-words">{sale.patient_phone}</span></div>
        )}
      </div>

      {sale.oil_change && (
        <>
          <div className={dashed} />
          <div className="text-center text-[11px]">{orderBanner(sale) ? "VEHICLE" : "OIL CHANGE"}</div>
          <div className="text-[11px] space-y-0.5 mt-0.5">
            {[
              ["Vehicle", String(sale.oil_change.vehicle_number ?? "")],
              ["Make / model", [sale.oil_change.make, sale.oil_change.model_number].filter(Boolean).join(" ")],
              ["Name", sale.oil_change.visitor_name ?? ""],
              ["Phone", sale.oil_change.phone ?? ""],
              ["Oil changer", sale.oil_change.oil_changer ?? ""],
              ["Current KM", sale.oil_change.current_km == null ? "" : Number(sale.oil_change.current_km).toLocaleString()],
              ["Next change at", sale.oil_change.next_km == null ? "" : `${Number(sale.oil_change.next_km).toLocaleString()} km`],
            ]
              .filter(([, v]) => v !== "")
              .map(([label, v]) => (
                <div key={label} className="flex items-start justify-between gap-2">
                  <span className="shrink-0">{label}</span>
                  <span className="min-w-0 max-w-[58%] text-right break-words">{v}</span>
                </div>
              ))}
          </div>
        </>
      )}

      {(sale.lab_orders ?? []).length > 0 && (
        <>
          <div className={dashed} />
          <div className="text-center text-[11px]">LAB TOKEN{sale.lab_orders.length > 1 ? "S" : ""}</div>
          <div className="text-[11px] space-y-0.5 mt-0.5">
            {sale.lab_orders.map((o: any) => (
              <div key={o.id} className="flex items-start justify-between gap-2">
                <span className="min-w-0 break-words">{o.test_name}</span>
                <span className="shrink-0 font-bold">{o.token_number}</span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className={dashed} />

      {/* Same Description / Qty / Unit / @ / Amt table the printer gets,
          so what's on screen is what comes off the roll. */}
      <table className="w-full table-fixed border-collapse font-normal text-[11px]">
        <thead>
          <tr className="border-b border-current">
            <th className="text-start font-bold pb-0.5 pe-1">Description</th>
            <th className="text-end font-bold pb-0.5 pe-1 w-[12%]">Qty</th>
            <th className={`text-start font-bold pb-0.5 pe-1 ${isCloth(sale.shop) ? "w-[11%]" : "w-[13%]"}`}>Unit</th>
            <th className={`text-end font-bold pb-0.5 pe-1 ${isCloth(sale.shop) ? "w-[19%]" : "w-[21%]"}`}>@</th>
            <th className={`text-end font-bold pb-0.5 ${isCloth(sale.shop) ? "w-[28%]" : "w-[22%]"}`}>Amt</th>
          </tr>
        </thead>
        <tbody>
          {sale.items
            .filter((raw: any) => Number(raw.quantity) > 0 || Number(raw.returned_quantity ?? 0) > 0)
            .map((raw: any, i: number) => {
            const it = takenLine(raw);
            const sold = soldAs(it);
            const imeis = sale.shop?.show_imei_on_receipt
              ? [it.imei1, it.imei2].filter(Boolean)
              : [];
            return (
              <Fragment key={i}>
                <tr className="align-top">
                  <td className="py-0.5 pe-1 break-words [overflow-wrap:anywhere]">{it.product_name}</td>
                  <td className="py-0.5 pe-1 text-end tabular-nums">{formatUnitQty(sold.quantity)}</td>
                  <td className="py-0.5 pe-1 break-words">{slipUnit(sale.shop, sold.unit)}</td>
                  <td className="py-0.5 pe-1 text-end tabular-nums break-words">{formatAmount(sold.unitPrice, cur)}</td>
                  <td className="py-0.5 text-end tabular-nums break-words">{formatAmount(it.line_total, cur)}</td>
                </tr>
                {(() => {
                  const d = lineDiscount(it);
                  return d ? (
                    <tr><td colSpan={5} className="pb-0.5 text-[10px]">Was <s>{formatAmount(d.originalUnitPrice, cur)}</s> · <b>{offLabel(d.pct)}</b></td></tr>
                  ) : null;
                })()}
                {pieceNoteFor(sale, it) && (
                  <tr><td colSpan={5} className="pb-0.5 text-[10px]">{pieceNoteFor(sale, it)}</td></tr>
                )}
                {imeis.map((v: string, k: number) => (
                  <tr key={k}><td colSpan={5} className="pb-0.5 text-[10px]">IMEI {v}</td></tr>
                ))}
                {shelfFor(sale, it) && (
                  <tr><td colSpan={5} className="pb-0.5 text-[10px]">Shelf: {shelfFor(sale, it)}</td></tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>

      {hasBillReturns(sale.items) && (
        <>
          <div className={dashed} />
          <div className="text-center text-[11px] font-bold">RETURNED</div>
          <table className="w-full table-fixed border-collapse font-normal text-[11px]">
            <tbody>
              {returnedLines(sale.items as any[]).map((it: any, i: number) => {
                const back = soldAs(it);
                return (
                  <tr key={i} className="align-top">
                    <td className="py-0.5 pe-1 break-words [overflow-wrap:anywhere]">{it.product_name}</td>
                    <td className="py-0.5 pe-1 text-end tabular-nums w-[12%]">{formatUnitQty(back.quantity)}</td>
                    <td className="py-0.5 pe-1 break-words w-[13%]">{slipUnit(sale.shop, back.unit)}</td>
                    <td className="py-0.5 pe-1 text-end tabular-nums break-words w-[21%]">{formatAmount(back.unitPrice, cur)}</td>
                    <td className="py-0.5 text-end tabular-nums break-words w-[22%]">-{formatAmount(it.line_total, cur)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}

      <div className={dashed} />

      <div className="space-y-0.5">
        {hasBillReturns(sale.items) && (() => {
          const rt = billReturnTotals(sale.items);
          return (
            <>
              <div className="flex justify-between gap-2"><span>Sold</span><span className="tabular-nums text-right shrink-0 whitespace-nowrap">{formatMoney(rt.taken, cur)}</span></div>
              <div className="flex justify-between gap-2"><span>Returned</span><span className="tabular-nums text-right shrink-0 whitespace-nowrap">-{formatMoney(rt.returned, cur)}</span></div>
            </>
          );
        })()}
        {pieceTotalsFor(sale) && (
          <div className="flex justify-between gap-2"><span>{pieceTotalsFor(sale)!.pieces}</span><span className="tabular-nums text-right shrink-0 whitespace-nowrap">{pieceTotalsFor(sale)!.meters} metres</span></div>
        )}
        <div className="flex justify-between gap-2"><span>{hasBillReturns(sale.items) ? "Net" : "Subtotal"}</span><span className="tabular-nums text-right shrink-0 whitespace-nowrap">{formatMoney(sale.subtotal, cur)}</span></div>
        {billSaving(sale.items ?? []) > 0 && (
          <div className="flex justify-between gap-2"><span>You saved</span><span className="tabular-nums text-right shrink-0 whitespace-nowrap">{formatMoney(billSaving(sale.items ?? []), cur)}</span></div>
        )}
        {Number(sale.discount) > 0 && (
          <div className="flex justify-between gap-2"><span>Discount</span><span className="tabular-nums text-right shrink-0 whitespace-nowrap">-{formatMoney(sale.discount, cur)}</span></div>
        )}
        {Number(sale.tax) > 0 && (sale.shop?.show_tax_line !== false) && (
          <div className="flex justify-between gap-2"><span>Tax</span><span className="tabular-nums text-right shrink-0 whitespace-nowrap">{formatMoney(sale.tax, cur)}</span></div>
        )}
        <div className="border-t border-black mt-1 pt-1 flex justify-between gap-2 font-bold text-[13px]">
          <span>TOTAL</span><span className="tabular-nums text-right shrink-0 whitespace-nowrap">{formatMoney(sale.total, cur)}</span>
        </div>
        {(sale.payments ?? []).length > 0 ? (
          (sale.payments as Array<{ account_name: string; amount: number }>).map((p, i) => (
            <div key={i} className="flex justify-between text-[11px] gap-2">
              <span>Paid ({p.account_name})</span>
              <span className="tabular-nums text-right shrink-0 whitespace-nowrap">{formatMoney(p.amount, cur)}</span>
            </div>
          ))
        ) : (
          <div className="flex justify-between text-[11px] gap-2"><span>Paid ({sale.payment_method})</span><span className="tabular-nums text-right shrink-0 whitespace-nowrap">{formatMoney(sale.amount_paid, cur)}</span></div>
        )}
        {Number(sale.change_due) > 0 && (
          <div className="flex justify-between text-[11px] gap-2"><span>Change</span><span className="tabular-nums text-right shrink-0 whitespace-nowrap">{formatMoney(sale.change_due, cur)}</span></div>
        )}
        {/* With an old balance, the block below replaces BALANCE DUE —
            "this bill" in it IS the balance due. */}
        {!ledger && Number(sale.balance_due ?? 0) > 0 && (
          <div className="border-t border-black mt-1 pt-1 flex justify-between gap-2 font-bold text-[13px]">
            <span>BALANCE DUE</span>
            <span className="tabular-nums text-right shrink-0 whitespace-nowrap">{formatMoney(sale.balance_due, cur)}</span>
          </div>
        )}
      </div>

      {ledger && (
        <>
          <div className={dashed} />
          <div className="space-y-0.5">
            <div className="flex justify-between text-[11px] gap-2"><span>{ledger.previousLabel}</span><span className="tabular-nums text-right shrink-0 whitespace-nowrap">{formatMoney(ledger.previous, cur)}</span></div>
            <div className="flex justify-between text-[11px] gap-2"><span>This bill</span><span className="tabular-nums text-right shrink-0 whitespace-nowrap">{formatMoney(ledger.thisBill, cur)}</span></div>
            <div className="border-t border-black mt-1 pt-1 flex justify-between gap-2 font-bold text-[13px]">
              <span>{ledger.totalLabel}</span>
              <span className="tabular-nums text-right shrink-0 whitespace-nowrap">{formatMoney(ledger.total, cur)}</span>
            </div>
          </div>
        </>
      )}

      {note && (
        <>
          <div className={dashed} />
          <div className="text-[11px] whitespace-pre-line break-words">Note: {note}</div>
        </>
      )}

      {payQr && (
        <>
          <div className={dashed} />
          <div className="text-center text-[11px] space-y-1">
            <div>Scan to pay {formatMoney(sale.balance_due, cur)}</div>
            <div dangerouslySetInnerHTML={{ __html: qrSvg(payQr) }} />
            {sale.shop?.raast_qr?.label && <div>{sale.shop.raast_qr.label}</div>}
          </div>
        </>
      )}

      {sale.shop?.receipt_footer && (
        <>
          <div className={dashed} />
          <div className="text-center text-[11px] whitespace-pre-line break-words">{sale.shop.receipt_footer}</div>
        </>
      )}

      {withTerms && terms && (
        <>
          <div className={dashed} />
          <div
            className="text-[11px] font-normal leading-[1.35] break-words [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:ps-4 [&_ol]:ps-4"
            dangerouslySetInnerHTML={{ __html: termsToPrintHtml(terms) }}
          />
        </>
      )}

      <div className="text-center text-[11px] mt-2">** Thank you **</div>
    </div>
  );
};

export const ReceiptDialog = ({ sale: given, onClose }: { sale: any; onClose: () => void }) => {
  // Where each item is kept, looked up in the till's own store (lib/receiptShelves).
  const [placedItems, setPlacedItems] = useState<{ from: any[]; items: any[] } | null>(null);
  useEffect(() => {
    let live = true;
    const from = given.items;
    if (!from) return;
    void withLocalShelves<any>(given.shop, from).then((items) => {
      if (live && items !== from) setPlacedItems({ from, items });
    });
    return () => { live = false; };
  }, [given.items, given.shop]);
  const sale = placedItems && placedItems.from === given.items ? { ...given, items: placedItems.items } : given;
  const cur = sale.shop?.currency ?? "USD";
  const { currentShop } = useShop();
  const isPro = planAccess(currentShop).active;
  const [sent, setSent] = useState(false);
  const [customer, setCustomer] = useState<ReceiptCustomer | null>(sale.customer ?? null);
  const terms: string = sale.shop?.receipt_terms ?? "";
  // Shop-wide default, overridable per print from the toggle below the paper.
  const [withTerms, setWithTerms] = useState(sale.shop?.print_terms_by_default !== false);

  // The till hands over a customer without their custom fields; fetch them
  // when the shop prints any, so the slip and its reprint read the same.
  const wantsCustomFields = ((sale.shop?.party_fields ?? []) as { on_receipt?: boolean }[]).some((f) => f.on_receipt);
  const missingCustom = !!sale.customer && wantsCustomFields && sale.customer.custom_fields === undefined;
  useEffect(() => {
    if (!sale.customer_id || (sale.customer && !missingCustom)) return;
    // The terminal's own copy first, so an offline till prints them too.
    const id = sale.customer_id as string;
    void getById<ReceiptCustomer>("suppliers", id)
      .then((row) => row ?? rpc<ReceiptCustomer | null>("getCustomerLiteAction", id))
      .then((data) => data && setCustomer({ name: data.name, phone: data.phone ?? null, custom_fields: data.custom_fields }))
      .catch(() => { /* ignore — receipt still prints without the name */ });
  }, [sale.customer, sale.customer_id, missingCustom]);

  /** On this computer's usual paper, or on `paper` for this once. */
  const print = (paper?: ReceiptPaperSize) => {
    // Printed the instant the slip opens, the shelves may not be in yet: wait for them.
    void withLocalShelves<any>(sale.shop, sale.items ?? [])
      .then((items) => printReceipt("sale", buildReceiptPrintHtml({ sale: { ...sale, items }, customer, currency: cur, withTerms }), paper))
      .catch((e) => toast.error(e instanceof Error ? e.message : "Could not print"));
  };

  /**
   * Opens the shopkeeper's own WhatsApp — desktop app or web — with the
   * receipt already written out, exactly like the debt reminders. They press
   * send, so it goes from their number.
   */
  const sendWhatsApp = () => {
    if (!customer?.phone) return toast.error("Customer has no phone number");

    const message = buildReceiptMessage({
      shopName: sale.shop?.name ?? "",
      receiptNumber: orderNumberLabel(sale.receipt_number),
      date: fmtDateTime(sale.created_at),
      customerName: customer.name,
      // What was taken, then what came back inside the bill (negative), so
      // the message adds up to the same net figure as the paper.
      lines: [
        ...(sale.items ?? [])
          .filter((it: any) => Number(it.quantity) > 0 || Number(it.returned_quantity ?? 0) > 0)
          .map((raw: any) => {
            const it = takenLine(raw);
            return {
              name: [it.product_name, pieceNoteFor(sale, it)].filter(Boolean).join(" · "),
              quantity: Number(it.quantity),
              unit_label: it.unit_label,
              line_total: Number(it.line_total),
            };
          }),
        ...returnedLines((sale.items ?? []) as any[]).map((it: any) => ({
          name: `Returned: ${it.product_name}`,
          quantity: Number(it.quantity),
          unit_label: it.unit_label,
          line_total: -Number(it.line_total),
        })),
      ],
      subtotal: Number(sale.subtotal ?? 0),
      discount: Number(sale.discount ?? 0),
      tax: sale.shop?.show_tax_line === false ? 0 : Number(sale.tax ?? 0),
      total: Number(sale.total),
      paid: Number(sale.amount_paid ?? 0),
      due: Number(sale.balance_due ?? 0),
      // The same gates as the paper, so WhatsApp says what the slip says.
      ledger: ledgerFor(sale),
      notes: noteFor(sale),
      currency: cur,
      footer: sale.shop?.receipt_footer ?? null,
      formatMoney,
    });

    if (!openWhatsApp(customer.phone, message)) return toast.error("That phone number doesn't look like a WhatsApp number");
    setSent(true);
  };

  const isMac = useIsMac();
  /**
   * Ctrl/Cmd+W WhatsApp, Ctrl/Cmd+P print, Ctrl/Cmd+N new sale — while the slip
   * is open. The app menu deliberately claims neither Ctrl+W nor Ctrl+N
   * (electron/main.ts), or it would take them before this ever saw them.
   * Captured on window, ahead of the page: Ctrl+P would otherwise print the
   * whole screen instead of the receipt. Re-subscribed each render so the
   * handlers always see the current customer and sent state.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const hit = matchPosShortcut(e);
      if (!hit || hit === "checkout" || hit === "clearCart") return;
      e.preventDefault();
      e.stopPropagation();
      if (hit === "print") print();
      else if (hit === "newSale") onClose();
      else if (hit === "whatsapp") {
        if (!customer?.phone) toast.error("Customer has no phone number");
        else if (!isPro) toast.error("WhatsApp receipts are a Pro feature");
        else if (!sent) sendWhatsApp();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const kbd = (s: Parameters<typeof shortcutLabel>[0]) => (
    <kbd className="ms-2 rounded border border-gray-300 bg-gray-50 px-1 text-[10px] font-medium text-gray-500">
      {shortcutLabel(s, isMac)}
    </kbd>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      {/* Column layout: only the paper scrolls, so Print/WhatsApp/New sale stay
          on screen no matter how many lines the sale has or how short the
          laptop screen is. */}
      <DialogContent data-enter-chain="off" className="sm:max-w-md p-0 sm:p-0 md:p-0 gap-0 overflow-hidden bg-white text-black flex flex-col max-h-[100dvh] sm:max-h-[calc(100dvh-2rem)]">
        <div className="px-4 pt-10 pb-3 flex justify-center flex-1 min-h-0 overflow-y-auto">
          <ReceiptPaper sale={sale} customer={customer} withTerms={withTerms} />
        </div>

        <DialogHeader className="sr-only">
          <DialogTitle>Receipt {orderNumberLabel(sale.receipt_number)}</DialogTitle>
        </DialogHeader>

        {/* Receipt is a white "paper" preview, so keep the footer buttons light in any theme. */}
        {/* Per-print override of the shop's terms default. */}
        {terms && (
          <label className="flex items-center gap-2 px-4 pt-3 text-sm text-gray-700 bg-white shrink-0 border-t border-gray-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={withTerms}
              onChange={(e) => setWithTerms(e.target.checked)}
              className="size-4 accent-black"
            />
            Print terms &amp; conditions
          </label>
        )}

        <DialogFooter className={`p-4 pt-3 print:hidden flex-col sm:flex-row sm:flex-wrap gap-2 sm:gap-2 sm:space-x-0 bg-white shrink-0 ${terms ? "" : "border-t border-gray-200"}`}>
          {customer?.phone && (
            isPro ? (
              <Button variant="outline" onClick={sendWhatsApp} disabled={sent} className="w-full sm:w-auto sm:flex-1 border-gray-300 bg-white text-gray-900 hover:bg-gray-100 hover:text-gray-900">
                <MessageCircle className="size-4 mr-2" />
                {sent ? "Opened" : "WhatsApp"}
                {!sent && kbd("whatsapp")}
              </Button>
            ) : (
              <Button asChild variant="outline" className="w-full sm:w-auto sm:flex-1 border-gray-300 bg-white text-gray-900 hover:bg-gray-100 hover:text-gray-900">
                <Link to="/billing">
                  <Sparkles className="size-4 mr-2" />
                  WhatsApp (Pro)
                </Link>
              </Button>
            )
          )}
          {/* Cafe orders: the kitchen's copy — items and table, no prices. Other
              stores can mark a bill Delivery too, but they have no kitchen. */}
          {sale.order_type && sale.shop?.store_type === "cafe" && (
            <Button
              variant="outline"
              onClick={() => void printRollSlip(buildKitchenSlipHtml(sale, sale.shop?.name ?? "", fmtDateTime(sale.created_at)))}
              className="w-full sm:w-auto sm:flex-1 border-gray-300 bg-white text-gray-900 hover:bg-gray-100 hover:text-gray-900"
            >
              <ChefHat className="size-4 mr-2" /> Kitchen slip
            </Button>
          )}
          <Button variant="outline" onClick={() => print()} className="w-full sm:w-auto sm:flex-1 border-gray-300 bg-white text-gray-900 hover:bg-gray-100 hover:text-gray-900">
            <Printer className="size-4 mr-2" /> Print
            {kbd("print")}
          </Button>
          <OtherPaperButton kind="sale" onPrint={print} className="w-full sm:w-auto sm:flex-1 border-gray-300 bg-white text-gray-900 hover:bg-gray-100 hover:text-gray-900" />
          <Button onClick={onClose} className="w-full sm:w-auto sm:flex-1 bg-gradient-primary text-primary-foreground border-0 hover:opacity-90">
            New sale
            <kbd className="ms-2 rounded border border-white/40 px-1 text-[10px] font-medium text-white/80">{shortcutLabel("newSale", isMac)}</kbd>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
