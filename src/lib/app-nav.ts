import type { LucideIcon } from "lucide-react";
import {
  ClipboardPlus,
  CalendarCheck, CalendarClock, CalendarOff,
  RotateCcw, ClipboardList,
  BadgeDollarSign, BarChart3, BookOpenCheck, Boxes, Car, CarFront, ClipboardCheck, Factory, FileBarChart, FlaskConical,
  FolderTree, HandCoins, HeartPulse, Landmark, LayoutDashboard, LifeBuoy, Package, PackageOpen, Receipt,
  FileCheck2, ScanBarcode, Scissors, ScrollText, Settings, ShieldCheck, Tag, TrendingUp, Truck, Undo2, UserPlus, Users,
  Stethoscope, Wallet, FileText, Banknote, SlidersHorizontal, KeyRound, MapPin, Building2, HandHeart, ChefHat, PackageMinus, Wheat, Globe, ShoppingBag,
} from "lucide-react";

/**
 * Every page a shop can reach, and everything it can create — the ONE list the
 * sidebar, the Go to popup (Ctrl/Cmd+G) and the Add new popup (Ctrl/Cmd+E) are
 * all built from, so the three can never disagree about what a user may open.
 *
 * Visibility rules live here and only here: a handicraft shop never sees the
 * till, a cashier never sees payroll. Order is the sidebar's order.
 *
 * A copy of the web app's `src/lib/app-nav.ts` — keep the two in step.
 */

export type NavSection = "Overview" | "Selling" | "Stock" | "Lab" | "Hospital" | "Workshop" | "Money" | "Store";

/** The sidebar's group order and headings (pages within a group keep list order). */
export const NAV_SECTION_ORDER: NavSection[] = ["Overview", "Hospital", "Workshop", "Selling", "Lab", "Stock", "Money", "Store"];
export const NAV_SECTION_LABEL: Record<NavSection, string> = {
  Overview: "Overview",
  Hospital: "Hospital",
  Workshop: "Workshop",
  Selling: "Sales",
  Lab: "Lab",
  Stock: "Inventory",
  Money: "Money & ledger",
  Store: "Store",
};

export interface NavPage {
  to: string;
  label: string;
  icon: LucideIcon;
  section: NavSection;
  /** Extra words the Go to popup matches on — what people call the page. */
  keywords?: string[];
}

export interface NewAction {
  /** Stable id a page registers its handler under (see hooks/useAddNew). */
  id: string;
  label: string;
  icon: LucideIcon;
  /** The page whose form this opens. */
  to: string;
  keywords?: string[];
}

export interface NavContext {
  t: (key: string) => string;
  craft: boolean;
  oil: boolean;
  /** Cafe shops: batches made ahead (lib/cafe). Optional so older callers still type. */
  cafe?: boolean;
  /** Cafe shops with raw materials switched on (lib/cafe usesRawMaterials). */
  rawMaterials?: boolean;
  /**
   * Hospital shops (lib/hospital). They bill on a discharge, not at a till, so
   * the POS, bills, returns and the customer list are hidden — patients take
   * the customer's place. Everything else (products, purchases, suppliers,
   * inventory, money, reports, staff) means the same thing to them as to a
   * shop. Optional so older callers still type.
   */
  hospital?: boolean;
  lab: boolean;
  role: string | null | undefined;
  hasPerm: (module: string, action: string) => boolean;
  investorsEnabled: boolean;
  /** Settings → Track lots: the lot ledger, and so Inventory Health. */
  trackLots?: boolean;
  /** Settings → Cheques. */
  chequesEnabled?: boolean;
  /**
   * Settings → Attendance: rosters, attendance and leaves. Every store type —
   * a cafe with eight staff wants a register as much as a hospital does.
   */
  attendanceEnabled?: boolean;
  /** Settings → Roznamcha (handicraft shops always have it). */
  daybookEnabled?: boolean;
  /** The shop has an online store on Zapzetta (Sell online). */
  onlineStore?: boolean;
  perms: {
    canManageProducts: boolean;
    canManagePurchases: boolean;
    canManageExpenses: boolean;
    canManageSuppliers: boolean;
    canManageStaff: boolean;
  };
}

const ownerOrManager = (ctx: NavContext) => ctx.role === "owner" || ctx.role === "manager";

/**
 * A hospital-only page: a manager always sees it, anyone else needs the module
 * granted — the same shape as the lab's own `labView` gate.
 */
