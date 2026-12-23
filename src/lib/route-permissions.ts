/**
 * Which module's View permission a page needs (Staff → Roles). The sidebar
 * hides these links already; this is what stops the page opening when the
 * address is typed or bookmarked. Longest prefix wins; unlisted pages are
 * open to everyone in the shop.
 *
 * ⚠️ COPIED to the desktop (its routes are the same paths). Change both.
 */
const ROUTES: [string, string][] = [
  ["/pos", "pos"], ["/sales", "sales"], ["/returns", "returns"], ["/returns/new", "returns"],
  ["/customers", "customers"], ["/online-orders", "online_orders"], ["/delivery-orders", "delivery_orders"],
  ["/oil-changes", "vehicles"], ["/vehicles", "vehicles"],
  ["/lab", "lab"], ["/lab-results", "lab"], ["/patients", "lab"],
  ["/products", "products"], ["/categories", "categories"], ["/brands", "brands"], ["/inventory", "inventory"],
  ["/shelves", "shelves"], ["/production", "production"], ["/raw-materials", "production"], ["/write-offs", "write_offs"],
  ["/purchases", "purchases"], ["/material-purchases", "purchases"], ["/purchase-orders", "purchase_orders"],
  ["/making", "job_work"], ["/job-work", "job_work"], ["/suppliers", "suppliers"],
  ["/expenses", "expenses"], ["/debts", "debts"], ["/cheques", "cheques"], ["/accounts", "accounts"],
  ["/payroll", "payroll"], ["/assets", "assets"], ["/investors", "investors"], ["/zakat", "zakat"], ["/daybook", "daybook"],
  ["/analytics", "analytics"], ["/reports", "reports"], ["/activity", "activity"],
  ["/staff", "staff"],
];

export function moduleForPath(pathname: string): string | null {
  let best: [string, string] | null = null;
  for (const r of ROUTES) {
    if ((pathname === r[0] || pathname.startsWith(r[0] + "/")) && (!best || r[0].length > best[0].length)) best = r;
  }
  return best ? best[1] : null;
}
