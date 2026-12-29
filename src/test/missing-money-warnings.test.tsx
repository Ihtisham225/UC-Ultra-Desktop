import { describe, it, expect, afterEach } from "vitest";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { AccountPicker, setAccountOptionsLoader } from "@/components/AccountPicker";
import { ProfitExplainer } from "@/components/ProfitExplainer";
import { computePnl } from "@/lib/pnl";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
/** Draws it, lets its loader answer, and returns the text on screen. */
async function textOf(ui: ReactElement): Promise<string> {
  const box = document.createElement("div");
  root = createRoot(box);
  await act(async () => { root!.render(ui); });
  return box.textContent ?? "";
}
afterEach(async () => { await act(async () => { root?.unmount(); }); root = null; });

describe("AccountPicker, Don't track", () => {
  setAccountOptionsLoader(async () => [{ id: "cash", name: "Cash", type: "cash" }]);
  const WARNING = "No account will show this payment";
  const picker = (props: Partial<Parameters<typeof AccountPicker>[0]>) =>
    textOf(<AccountPicker value={null} onChange={() => {}} autoDefault={false} label="Money in / out of" {...props} />);

  it("warns when no account is chosen", async () => {
    expect(await picker({})).toContain(WARNING);
  });
  it("says nothing once an account is chosen", async () => {
    const text = await picker({ value: "cash" });
    expect(text).toContain("Money in / out of");
    expect(text).not.toContain(WARNING);
  });
  it("says nothing where no money may have moved", async () => {
    const text = await picker({ warnNone: false });
    expect(text).toContain("Money in / out of");
    expect(text).not.toContain(WARNING);
  });
});

describe("ProfitExplainer, returned goods with no cost", () => {
  const pnl = (cost: boolean) => computePnl({
    sales: [], expenses: 0,
    returns: [{ total_refund: 135720, items: [{ product_id: "p", quantity: 156, line_total: 135720 }] }],
    purchaseItems: cost ? [{ product_id: "p", quantity: 156, unit_cost: 765 }] : [],
  });
  it("shows a hint while closed, and the reason when open", async () => {
    const closed = await textOf(<ProfitExplainer pnl={pnl(false)} format={String} />);
    expect(closed).toContain("Some costs are missing");
    expect(closed).not.toContain("profit look lower than it is");
    await act(async () => { root?.unmount(); });
    expect(await textOf(<ProfitExplainer pnl={pnl(false)} format={String} defaultOpen />)).toContain("profit look lower than it is");
  });
  it("is quiet when the cost is known", async () => {
    expect(await textOf(<ProfitExplainer pnl={pnl(true)} format={String} defaultOpen />)).not.toContain("Some costs are missing");
  });
});