const hospitalPage = (ctx: NavContext, module: string) =>
  !!ctx.hospital && (ownerOrManager(ctx) || ctx.hasPerm(module, "view"));

/**
 * An HR page, behind Settings → Attendance.
 *
 * ⚠️ Attendance itself passes `anyone`, because the whole point is that staff
 * check THEMSELVES in — gating it on a manager's permission would leave the
 * people whose attendance is being taken unable to reach the page. Rosters and
 * leaves manage other people, so they need the module.
 */
const hrPage = (ctx: NavContext, module: string, anyone = false) =>
  !!ctx.attendanceEnabled && (anyone || ownerOrManager(ctx) || ctx.hasPerm(module, "view"));

export function navPages(ctx: NavContext): NavPage[] {
  const { t, craft, oil, lab, perms } = ctx;
  const labView = lab && ctx.hasPerm("lab", "view");
  // Takes money over a counter, bill by bill: everything except a workshop
  // (which never sells through the app) and a hospital (which bills on a
  // discharge instead). The one test for every till-shaped page.
  const sellsAtTill = !craft && !ctx.hospital;
  const pages: (NavPage & { show: boolean })[] = [
    { to: "/dashboard", label: t("nav.dashboard"), icon: LayoutDashboard, section: "Overview", show: true, keywords: ["home"] },
    // The shawl trade's daily book: every movement is written here as it
    // happens, then raised as a real record at the end of the day. It sits
    // first because it is the screen they are on all day.
    { to: "/daybook", label: "Roznamcha", icon: BookOpenCheck, section: craft ? "Workshop" : "Money", show: craft ? perms.canManagePurchases : !!ctx.daybookEnabled && ownerOrManager(ctx), keywords: ["daybook", "rough book"] },
    { to: "/pos", label: t("nav.pos"), icon: ScanBarcode, section: "Selling", show: sellsAtTill, keywords: ["till", "point of sale", "bill", "checkout"] },
    // Point of return: the new-return screen, laid out like the till.
    { to: "/returns/new", label: "Point of Return", icon: RotateCcw, section: "Selling", show: sellsAtTill && ownerOrManager(ctx), keywords: ["point of return", "return", "refund", "new return"] },
    // Orders from the shop's Zapzetta store. Anyone who rings up sales can accept one.
    { to: "/online-orders", label: "Online orders", icon: ShoppingBag, section: "Selling", show: !!ctx.onlineStore && sellsAtTill, keywords: ["zapzetta", "website", "delivery", "web orders", "ecommerce"] },
    { to: "/products", label: t("nav.products"), icon: Package, section: "Stock", show: !craft, keywords: ["items"] },
    { to: "/categories", label: "Categories", icon: FolderTree, section: "Stock", show: !craft && perms.canManageProducts },
    { to: "/brands", label: "Brands", icon: Tag, section: "Stock", show: !craft && perms.canManageProducts },
    { to: "/inventory", label: "Inventory", icon: Boxes, section: "Stock", show: !craft && perms.canManageProducts, keywords: ["stock", "adjustment"] },
    // Where goods are kept. Not for handicraft shops: they hold no catalogue.
    // Cafes make mix milk, kheer, cake ahead of selling them.
    { to: "/production", label: "Production", icon: ChefHat, section: "Stock", show: !!ctx.cafe && ownerOrManager(ctx), keywords: ["batch", "make", "kitchen", "recipe"] },
    { to: "/raw-materials", label: "Raw materials", icon: Wheat, section: "Stock", show: !!ctx.rawMaterials && ownerOrManager(ctx), keywords: ["ingredients", "raw", "materials", "sugar", "spices", "not tracked"] },
    { to: "/write-offs", label: "Used & wasted", icon: PackageMinus, section: "Stock", show: !!ctx.cafe && ownerOrManager(ctx), keywords: ["wastage", "waste", "spilt", "expired", "used in shop", "write off"] },
    { to: "/shelves", label: "Shelves & racks", icon: MapPin, section: "Stock", show: !craft && perms.canManageProducts, keywords: ["shelf", "rack", "location", "godown", "count"] },
    // Expiry, dead stock and the gap between the shelf and the lot ledger.
    // Only worth a row once the shop keeps lots — without them three of its
    // four answers are empty.
    { to: "/inventory-health", label: "Inventory Health", icon: HeartPulse, section: "Stock", show: !craft && !!ctx.trackLots && perms.canManageProducts, keywords: ["expiry", "expiring", "expired", "batch", "lot", "dead stock", "near expiry", "shelf life"] },
    { to: "/lab", label: "Lab", icon: FlaskConical, section: "Lab", show: labView, keywords: ["tests"] },
    { to: "/lab-results", label: "Results", icon: ClipboardCheck, section: "Lab", show: labView, keywords: ["lab results", "reports"] },
    // The one page both a lab and a hospital use. A hospital files it under its
    // own heading, because there the patient register IS the front desk, and
    // the doctor and area lists live on its tabs.
    { to: "/patients", label: "Patients", icon: HeartPulse, section: ctx.hospital ? "Hospital" : "Lab", show: labView || hospitalPage(ctx, "patients"), keywords: ["mr number", "register", "doctors", "areas"] },
    { to: "/procedures", label: "Procedures", icon: Stethoscope, section: "Hospital", show: hospitalPage(ctx, "procedures"), keywords: ["operations", "surgery", "angiography", "packages"] },
    // The case sheet. ⚠️ It bills nobody — see lib/discharge.ts — so it is not
    // filed under Selling however much it looks like an invoice.
    { to: "/discharges", label: "Discharges", icon: ClipboardPlus, section: "Hospital", show: hospitalPage(ctx, "discharge"), keywords: ["discharge", "case sheet", "case", "admitted", "net profit"] },
    { to: "/oil-changes", label: "Oil Changes", icon: Car, section: "Selling", show: oil, keywords: ["visits", "service"] },
    { to: "/vehicles", label: "Vehicles", icon: CarFront, section: "Selling", show: oil, keywords: ["cars", "register", "plates"] },
    { to: "/sales", label: t("nav.sales"), icon: Receipt, section: "Selling", show: sellsAtTill, keywords: ["bills", "receipts", "orders"] },
    { to: "/returns", label: t("nav.returns"), icon: Undo2, section: "Selling", show: sellsAtTill, keywords: ["refunds"] },
    { to: "/customers", label: t("nav.customers"), icon: Users, section: "Selling", show: sellsAtTill },
    // Craft shops sell to customers on a challan, not through the till, so
    // they get their own Customers screen rather than the sales-shaped one.
    { to: "/customers", label: t("nav.customers"), icon: Users, section: "Selling", show: craft && perms.canManageSuppliers, keywords: ["challans"] },
    { to: "/analytics", label: t("nav.analytics"), icon: BarChart3, section: "Overview", show: !craft && perms.canManageExpenses, keywords: ["charts", "profit"] },
    { to: "/reports", label: "Reports", icon: FileBarChart, section: "Overview", show: perms.canManageExpenses },
    { to: "/purchases", label: t("nav.purchases"), icon: PackageOpen, section: "Stock", show: !craft && perms.canManagePurchases, keywords: ["buying"] },
    { to: "/purchase-orders", label: "Purchase orders", icon: ClipboardList, section: "Stock", show: !craft && perms.canManagePurchases, keywords: ["po", "order", "supplier order", "indent"] },
    { to: "/material-purchases", label: t("nav.purchases"), icon: PackageOpen, section: "Workshop", show: craft && perms.canManagePurchases, keywords: ["material", "yarn"] },
    { to: "/making", label: "Making", icon: Scissors, section: "Workshop", show: craft && perms.canManagePurchases, keywords: ["karigar"] },
    { to: "/job-work", label: "Job Work", icon: Factory, section: "Workshop", show: craft && perms.canManagePurchases, keywords: ["factory", "processing"] },
    { to: "/suppliers", label: craft ? "Parties" : t("nav.suppliers"), icon: Truck, section: craft ? "Workshop" : "Stock", show: perms.canManageSuppliers, keywords: craft ? ["suppliers"] : ["vendors", "parties"] },
    { to: "/expenses", label: t("nav.expenses"), icon: Wallet, section: "Money", show: perms.canManageExpenses },
    { to: "/accounts", label: "Accounts", icon: Landmark, section: "Money", show: perms.canManageExpenses || ctx.hasPerm("accounts", "view"), keywords: ["cash", "bank"] },
    // A craft shop keeps two books already — what it owes each party, on the
    // Parties page, and what customers owe it, on Customers — so the general
    // khata would be a third place for the same money.
    { to: "/debts", label: `${t("nav.debts")} (Khata)`, icon: HandCoins, section: "Money", show: !craft && perms.canManageExpenses, keywords: ["ledger", "khata", "debts", "udhaar"] },
    { to: "/cheques", label: "Cheques", icon: FileCheck2, section: "Money", show: !craft && !!ctx.chequesEnabled && perms.canManageExpenses, keywords: ["cheque", "check", "post-dated", "bank"] },
    { to: "/investors", label: t("nav.investors"), icon: TrendingUp, section: "Money", show: perms.canManageExpenses && ctx.investorsEnabled },
    { to: "/payroll", label: t("nav.payroll"), icon: BadgeDollarSign, section: "Money", show: perms.canManageExpenses, keywords: ["salary", "wages"] },
    // Rosters, attendance and leaves. ⚠️ Attendance is open to every role —
    // staff check themselves in.
    { to: "/attendance", label: "Attendance", icon: CalendarCheck, section: "Store", show: hrPage(ctx, "attendance", true), keywords: ["register", "check in", "check out", "present", "absent", "late"] },
    { to: "/rosters", label: "Rosters", icon: CalendarClock, section: "Store", show: hrPage(ctx, "rosters"), keywords: ["shifts", "duty", "morning", "evening", "night", "roster"] },
    { to: "/leaves", label: "Leaves", icon: CalendarOff, section: "Store", show: hrPage(ctx, "leaves"), keywords: ["leave", "holiday", "absent", "casual", "sick", "annual"] },
    // Things the shop uses (fridge, generator, shelving) — cost spread as depreciation.
    { to: "/assets", label: "Assets", icon: Building2, section: "Money", show: perms.canManageExpenses, keywords: ["equipment", "depreciation", "furniture", "generator", "fixed assets"] },
    // Every store type: zakat is on the owner's wealth, whatever the shop sells.
    { to: "/zakat", label: "Zakat", icon: HandHeart, section: "Money", show: ownerOrManager(ctx), keywords: ["nisab", "charity"] },
    { to: "/staff", label: t("nav.staff"), icon: ShieldCheck, section: "Store", show: perms.canManageStaff, keywords: ["users", "roles", "employees"] },
    // Who did what in this store. Owner/manager only, matching the action's
    // own guard — a cashier must not be able to read their own trail.
    { to: "/activity", label: "Activity", icon: ScrollText, section: "Store", show: ownerOrManager(ctx), keywords: ["audit", "log", "history"] },
    // The online store (Zapzetta). Owner only; a handicraft shop has no catalogue to list.
    { to: "/sell-online", label: "Sell online", icon: Globe, section: "Store", show: ctx.role === "owner" && !ctx.craft && !ctx.hospital, keywords: ["zapzetta", "website", "online store", "ecommerce", "shop online"] },
    { to: "/settings", label: t("nav.settings"), icon: Settings, section: "Store", show: true, keywords: ["preferences", "receipt", "shop"] },
    { to: "/support", label: t("nav.support"), icon: LifeBuoy, section: "Store", show: true, keywords: ["help", "contact"] },
  ];
  return pages.filter((p) => p.show);
}

