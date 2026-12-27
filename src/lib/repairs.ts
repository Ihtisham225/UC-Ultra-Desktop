/**
 * Repairs: a job card for something left with the shop, billed when it goes
 * back. Until then nothing moves: parts leave stock and money is booked by the
 * bill, like any other. Also what a warranty lookup answers.
 *
 * Shapes, dates and the printed card. ⚠️ COPIED verbatim to the desktop.
 */
import { businessWords } from "./business-word";
import type { PrintDoc } from "./doc-html";
import type { DoCustomerOption } from "./delivery-orders";
import type { PricedProduct } from "./price-levels";
import { formatMoney } from "./format";
import { fmtDate, fmtDateTime } from "./date-format";

export type RepairStatus = "received" | "working" | "waiting" | "ready" | "delivered" | "cancelled";
export const REPAIR_STATUS_LABEL: Record<RepairStatus, string> = {
  received: "Received", working: "Being repaired", waiting: "Waiting for a part", ready: "Ready", delivered: "Given back", cancelled: "Cancelled",
};
/** Where an open job can be moved by hand. "delivered" only comes from billing. */
export const REPAIR_STEPS: RepairStatus[] = ["received", "working", "waiting", "ready"];
export const isOpenRepair = (s: RepairStatus) => REPAIR_STEPS.includes(s);

export interface RepairPartLine { product_id: string; variant_id: string | null; product_name: string; unit: string | null; quantity: number; unit_price: number }
export interface RepairInput {
  customer_id: string | null; customer_name: string; customer_phone: string;
  device: string; imei: string; fault: string; accessories: string; condition: string;
  estimate: number | null; promised_date: string | null; technician: string;
  warranty: boolean; warranty_item_id: string | null; warranty_bill: string | null;
  labour: number; notes: string; parts: RepairPartLine[];
}
export interface RepairDto extends Omit<RepairInput, "customer_phone" | "imei" | "accessories" | "condition" | "technician" | "notes"> {
  id: string; number: string; status: RepairStatus;
  customer_phone: string | null; imei: string | null; accessories: string | null; condition: string | null; technician: string | null; notes: string | null;
  sale_id: string | null; bill_number: string | null; created_at: string; delivered_at: string | null;
}

export interface WarrantyHit {
  item_id: string; product_name: string; imei: string | null; quantity: number;
  bill_number: string; sale_id: string; sold_at: string; customer_id: string | null; customer_name: string | null; customer_phone: string | null;
  /** The last day covered; null = sold with no warranty. */
  until: string | null;
  /** Some or all of it was brought back. */
  returned: boolean;
}

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export interface RepairsApi {
  list: () => Promise<RepairDto[]>;
  form: () => Promise<{ customers: DoCustomerOption[]; products: PricedProduct[]; technicians: string[] }>;
  save: (id: string | null, input: RepairInput) => Promise<Result<{ repair: RepairDto }>>;
  setStatus: (id: string, status: RepairStatus) => Promise<Result>;
  /** What the bill will come to, and the credit the customer holds (an advance). */
  quote: (id: string) => Promise<{ subtotal: number; tax: number; total: number; credit: number } | null>;
  advance: (id: string, amount: number, account_id: string | null) => Promise<Result>;
  deliver: (id: string, pay: { paid: number; account_id: string | null; discount: number }) => Promise<Result<{ sale_id: string | null }>>;
  remove: (id: string) => Promise<Result>;
  warranty: (query: string) => Promise<WarrantyHit[]>;
}

/** The last day of a warranty that began the day it was sold. */
export function warrantyUntil(soldDay: string, days: number | null | undefined): string | null {
  if (!days || days <= 0) return null;
  const [y, m, d] = soldDay.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export const repairTotal = (r: Pick<RepairInput, "labour" | "parts">) =>
  Math.round((r.labour + r.parts.reduce((s, p) => s + Math.round(p.quantity * p.unit_price * 100) / 100, 0)) * 100) / 100;

export function jobCardDoc(r: RepairDto, currency: string, footer?: string | null): PrintDoc {
  return {
    title: "REPAIR JOB CARD",
    meta: [
      ["Job", r.number], ["Date", fmtDateTime(r.created_at)], ["Customer", r.customer_name], ["Phone", r.customer_phone], ["Device", r.device], ["IMEI / serial", r.imei],
      ["Fault", r.fault], ["Left with it", r.accessories], ["Condition", r.condition], ["Ready by", r.promised_date ? fmtDate(r.promised_date) : null],
      ["Estimate", r.estimate === null ? null : formatMoney(r.estimate, currency)], ["Warranty", r.warranty ? `Yes${r.warranty_bill ? `, bill ${r.warranty_bill}` : ""}` : null],
    ],
    columns: [], rows: [], sums: [],
    paragraphs: [...(r.notes ? [{ text: r.notes }] : []), { text: "Bring this card to collect your device." }],
    sign: ["Customer", `For the ${businessWords().one}`], footer,
  };
}

export function readyMessage(r: RepairDto, shopName: string, currency: string): string {
  const total = repairTotal(r);
  return [
    `Assalam-o-Alaikum ${r.customer_name},`, "", `Your ${r.device} is ready at ${shopName}. Job ${r.number}.`,
    ...(total > 0 ? [`Amount: ${formatMoney(total, currency)}`] : []), "", "Please bring your job card. Thank you!",
  ].join("\n");
}
