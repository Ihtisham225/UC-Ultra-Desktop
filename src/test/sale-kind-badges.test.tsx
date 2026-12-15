import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SaleKindBadges } from "@/components/SaleKindBadges";
import { orderTypeSettings } from "@/lib/order-types";

const shop = { store_type: "oil", order_types: orderTypeSettings({ store_type: "oil", order_types: null }) };
const text = (sale: object) =>
  renderToStaticMarkup(
    <SaleKindBadges sale={{ total: 100, amount_paid: 100, ...sale } as never} shop={shop as never} formatMoney={String} />,
  );

describe("SaleKindBadges", () => {
  it("a Take away bill with a car on it says Take away only", () => {
    const html = text({ order_type: "takeaway", has_oil_change: true });
    expect(html).toMatch(/Take ?away/i);
    expect(html).not.toMatch(/Oil change/i);
  });

  it("an oil change still says so, rung up as one or an older bill with no type", () => {
    expect(text({ order_type: "oil_change", has_oil_change: true })).toMatch(/Oil change/i);
    expect(text({ order_type: null, has_oil_change: true })).toMatch(/Oil change/i);
  });
});