/**
 * Everything the Add new popup offers. Each `id` must be registered with
 * `useAddNew` by the page at `to`, or choosing it only opens the page.
 */
export function newActions(ctx: NavContext): NewAction[] {
  const { craft, oil, lab, perms } = ctx;
  const sellsAtTill = !craft && !ctx.hospital;
  const labView = lab && ctx.hasPerm("lab", "view");
  const edit = ownerOrManager(ctx);
  const actions: (NewAction & { show: boolean })[] = [
    // Workshop (handicraft) shops
    { id: "daybook-entry", label: "Roznamcha entry", icon: BookOpenCheck, to: "/daybook", show: craft ? perms.canManagePurchases : !!ctx.daybookEnabled && edit, keywords: ["daybook"] },
    { id: "material-purchase", label: "Purchase", icon: PackageOpen, to: "/material-purchases", show: craft && perms.canManagePurchases, keywords: ["material", "yarn", "bill"] },
    { id: "making-challan", label: "Making challan", icon: Scissors, to: "/making", show: craft && perms.canManagePurchases, keywords: ["karigar"] },
    { id: "job-work-challan", label: "Job work challan", icon: Factory, to: "/job-work", show: craft && perms.canManagePurchases, keywords: ["factory"] },
    { id: "customer-challan", label: "Customer challan", icon: FileText, to: "/customers", show: craft && perms.canManageSuppliers, keywords: ["bill", "sale"] },
    { id: "customer-payment", label: "Customer payment", icon: Banknote, to: "/customers", show: craft && perms.canManageSuppliers, keywords: ["received"] },

    // Selling
    { id: "sale", label: "Sale", icon: ScanBarcode, to: "/pos", show: sellsAtTill, keywords: ["pos", "till", "bill"] },
    { id: "manual-sale", label: "Past sale (record)", icon: Receipt, to: "/sales", show: sellsAtTill, keywords: ["manual", "record"] },
    { id: "return", label: "Return", icon: Undo2, to: "/returns", show: sellsAtTill && edit, keywords: ["refund", "sale return", "exchange"] },
    { id: "customer", label: "Customer", icon: Users, to: "/customers", show: craft ? perms.canManageSuppliers : sellsAtTill },
    { id: "vehicle", label: "Vehicle", icon: CarFront, to: "/vehicles", show: oil, keywords: ["car", "register"] },
    { id: "wastage", label: "Wastage / used in shop", icon: PackageMinus, to: "/write-offs", show: !!ctx.cafe && edit, keywords: ["waste", "spilt", "write off"] },
    { id: "batch", label: "Batch (production)", icon: ChefHat, to: "/production", show: !!ctx.cafe && edit, keywords: ["make", "kitchen"] },
    { id: "patient", label: "Patient", icon: HeartPulse, to: "/patients", show: labView || hospitalPage(ctx, "patients") },
    { id: "procedure", label: "Procedure", icon: Stethoscope, to: "/procedures", show: hospitalPage(ctx, "procedures") },
    { id: "discharge", label: "Discharge", icon: ClipboardPlus, to: "/discharges", show: hospitalPage(ctx, "discharge"), keywords: ["case sheet", "discharge a patient"] },

    // Stock
    { id: "product", label: "Product", icon: Package, to: "/products", show: !craft && edit, keywords: ["item"] },
    { id: "purchase", label: "Purchase", icon: PackageOpen, to: "/purchases", show: !craft && perms.canManagePurchases, keywords: ["buying", "stock in"] },
    { id: "purchase-order", label: "Purchase order", icon: ClipboardList, to: "/purchase-orders", show: !craft && perms.canManagePurchases, keywords: ["po", "order", "supplier"] },
    { id: "supplier", label: craft ? "Party" : "Supplier", icon: Truck, to: "/suppliers", show: perms.canManageSuppliers, keywords: craft ? ["supplier", "maker", "factory"] : ["vendor"] },
    { id: "stock-adjustment", label: "Stock adjustment", icon: SlidersHorizontal, to: "/inventory", show: !craft && perms.canManageProducts, keywords: ["inventory", "count"] },
    { id: "category", label: "Category", icon: FolderTree, to: "/categories", show: !craft && perms.canManageProducts },
    { id: "brand", label: "Brand", icon: Tag, to: "/brands", show: !craft && perms.canManageProducts },
    { id: "storage-location", label: "Shelf / rack", icon: MapPin, to: "/shelves", show: !craft && perms.canManageProducts, keywords: ["location", "godown"] },

    // Money
    { id: "expense", label: "Expense", icon: Wallet, to: "/expenses", show: perms.canManageExpenses },
    { id: "ledger-entry", label: "Ledger entry", icon: HandCoins, to: "/debts", show: !craft && perms.canManageExpenses, keywords: ["khata", "debt", "udhaar"] },
    { id: "account", label: "Money account", icon: Landmark, to: "/accounts", show: edit || ctx.hasPerm("accounts", "edit"), keywords: ["cash", "bank", "wallet"] },
    { id: "asset", label: "Asset", icon: Building2, to: "/assets", show: perms.canManageExpenses, keywords: ["equipment", "fridge", "generator", "furniture"] },
    { id: "payroll-payment", label: "Wage advance", icon: BadgeDollarSign, to: "/payroll", show: perms.canManageExpenses, keywords: ["payroll", "advance", "salary", "wages", "employee"] },
    { id: "investor", label: "Investor", icon: TrendingUp, to: "/investors", show: perms.canManageExpenses && ctx.investorsEnabled },

    // Store
    { id: "staff", label: "Staff member", icon: UserPlus, to: "/staff", show: perms.canManageStaff, keywords: ["user", "employee", "cashier"] },
    { id: "role", label: "Staff role", icon: KeyRound, to: "/staff", show: perms.canManageStaff, keywords: ["permissions"] },
  ];
  return actions.filter((a) => a.show);
}
