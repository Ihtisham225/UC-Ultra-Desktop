/**
 * Stock sent between two stores of the same owner. It leaves the first store
 * when sent and joins the second when received, at what it cost the first.
 * Shapes and the slip. ⚠️ COPIED verbatim to the desktop.
 */
import type { PrintDoc } from "./doc-html";
import { fmtDate, fmtDateTime } from "./date-format";

export type TransferStatus = "sent" | "received" | "cancelled";
export const TRANSFER_STATUS_LABEL: Record<TransferStatus, string> = { sent: "On the way", received: "Received", cancelled: "Cancelled" };

export interface TransferItemDto { id: string; name: string; unit: string | null; quantity: number; received: number | null; /** Null when this person may not see costs. */ unit_cost: number | null }
export interface TransferDto {
  id: string; number: string; status: TransferStatus;
  /** Seen from the open store. */
  direction: "out" | "in";
  from_name: string; to_name: string; notes: string | null;
  created_at: string; sent_name: string; received_at: string | null; received_name: string | null;
  items: TransferItemDto[];
}
export interface TransferProduct { key: string; product_id: string; variant_id: string | null; name: string; unit: string | null; stock: number }
export interface TransferForm { stores: { id: string; name: string; /** Switched on there too. */ ready: boolean }[]; products: TransferProduct[] }

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export interface TransfersApi {
  list: () => Promise<TransferDto[]>;
  form: () => Promise<TransferForm>;
  send: (input: { to_shop_id: string; notes: string; items: { product_id: string; variant_id: string | null; quantity: number }[] }) => Promise<Result<{ transfer: TransferDto }>>;
  receive: (id: string, received: { id: string; quantity: number }[]) => Promise<Result>;
  cancel: (id: string) => Promise<Result>;
}

export function transferDoc(t: TransferDto): PrintDoc {
  const got = t.status === "received";
  return {
    title: "STOCK TRANSFER",
    meta: [["No.", t.number], ["Date", fmtDateTime(t.created_at)], ["From", t.from_name], ["To", t.to_name], ["Sent by", t.sent_name], ["Received", t.received_at ? `${fmtDate(t.received_at)} by ${t.received_name}` : null]],
    columns: ["Item", "Sent", ...(got ? ["Received"] : [])],
    rows: t.items.map((i) => [i.name, `${i.quantity} ${i.unit ?? ""}`.trim(), ...(got ? [String(i.received ?? 0)] : [])]),
    sums: [], paragraphs: t.notes ? [{ text: t.notes }] : [], sign: ["Sent by", "Received by"],
  };
}
