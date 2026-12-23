import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { LedgerDetails, type LedgerDetailBill } from "@/components/LedgerDetails";
import { buildLedgerStatement, type StatementDebt, type StatementPayment } from "@/lib/person-ledger";
import { formatMoney } from "@/lib/format";
import { PosShortcutsGuide } from "@/components/PosShortcutsGuide";

// Rendered with react-dom directly, like the other component tests here.
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const render = (el: ReactElement) => act(() => root.render(el));
const text = () => container.textContent ?? "";

describe("the ledger's Details dialog", () => {
  // Talha Enterprises, Buner Branch Ghani: a bill of 319,072 with 325,650 added
  // to its ledger twice, then one payment of 325,650 spread over two older bills.
  const debt = (id: string, no: string, amount: number, day: string): StatementDebt =>
    ({ id, direction: "owed_to_me", amount, created_at: `${day}T09:00:00`, notes: `Sale ${no}`, sale_id: `s-${id}`, bill_number: no });
  const debts = [
    debt("a", "92321", 78937.52, "2026-11-26"),
    debt("b", "92319", 689800, "2026-11-27"),
    debt("c", "92459", 970372, "2026-12-22"),
  ];
  const pay = (id: string, debt_id: string, kind: string, amount: number, at: string, receipt_id: string | null = null): StatementPayment =>
    ({ id, debt_id, kind, amount, discount: 0, payment_date: "2026-12-23", created_at: `2026-12-23T${at}`, notes: null, account_name: "Cash", receipt_id });
  const payments = [
    pay("i1", "c", "increase", 325650, "10:31:02"),
    pay("i2", "c", "increase", 325650, "10:32:26"),
    pay("p1", "a", "payment", 78937.52, "10:51:07", "r1"),
    pay("p2", "b", "payment", 246712.48, "10:51:08", "r1"),
  ];
  const paid: Record<string, number> = { a: 78937.52, b: 246712.48, c: 0 };
  const bills: LedgerDetailBill[] = debts.map((d) => ({
    id: d.id, label: `Bill ${d.bill_number}`, note: d.notes, created_at: d.created_at, amount: d.amount, paid: paid[d.id],
  }));
  const el = (p: StatementPayment[] | null, error?: string) => (
    <LedgerDetails bills={bills} debts={debts} payments={p} error={error} side="receivable" currency="PKR" />
  );
  const rows = () => [...container.querySelectorAll("tbody tr")].map((r) => r.textContent ?? "");
  const openBills = () => {
    const tab = [...container.querySelectorAll('[role="tab"]')].find((t) => t.textContent?.startsWith("Bill by bill"))!;
    act(() => { tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })); });
  };

  it("opens on the same entries, in the same order, as View ledger", () => {
    render(el(payments));
    const lines = [...buildLedgerStatement(debts, payments, "receivable").lines].reverse();
    expect(rows()).toHaveLength(lines.length);
    lines.forEach((l, i) => {
      expect(rows()[i]).toContain(l.title);
      expect(rows()[i]).toContain(formatMoney(l.balance, "PKR"));
    });
    expect(rows()[0]).toContain("Payment received"); // one line, though it paid two bills
  });

  it("keeps debt added later apart from the bill's own amount", () => {
    render(el(payments));
    openBills();
    expect(text()).toContain("Added later");
    expect(rows()[0]).toContain(formatMoney(319072, "PKR"));
    expect(rows()[0]).toContain(`+${formatMoney(651300, "PKR")}`);
  });

  it("ends on the same balance in both lists", () => {
    render(el(payments));
    const closing = formatMoney(buildLedgerStatement(debts, payments, "receivable").balance, "PKR");
    expect(rows()[0]).toContain(closing);
    openBills();
    expect(rows()[0]).toContain(closing);
  });

  it("shows the load error instead of an empty table", () => {
    render(el(null, "Couldn't load the entries"));
    expect(text()).toContain("Couldn't load the entries");
    expect(container.querySelector("table")).toBeNull();
  });
});

describe("Settings → Shortcuts", () => {
  it("lists every till shortcut, with no Alt keys", () => {
    render(<PosShortcutsGuide platform="desktop" />);
    for (const k of ["Ctrl+Enter", "Ctrl+P", "Ctrl+W", "Ctrl+N", "Ctrl+Shift+Backspace"]) expect(text()).toContain(k);
    expect(text()).not.toMatch(/Alt\+/);
    expect(text()).not.toContain("Desktop app only");
  });

  it("on the web, marks the two keys a browser keeps as desktop-only", () => {
    render(<PosShortcutsGuide platform="web" />);
    expect(text()).toContain("closes the tab");
    expect(text()).toContain("opens a new window");
    expect(text().match(/Desktop app only/g)).toHaveLength(2);
  });
});
