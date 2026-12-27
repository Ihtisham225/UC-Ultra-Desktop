/**
 * Quotations: a price offered to a customer. Moves no stock and no money; the
 * bill made from one does. Types and the printed page.
 * ⚠️ COPIED verbatim to the desktop.
 */
import { businessWords } from "./business-word";
import type { PrintDoc } from "./doc-html";
import type { DoCustomerOption } from "./delivery-orders";
import type { CustomerPricing, PricedProduct } from "./price-levels";
import { formatMoney } from "./format";
import { fmtDate } from "./date-format";

export type QuotationStatus = "open" | "billed" | "cancelled";
export const QUOTE_STATUS_LABEL: Record<QuotationStatus | "expired", string> = {
  open: "Open", billed: "Billed", cancelled: "Cancelled", expired: "Expired",
};

export interface QuotationLine {
  product_id: string;
  variant_id: string | null;
  product_name: string;
  /** Quantity and price are in this unit; unit_factor = stock units in one (null = it is the stock unit). */
  unit: string | null;
  unit_factor: number | null;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface QuotationDto {
  id: string;
  number: string;
  status: QuotationStatus;
  customer_id: string | null;
  customer_name: string;
  customer_phone: string | null;
  valid_until: string | null;
  subtotal: number;
  discount: number;
  total: number;
  notes: string | null;
  sale_id: string | null;
  bill_number: string | null;
  created_at: string;
  items: QuotationLine[];
}

export interface QuotationInput {
  customer_id: string | null;
  customer_name: string;
  customer_phone: string;
  valid_until: string | null;
  discount: number;
  notes: string;
  items: Omit<QuotationLine, "line_total">[];
}

export interface QuotationProduct extends PricedProduct { units: { name: string; factor: number }[] }
export interface QuotationForm { customers: DoCustomerOption[]; products: QuotationProduct[] }

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export interface QuotationsApi {
  list: () => Promise<QuotationDto[]>;
  form: () => Promise<QuotationForm>;
  /** A customer's own prices, so the quote starts from them. */
  pricing: (customerId: string) => Promise<CustomerPricing | null>;
  save: (id: string | null, input: QuotationInput) => Promise<Result<{ quotation: QuotationDto }>>;
  setStatus: (id: string, status: "open" | "cancelled") => Promise<Result>;
  remove: (id: string) => Promise<Result>;
}

export const quoteState = (q: Pick<QuotationDto, "status" | "valid_until">, today: string): QuotationStatus | "expired" =>
  q.status === "open" && q.valid_until && q.valid_until < today ? "expired" : q.status;

export function quotationDoc(q: QuotationDto, currency: string, footer?: string | null): PrintDoc {
  const m = (n: number) => formatMoney(n, currency);
  return {
    title: "QUOTATION",
    meta: [["No.", q.number], ["Date", fmtDate(q.created_at)], ["For", q.customer_name], ["Phone", q.customer_phone], ["Valid until", q.valid_until ? fmtDate(q.valid_until) : null]],
    columns: ["Item", "Qty", "Rate", "Amount"],
    rows: q.items.map((i) => [i.product_name, `${i.quantity}${i.unit ? ` ${i.unit}` : ""}`, m(i.unit_price), m(i.line_total)]),
    sums: [
      ...(q.discount > 0 ? [{ label: "Subtotal", value: m(q.subtotal) }, { label: "Discount", value: `− ${m(q.discount)}` }] : []),
      { label: "Total", value: m(q.total), big: true },
    ],
    paragraphs: q.notes ? [{ text: q.notes }] : [],
    sign: [`For the ${businessWords().one}`],
    footer,
  };
}

export function quotationMessage(q: QuotationDto, shopName: string, currency: string): string {
  const m = (n: number) => formatMoney(n, currency);
  return [
    `*${shopName}*`, `Quotation ${q.number} for ${q.customer_name}`, "",
    ...q.items.map((i, n) => `${n + 1}. ${i.product_name}: ${i.quantity}${i.unit ? ` ${i.unit}` : ""} × ${m(i.unit_price)} = ${m(i.line_total)}`),
    "", ...(q.discount > 0 ? [`Discount: ${m(q.discount)}`] : []), `*Total: ${m(q.total)}*`,
    ...(q.valid_until ? [`Valid until ${fmtDate(q.valid_until)}`] : []), ...(q.notes ? ["", q.notes] : []),
  ].join("\n");
}
