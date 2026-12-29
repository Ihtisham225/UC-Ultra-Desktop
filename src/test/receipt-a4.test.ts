import { describe, it, expect, vi, beforeEach } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { rollPage } from "../../electron/roll-page";
import { htmlForPaper, loadPrintPrefs, normalizePrintPrefs, pageOf, PAPER_SIZES, savePrintPrefs } from "@/lib/receipt-paper";
import { buildReturnPrintHtml } from "@/lib/return-receipt";
import { buildPurchasePrintHtml } from "@/lib/purchase-receipt";
import { buildPaymentReceiptHtml } from "@/lib/payment-receipt";
import { buildOrderSlipHtml } from "@/lib/order-slip";
import { formatMoney } from "@/lib/format";

vi.mock("@/lib/apiClient", () => ({ rpc: vi.fn() }));
vi.mock("@/contexts/ShopContext", () => ({ useShop: () => ({ currentShop: null }) }));
import { buildReceiptPrintHtml } from "@/components/ReceiptDialog";

const shop = { name: "Test Shop", currency: "PKR", address: "Main Bazaar", phone: "0300 0000000", receipt_footer: "Come again" };
const when = "2026-12-20T16:30:00";
const item = (n: number) => ({ product_name: `Engine oil ${n}W-50, a long name that has to wrap somewhere`, quantity: 2, unit_price: 4800, unit_cost: 4800, line_total: 9600, unit_label: "Bottle" });

const slips: Record<string, string> = {
  sale: buildReceiptPrintHtml({
    sale: {
      id: "s", receipt_number: "1052", created_at: when, subtotal: 19500, discount: 500, tax: 0, total: 19000, amount_paid: 10000,
      change_due: 0, balance_due: 9000, previous_balance: 12400, payments: [{ account_name: "Cash", amount: 10000 }], notes: "Deliver today",
      items: Array.from({ length: 45 }, (_, i) => item(i)), order_type: "takeaway",
      oil_change: { vehicle_number: "LEA 07-1234", make: "Toyota", model_number: "Corolla", current_km: 120000, next_km: 125000 },
      shop: { ...shop, show_customer_on_receipt: true, show_previous_balance_on_receipt: true, show_notes_on_receipt: true, receipt_terms: "Goods once sold are not returnable" },
    },
    customer: { name: "Sample Customer", phone: "0300 1111111" }, currency: "PKR", withTerms: true,
  } as never),
  return: buildReturnPrintHtml({ return_number: "RET-7", sale_receipt_number: "1052", created_at: when, shop, customer: { name: "Sample Customer", phone: "0300" }, items: [item(1)], items_total: 9600, deduction: 100, total_refund: 9500, refund_method: "cash", reason: "Faulty", notes: null } as never, formatMoney, "20/12/2026"),
  purchase: buildPurchasePrintHtml({ reference_number: "P-9", created_at: when, shop, supplier: { name: "Al Badar", phone: "0300" }, items: [item(1), item(2)], subtotal: 19200, expenses_total: 300, tax: 0, total: 19500, paid: 5000, account_name: "Cash", previous_balance: 1000, notes: null } as never, formatMoney, "20/12/2026"),
  payment: buildPaymentReceiptHtml({ receipt_number: "PR-3", person_name: "Sample Customer", phone: "0300", direction: "owed_to_me", balance_before: 9000, amount: 4000, discount: 0, balance_after: 5000, method: "Cash", notes: null, created_at: when } as never, shop as never, formatMoney, "20/12/2026"),
  order: buildOrderSlipHtml({ kind: "delivery", number: "DO-4", created_at: when, party_name: "Sample Customer", lines: [{ name: "Oil", quantity: 2, unit: "Bottle", price: 4800, total: 9600 }], total: 9600 } as never, shop as never, formatMoney, "20/12/2026", true),
};

describe("A4 receipts", () => {
  it("leaves the roll's slip exactly as it was", () => {
    for (const html of Object.values(slips)) expect(htmlForPaper(html, "roll")).toBe(html);
  });

  it("adds only a stylesheet, so both papers say the same thing", () => {
    for (const [kind, html] of Object.entries(slips)) {
      const body = (h: string) => h.slice(h.indexOf("</head>"));
      for (const paper of PAPER_SIZES) expect(body(htmlForPaper(html, paper)), `${kind} ${paper}`).toBe(body(html));
    }
  });

  it("prints each page at its own size and direction", () => {
    expect(htmlForPaper(slips.sale, "a4")).toContain("size: A4 portrait");
    expect(htmlForPaper(slips.sale, "a4-landscape")).toContain("size: A4 landscape");
    expect(htmlForPaper(slips.sale, "a5")).toContain("size: A5 portrait");
    expect(htmlForPaper(slips.sale, "a5-landscape")).toContain("size: A5 landscape");
    expect(pageOf("roll")).toBeNull();
    expect(pageOf("a5-landscape")).toEqual({ size: "A5", landscape: true });
  });

  it("every slip has the parts the A4 layout places, with its tags balanced", () => {
    for (const [kind, html] of Object.entries(slips)) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      for (const part of [".doc", ".meta", ".sums"]) expect(doc.querySelector(part), `${kind} ${part}`).not.toBeNull();
      const slip = doc.querySelector(".receipt, .slip")!;
      expect(slip.querySelector(".sums table"), kind).toBeNull();
      expect((html.match(/<div/g) ?? []).length, kind).toBe((html.match(/<\/div>/g) ?? []).length);
    }
  });

  it("writes the samples for a look when asked", () => {
    const dir = process.env.RECEIPT_SAMPLES;
    if (!dir) return;
    mkdirSync(dir, { recursive: true });
    for (const [kind, html] of Object.entries(slips)) {
      for (const paper of PAPER_SIZES) {
        writeFileSync(`${dir}/${kind}-${paper}.html`, htmlForPaper(html, paper).replace(/<script>[\s\S]*?<\/script>/g, ""));
      }
    }
  });
});

describe("this computer's print choices", () => {
  beforeEach(() => localStorage.clear());

  it("starts as before: everything on the roll, asking for the printer", () => {
    const p = loadPrintPrefs();
    expect(Object.values(p.paper).every((x) => x === "roll")).toBe(true);
    expect(p.rollPrinter).toBeNull();
  });

  it("keeps what was chosen and ignores junk", () => {
    savePrintPrefs({ ...loadPrintPrefs(), rollPrinter: "XP-80", paper: { ...loadPrintPrefs().paper, payment: "a4", purchase: "a5-landscape" } });
    expect(loadPrintPrefs().paper.payment).toBe("a4");
    expect(loadPrintPrefs().paper.purchase).toBe("a5-landscape");
    expect(loadPrintPrefs().rollPrinter).toBe("XP-80");
    expect(normalizePrintPrefs({ paper: { sale: "a3" }, a4Printer: 5 })).toEqual(normalizePrintPrefs(null));
  });
});

describe("rollPage", () => {
  it("is 80mm wide and as long as the slip, never landscape", () => {
    expect(rollPage(1000)).toEqual({ width: 80_000, height: expect.any(Number) });
    expect(rollPage(1000).height / 1000).toBeCloseTo(268.6, 0);
    expect(rollPage(50).height).toBeGreaterThan(80_000);
  });
});

describe("a long account name", () => {
  it("wraps beside the amount instead of squeezing it", () => {
    expect(slips.sale).toMatch(/\.sums \.row > \.value[^}]*flex: 0 0 auto;[^}]*white-space: nowrap/);
    expect(slips.purchase).toContain(".sums .v { flex: none; white-space: nowrap; }");
  });
});
