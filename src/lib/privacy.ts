/**
 * What a person can keep private behind their authenticator code: whole
 * pages, and single figures on the dashboard. Each person chooses their own
 * (Settings → Security), so an owner can hide profit on the shop-floor
 * computer without hiding anything from anyone else.
 *
 * A private page or figure is unlocked with a 6-digit code and stays unlocked
 * only while you are on that page — leaving it locks it again.
 *
 * Pure, so the server, the web and the desktop all read the same list.
 * ⚠️ COPIED verbatim to the desktop app (`src/lib/privacy.ts`).
 */

export interface PrivateItem {
  key: string;
  label: string;
  hint: string;
  /** For a page: the route it lives at (and everything under it). */
  route?: string;
}

export const PRIVATE_PAGES: PrivateItem[] = [
  { key: "page.analytics", route: "/analytics", label: "Analytics", hint: "Sales and profit charts" },
  { key: "page.reports", route: "/reports", label: "Reports", hint: "Profit & loss, sales and stock reports" },
  { key: "page.accounts", route: "/accounts", label: "Accounts", hint: "Cash, bank and wallet balances" },
  { key: "page.debts", route: "/debts", label: "Ledger (Khata)", hint: "Who owes what" },
  { key: "page.expenses", route: "/expenses", label: "Expenses", hint: "Money spent on running costs" },
  { key: "page.payroll", route: "/payroll", label: "Payroll", hint: "Wages, advances and payslips" },
  { key: "page.investors", route: "/investors", label: "Investors", hint: "Investor money and profit shares" },
  { key: "page.assets", route: "/assets", label: "Assets", hint: "Equipment and its value" },
  { key: "page.zakat", route: "/zakat", label: "Zakat", hint: "Your zakat working" },
  { key: "page.activity", route: "/activity", label: "Activity", hint: "Who did what, and when" },
];

export const PRIVATE_DETAILS: PrivateItem[] = [
  { key: "dashboard.sales", label: "Today's sales", hint: "Revenue, number of sales and credit given on the dashboard" },
  { key: "dashboard.profit", label: "Today's profit", hint: "The gross profit tile on the dashboard" },
  { key: "dashboard.spending", label: "Today's purchases & expenses", hint: "What went out today, on the dashboard" },
  { key: "dashboard.money", label: "Today's money & money owed", hint: "The cash/bank breakdown and what customers owe" },
];

export const PRIVATE_ITEMS = [...PRIVATE_PAGES, ...PRIVATE_DETAILS];
const KNOWN = new Set(PRIVATE_ITEMS.map((i) => i.key));

export interface PrivacySettings {
  items: string[];
}

/** Anything stored or sent → only keys this version knows about. */
export function normalizePrivacy(raw: unknown): PrivacySettings {
  const items = (raw && typeof raw === "object" ? (raw as { items?: unknown }).items : null) ?? [];
  return { items: Array.isArray(items) ? [...new Set(items.filter((k): k is string => typeof k === "string" && KNOWN.has(k)))] : [] };
}

/** The private page a path belongs to, if any ("/reports/x" → page.reports). */
export function privatePageFor(pathname: string): PrivateItem | null {
  return PRIVATE_PAGES.find((p) => p.route && (pathname === p.route || pathname.startsWith(`${p.route}/`))) ?? null;
}

/** Dashboard figures, grouped by the privacy item that hides them. */
export const DASHBOARD_FIELDS: Record<string, string[]> = {
  "dashboard.sales": ["todaySales", "todayCount", "todayCredit", "todayReturns", "todayReturnCount"],
  "dashboard.profit": ["todayGrossProfit"],
  "dashboard.spending": ["todayPurchases", "todayExpenses"],
  "dashboard.money": ["money", "totalOwedToMe"],
};

/**
 * The same four items, against the HOSPITAL dashboard's own figures — it shows
 * cases and procedures rather than sales and stock, so it needs its own map.
 *
 * ⚠️ The keys are deliberately the SAME four. Someone who has already said
 * "hide my profit" should not have to say it again for a hospital, and a new
 * `hospital.profit` item would ask them to.
 *
 * ⚠️ **Counts are not hidden here, though the shop hides `todayCount`.** How
 * many cases were discharged and how many patients are on the register are
 * workload figures a ward clerk reads all day; the money they earned is the
 * private part. Hiding them would mask the whole screen to protect nothing.
 *
 * ⚠️ `dashboard.money` has no entry: a hospital dashboard carries no cash /
 * bank breakdown and nothing owed. It is absent rather than empty so that
 * anything added later has to be classified on purpose.
 *
 * Two field names are not plain numbers and are handled by name in
 * `maskHospitalDashboard`: `recent_net` (the net on each recent case) and
 * `top_procedures_earned` (what each procedure earned this month).
 */
export const HOSPITAL_DASHBOARD_FIELDS: Record<string, string[]> = {
  "dashboard.sales": ["today_procedures", "month_procedures", "top_procedures_earned", "till_today_sales", "till_month_sales"],
  "dashboard.profit": [
    "today_net", "month_net", "month_margin",
    "month_consumables", "month_tests", "month_charges", "recent_net",
    "till_today_profit", "till_month_profit",
  ],
  "dashboard.spending": ["month_purchases", "month_expenses"],
};

/**
 * The dashboard items as THIS kind of business reads them.
 *
 * The keys never change — one person's choices follow them between their
 * shops — but a hospital has no sales and no till, so "Today's sales" would
 * name the switch that hides what its CASES earned, and nobody would find it.
 *
 * ⚠️ `dashboard.money` is left out for a hospital because its dashboard has no
 * cash/bank breakdown and nothing owed: the switch would do nothing at all.
 * Leaving it out is safe ONLY because Settings saves the whole stored list
 * rather than the switches it drew — someone who ticked it on their shop keeps
 * it. If that ever changes, this filter starts wiping settings.
 */
export function privateDetailsFor(storeType: string | null | undefined): PrivateItem[] {
  if (storeType !== "hospital") return PRIVATE_DETAILS;
  const asHospital: Record<string, Pick<PrivateItem, "label" | "hint">> = {
    "dashboard.sales": {
      label: "What the hospital earned",
      hint: "Procedure income and till sales on the dashboard, today and this month",
    },
    "dashboard.profit": {
      label: "What the hospital kept",
      hint: "Net from cases, the till's profit, the margin, and what the goods, tests and charges cost",
    },
    "dashboard.spending": {
      label: "Purchases & expenses",
      hint: "What the hospital spent this month, on the dashboard",
    },
  };
  return PRIVATE_DETAILS.flatMap((d) => (asHospital[d.key] ? [{ ...d, ...asHospital[d.key] }] : []));
}
