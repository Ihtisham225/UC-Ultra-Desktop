/**
 * Stock count: what is really on the shelf, against what the app says.
 *
 * ⚠️ Each line keeps what the books said WHEN IT WAS COUNTED. Posting moves
 * stock by counted − books-then, not to the counted figure, so goods sold after
 * a shelf was counted aren't put back.
 *
 * Shapes and the printed sheet. ⚠️ COPIED verbatim to the desktop.
 */
import type { PrintDoc } from "./doc-html";
import { fmtDate } from "./date-format";
import { formatMoney } from "./format";

export type StockCountStatus = "open" | "posted" | "cancelled";
export const COUNT_STATUS_LABEL: Record<StockCountStatus, string> = { open: "Counting", posted: "Posted", cancelled: "Cancelled" };

export interface CountScope { category_id?: string | null; brand_id?: string | null; location_id?: string | null }
export interface StockCountDto {
  id: string; number: string; title: string; status: StockCountStatus;
  created_at: string; created_name: string; posted_at: string | null; posted_name: string | null;
  counted: number;
  /** After posting. `value` is null for someone who may not see costs. */
  result: { counted: number; changed: number; zeroed: number; value: number | null } | null;
}
/** One thing on the shelf (each size apart). */
export interface CountItem {
  key: string; product_id: string; variant_id: string | null; name: string; unit: string | null;
  codes: string[];
  counted: number | null;
  counted_name: string | null;
  /** What the app says: at the count, else now. Null = this person counts blind. */
  book: number | null;
}
export interface StockCountDetail { count: StockCountDto; items: CountItem[] }
export interface CountOption { id: string; name: string }

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export interface StockCountsApi {
  list: () => Promise<StockCountDto[]>;
  options: () => Promise<{ categories: CountOption[]; brands: CountOption[]; locations: CountOption[] }>;
  start: (input: { title: string; scope: CountScope }) => Promise<Result<{ id: string }>>;
  open: (id: string) => Promise<StockCountDetail | null>;
  /** `counted`: a figure, null to clear it. `add`: that many more on top. */
  set: (id: string, key: string, change: { counted: number | null } | { add: number }) => Promise<Result<{ item: CountItem }>>;
  post: (id: string, zeroUncounted: boolean) => Promise<Result<{ changed: number }>>;
  cancel: (id: string) => Promise<Result>;
}

export const differenceOf = (i: CountItem): number | null =>
  i.counted === null || i.book === null ? null : Math.round((i.counted - i.book) * 100) / 100;

/** The filled-in result, or (blank) a sheet to write on by hand. */
export function countSheet(d: StockCountDetail, blank: boolean, currency: string): PrintDoc {
  const showBook = !blank && d.items.some((i) => i.book !== null);
  const rows = blank ? d.items : d.items.filter((i) => i.counted !== null);
  return {
    title: blank ? "STOCK COUNT SHEET" : "STOCK COUNT",
    meta: [["No.", d.count.number], ["What", d.count.title], ["Date", fmtDate(d.count.created_at)], ["By", d.count.created_name]],
    columns: ["Item", "Unit", ...(showBook ? ["App", "Counted", "Difference"] : ["Counted"])],
    rows: rows.map((i) => [i.name, i.unit ?? "", ...(blank ? ["________"] : showBook ? [String(i.book ?? ""), String(i.counted), String(differenceOf(i) ?? "")] : [String(i.counted)])]),
    sums: d.count.result?.value != null && !blank ? [{ label: "Value of the difference", value: formatMoney(d.count.result.value, currency) }] : [],
    paragraphs: [], sign: ["Counted by", "Checked by"],
  };
}
