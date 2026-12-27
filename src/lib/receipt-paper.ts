/**
 * Which paper each receipt prints on, and the full-page (A4 / A5) version of a
 * receipt. A5 landscape is half an A4 sheet: the size of a cloth wholesaler's
 * printed invoice book.
 *
 * Kept per COMPUTER (localStorage), like the label size: the printer is plugged
 * into this one, not into the store.
 *
 * ⚠️ The page version is the SAME slip HTML the 80mm roll gets, with a stylesheet
 * added on top, so the two can never say different things. The builders mark
 * their parts for it: `.meta` (number, date, person), `.doc` (what it is),
 * `.sums` (the totals) and `.foot`. Those classes do nothing on the roll.
 *
 * Pure apart from localStorage. COPIED verbatim to the desktop app, where
 * `src/test/receipt-a4.test.ts` pins it.
 */
/** "a4" on its own is A4 portrait: the value saved before landscape existed. */
export type ReceiptPaperSize = "roll" | "a4" | "a4-landscape" | "a5-landscape" | "a5";
export type ReceiptKind = "sale" | "purchase" | "return" | "payment" | "order";

export const RECEIPT_KINDS: { kind: ReceiptKind; label: string }[] = [
  { kind: "sale", label: "Sale receipt" },
  { kind: "purchase", label: "Purchase voucher" },
  { kind: "return", label: "Return receipt" },
  { kind: "payment", label: "Ledger payment receipt" },
  { kind: "order", label: "Purchase and delivery orders" },
];

export const PAPER_LABEL: Record<ReceiptPaperSize, string> = {
  roll: "80mm roll",
  a4: "A4 portrait",
  "a4-landscape": "A4 landscape",
  "a5-landscape": "A5 landscape (half of A4)",
  a5: "A5 portrait",
};
export const PAPER_SIZES = Object.keys(PAPER_LABEL) as ReceiptPaperSize[];

/** The sheet and which way round it is; null = the roll. */
export function pageOf(paper: ReceiptPaperSize): { size: "A4" | "A5"; landscape: boolean } | null {
  if (paper === "roll") return null;
  return { size: paper.startsWith("a5") ? "A5" : "A4", landscape: paper.endsWith("-landscape") };
}

export interface ReceiptPrintPrefs {
  paper: Record<ReceiptKind, ReceiptPaperSize>;
  /** Printer names as the computer knows them; null = ask each time (desktop only). */
  rollPrinter: string | null;
  /** For every full page, A4 and A5 alike. */
  a4Printer: string | null;
}

const KEY = "ucu.receiptPrint";

export function normalizePrintPrefs(raw: unknown): ReceiptPrintPrefs {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const paper = (o.paper && typeof o.paper === "object" ? o.paper : {}) as Record<string, unknown>;
  const name = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  return {
    paper: Object.fromEntries(
      RECEIPT_KINDS.map(({ kind }) => [kind, PAPER_SIZES.includes(paper[kind] as ReceiptPaperSize) ? paper[kind] : "roll"]),
    ) as Record<ReceiptKind, ReceiptPaperSize>,
    rollPrinter: name(o.rollPrinter),
    a4Printer: name(o.a4Printer),
  };
}

/** ⚠️ Browser only: never call it while rendering on the server. */
export function loadPrintPrefs(): ReceiptPrintPrefs {
  try {
    return normalizePrintPrefs(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return normalizePrintPrefs(null);
  }
}

export function savePrintPrefs(prefs: ReceiptPrintPrefs): void {
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private window: this visit only */ }
}

/** "Classic": centred heading, ruled title, plain table, totals at the right. */
const PAGE_CSS = `
  body { max-width: none; font-weight: 400; }
  .receipt, .slip { padding: 0; font-size: 11pt; line-height: 1.5; font-weight: 400; }
  .title, .t { font-size: 20pt; font-weight: 700; letter-spacing: .02em; }
  .small, .s { font-size: 10pt; }
  .a4-only { display: block; }
  .roll-only { display: none; }
  .doc { border: 0; border-top: 1.5px solid #000; border-bottom: 1.5px solid #000; margin: 5mm 0 4mm; padding: 1.5mm 0;
    text-align: center; font-size: 13pt; font-weight: 700; letter-spacing: .06em; }
  .head-rule { display: none; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; column-gap: 14mm; margin-bottom: 3mm; font-size: 10.5pt; }
  .meta .row { break-inside: avoid; }
  .meta .value, .meta .v { font-weight: 700; }
  table, .items { width: 100%; border-collapse: collapse; font-size: 10.5pt; margin: 3mm 0; table-layout: auto; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th, .items th { background: #f2f2f2; border-bottom: 1.5px solid #000; padding: 1.6mm 2.5mm; font-size: 10pt; font-weight: 700; }
  td, .items td { border-bottom: 1px solid #ccc; padding: 1.6mm 2.5mm; }
  .items .d { width: auto; }
  .items .q, .items .u, .items .r, .items .a { width: 1%; white-space: nowrap; padding: 1.6mm 2.5mm; }
  .items tr.sub td { font-size: 9.5pt; padding: 0 2.5mm 1.5mm; }
  .items tr:has(+ tr.sub) td { border-bottom: 0; }
  .table-rule { display: none; }
  .sums { width: 88mm; margin-left: auto; break-inside: avoid; }
  .sums .row { padding: .6mm 0; }
  .sums .total-row, .sums .total, .sums .big { font-size: 13pt !important; font-weight: 700; border-top: 1.5px solid #000;
    margin-top: 1.5mm; padding-top: 1.5mm; }
  .sums .rule { border: 0; margin: 2mm 0; }
  .box { border: 0; padding: 0; }
  .terms { font-size: 9.5pt; }
  .foot { margin-top: 10mm; }
  .banner { border: 0; margin: 0 0 3mm; padding: 0; }
  .sig { margin-top: 24mm; gap: 40mm; font-size: 10pt; }
`;

/** A5 is half the sheet, so everything is a size smaller and closer together. */
const A5_CSS = `
  .receipt, .slip { font-size: 9pt; line-height: 1.35; }
  .title, .t { font-size: 15pt; }
  .small, .s { font-size: 8.5pt; }
  .doc { font-size: 10.5pt; margin: 2.5mm 0 2mm; padding: .8mm 0; }
  .meta { font-size: 9pt; column-gap: 10mm; margin-bottom: 1.5mm; }
  table, .items { font-size: 9pt; margin: 1.5mm 0; }
  th, .items th { font-size: 8.5pt; padding: .9mm 2mm; }
  td, .items td, .items .q, .items .u, .items .r, .items .a { padding: .9mm 2mm; }
  .items tr.sub td { font-size: 8pt; padding: 0 2mm .8mm; }
  .sums { width: 72mm; }
  .sums .row { padding: .2mm 0; }
  .sums .total-row, .sums .total, .sums .big { font-size: 10.5pt !important; margin-top: .8mm; padding-top: .8mm; }
  .sums .rule { margin: 1mm 0; }
  .terms { font-size: 8pt; }
  .foot { margin-top: 4mm; }
  .sig { margin-top: 12mm; gap: 20mm; font-size: 8.5pt; }
`;

function pageCss(page: { size: "A4" | "A5"; landscape: boolean }): string {
  return `
  @page { size: ${page.size} ${page.landscape ? "landscape" : "portrait"}; margin: ${page.size === "A5" ? 8 : 12}mm; }
${PAGE_CSS}${page.size === "A5" ? A5_CSS : ""}${page.landscape ? "  .meta { grid-template-columns: 1fr 1fr 1fr; }\n" : ""}`;
}

/** A receipt's HTML for the paper it is going on. The roll's is untouched. */
export function htmlForPaper(html: string, paper: ReceiptPaperSize): string {
  const page = pageOf(paper);
  if (!page) return html;
  return html.replace("</head>", () => `<style>${pageCss(page)}</style></head>`);
}

/** A short slip to check that a printer works and nothing is cut off. */
export function testSlipHtml(shopName: string): string {
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!doctype html><html><head><meta charset="utf-8" /><title>Printer test</title>
<style>
  @page { margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; font-family: Arial, Helvetica, sans-serif; font-weight: 700; }
  body { width: 100%; max-width: 72mm; margin: 0 auto; }
  .slip { padding: 4mm 3mm 6mm; font-size: 13px; line-height: 1.45; }
  .c { text-align: center; }
  .t { font-size: 18px; text-transform: uppercase; }
  .s { font-size: 12px; }
  .rule { border-top: 1px solid #000; margin: 7px 0; }
  .row { display: flex; justify-content: space-between; gap: 8px; }
</style></head><body><div class="slip">
  <div class="c t">${esc(shopName)}</div>
  <div class="c doc">PRINTER TEST</div>
  <div class="rule"></div>
  <div class="row"><span>Left edge</span><span>Right edge</span></div>
  <div class="rule"></div>
  <div class="c s">If both words are complete, this printer is ready.</div>
</div><script>window.onload = function () { window.print(); };</script></body></html>`;
}
