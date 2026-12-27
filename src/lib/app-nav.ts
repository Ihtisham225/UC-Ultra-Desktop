import { businessWords } from "./business-word";
import type { LucideIcon } from "lucide-react";
import type { HospitalServices } from "./hospital-services";
import type { ShopFeatures } from "./shop-features";
import {
  RotateCcw, ClipboardList,
  BadgeDollarSign, BarChart3, BookOpenCheck, Boxes, Car, CarFront, ClipboardCheck, Factory, FileBarChart, FlaskConical,
  FolderTree, HandCoins, HeartPulse, Landmark, LayoutDashboard, LifeBuoy, Package, PackageOpen, Receipt,
  FileCheck2, ScanBarcode, Scissors, ScrollText, Settings, ShieldCheck, Tag, TrendingUp, Truck, Undo2, UserPlus, Users,
  BedDouble, Stethoscope, NotebookPen, ClipboardPlus, CalendarCheck, CalendarClock, CalendarOff,
  Wallet, FileText, Banknote, SlidersHorizontal, KeyRound, MapPin, Building2, HandHeart, ChefHat, PackageMinus, Wheat, Globe, ShoppingBag,
  Ticket, Calculator, CalendarRange, FileSignature, ListChecks, ArrowLeftRight, Store, Wrench,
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
const SECTION_LABEL: Record<NavSection, string> = {
  Overview: "Overview",
  Workshop: "Workshop",
  Selling: "Sales",
  Lab: "Lab",
  Hospital: "Hospital",
  Stock: "Inventory",
  Money: "Money & ledger",
  Store: "Store",
};

/** A hospital already has a "Hospital" group, so its "Store" one is "Management". */
export const navSectionLabel = (section: NavSection): string =>
  section === "Store" && businessWords().one === "hospital" ? "Management" : SECTION_LABEL[section];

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
  lab: boolean;
  role: string | null | undefined;
  hasPerm: (module: string, action: string) => boolean;
  investorsEnabled: boolean;
  /** Settings → Cheques. */
  chequesEnabled?: boolean;
  /** Settings → Roznamcha (handicraft shops always have it). */
  daybookEnabled?: boolean;
  /**
   * Hospital shops (lib/hospital). They bill on a discharge, not at a till, so
   * the POS, bills, returns and the customer list are hidden — patients take
   * the customer's place. Everything else (products, purchases, suppliers,
   * inventory, money, reports, staff) means the same thing to them as to a
   * shop. Optional so older callers still type.
   */
  hospital?: boolean;
  /** Which services the hospital runs (lib/hospital-services); null for everyone else. */
  hospitalServices?: HospitalServices | null;
  /** The hospital takes money over a counter: a pharmacy, a lab or walk-in procedures. */
  hospitalTill?: boolean;
  /** Patients take a token at the desk (lib/clinic-settings). */
  tokens?: boolean;
  /** A doctor's login that sees only its own patients: no hospital-wide figures. */
  ownPatientsOnly?: boolean;
  /** Settings → Track lots: the lot ledger, and so Inventory Health. */
  trackLots?: boolean;
  /**
   * Settings → Attendance: rosters, attendance and leaves. Every store type —
   * a cafe with eight staff wants a register as much as a hospital does.
   */
  attendanceEnabled?: boolean;
  /** Settings → Features (lib/shop-features). Optional so older callers still type. */
  extra?: ShopFeatures;
  /** This person owns more than one store. */
  ownsBranches?: boolean;
  /** The shop has an online store on Zapzetta (Sell online). */
  onlineStore?: boolean;
  /** This login belongs to someone on the payroll here. */
  myEarnings?: boolean;
  perms: {
    canManageProducts: boolean;
    canManagePurchases: boolean;
    canManageExpenses: boolean;
    canManageSuppliers: boolean;
    canManageStaff: boolean;
  };
}

/**
 * A hospital-only page: the shop is a hospital and the role may view it.
 *
 * ⚠️ No owner/manager bypass. Since permissions became real (2026-12-15) the
 * role's ticks decide for a manager too; a manager with NO role assigned still
 * gets defaultPermissionsFor("manager"), which is every module, so nobody
 * loses a page. hasPerm already lets the owner through.
 */
const hospitalPage = (ctx: NavContext, module: string) =>
  !!ctx.hospital && ctx.hasPerm(module, "view");

/**
 * An HR page, behind Settings → Attendance.
 *
 * ⚠️ Attendance itself passes `anyone`, because the whole point is that staff
 * check THEMSELVES in — gating it on a manager's permission would leave the
 * people whose attendance is being taken unable to reach the page. Rosters and
 * leaves manage other people, so they need the module.
 */
const hrPage = (ctx: NavContext, module: string, anyone = false) =>
  !!ctx.attendanceEnabled && (anyone || ctx.hasPerm(module, "view"));

export function navPages(ctx: NavContext): NavPage[] {
  const { t, craft, oil, lab, perms } = ctx;
  const labView = lab && ctx.hasPerm("lab", "view");
  // A page shows when the role may VIEW its module (Staff → Roles). The owner sees all.
  const v = (m: string) => ctx.hasPerm(m, "view");
  // Takes money over a counter, bill by bill: everything except a workshop
  // (which never sells through the app) and a hospital that only bills on a
  // discharge. The one test for every till-shaped page.
  const sellsAtTill = !craft && (!ctx.hospital || !!ctx.hospitalTill);
  const pages: (NavPage & { show: boolean })[] = [
    { to: "/dashboard", label: t("nav.dashboard"), icon: LayoutDashboard, section: "Overview", show: !ctx.ownPatientsOnly, keywords: ["home"] },
    // About the person signed in, so it follows their login, not their role.
    { to: "/my-earnings", label: "My earnings", icon: HandCoins, section: "Overview", show: !!ctx.myEarnings, keywords: ["salary", "commission", "payslip", "wage", "my pay"] },
    { to: "/branches", label: "All branches", icon: Store, section: "Overview", show: ctx.role === "owner" && !!ctx.ownsBranches && !craft && !ctx.hospital, keywords: ["stores", "owner", "compare", "total"] },
    // The shawl trade's daily book: every movement is written here as it
    // happens, then raised as a real record at the end of the day. It sits
    // first because it is the screen they are on all day.
    { to: "/daybook", label: "Roznamcha", icon: BookOpenCheck, section: craft ? "Workshop" : "Money", show: craft ? v("daybook") : !!ctx.daybookEnabled && v("daybook"), keywords: ["daybook", "rough book"] },
    { to: "/pos", label: t("nav.pos"), icon: ScanBarcode, section: "Selling", show: sellsAtTill && v("pos"), keywords: ["till", "point of sale", "bill", "checkout"] },
    // Point of return: the new-return screen, laid out like the till.
    { to: "/returns/new", label: "Point of Return", icon: RotateCcw, section: "Selling", show: sellsAtTill && ctx.hasPerm("returns", "create"), keywords: ["point of return", "return", "refund", "new return"] },
    // Orders from the shop's Zapzetta store. Anyone who rings up sales can accept one.
    { to: "/online-orders", label: "Online orders", icon: ShoppingBag, section: "Selling", show: !!ctx.onlineStore && sellsAtTill && v("online_orders"), keywords: ["zapzetta", "website", "delivery", "web orders", "ecommerce"] },
    { to: "/products", label: t("nav.products"), icon: Package, section: "Stock", show: !craft && v("products"), keywords: ["items"] },
    { to: "/categories", label: "Categories", icon: FolderTree, section: "Stock", show: !craft && v("categories") },
    { to: "/brands", label: "Brands", icon: Tag, section: "Stock", show: !craft && v("brands") },
    { to: "/inventory", label: "Inventory", icon: Boxes, section: "Stock", show: !craft && v("inventory"), keywords: ["stock", "adjustment"] },
    { to: "/stock-counts", label: "Stock count", icon: ListChecks, section: "Stock", show: !craft && v("stock_counts"), keywords: ["physical count", "stock take", "audit", "count"] },
    { to: "/transfers", label: "Branch transfers", icon: ArrowLeftRight, section: "Stock", show: !craft && !!ctx.extra?.transfers && v("stock_transfers"), keywords: ["send stock", "branch", "godown", "receive"] },
    // Where goods are kept. Not for handicraft shops: they hold no catalogue.
    // Cafes make mix milk, kheer, cake ahead of selling them.
    { to: "/production", label: "Production", icon: ChefHat, section: "Stock", show: !!ctx.cafe && v("production"), keywords: ["batch", "make", "kitchen", "recipe"] },
    { to: "/raw-materials", label: "Raw materials", icon: Wheat, section: "Stock", show: !!ctx.rawMaterials && v("production"), keywords: ["ingredients", "raw", "materials", "sugar", "spices", "not tracked"] },
    { to: "/write-offs", label: "Used & wasted", icon: PackageMinus, section: "Stock", show: !!ctx.cafe && v("write_offs"), keywords: ["wastage", "waste", "spilt", "expired", "used in shop", "write off"] },
    { to: "/shelves", label: "Shelves & racks", icon: MapPin, section: "Stock", show: !craft && v("shelves"), keywords: ["shelf", "rack", "location", "godown", "count"] },
    // Expiry, dead stock and the gap between the shelf and the lot ledger.
    // Only worth a row once the shop keeps lots — without them three of its
    // four answers are empty.
    { to: "/inventory-health", label: "Inventory Health", icon: HeartPulse, section: "Stock", show: !craft && !!ctx.trackLots && v("inventory"), keywords: ["expiry", "expiring", "expired", "batch", "lot", "dead stock", "near expiry", "shelf life"] },
    { to: "/lab", label: "Lab", icon: FlaskConical, section: "Lab", show: labView, keywords: ["tests"] },
    { to: "/lab-results", label: "Results", icon: ClipboardCheck, section: "Lab", show: labView, keywords: ["lab results", "reports"] },
    // The one page both a lab and a hospital use. A hospital files it under its
    // own heading, because there the patient register IS the front desk, and
    // the doctor and area lists live on its tabs.
    { to: "/patients", label: "Patients", icon: HeartPulse, section: ctx.hospital ? "Hospital" : "Lab", show: labView || hospitalPage(ctx, "patients"), keywords: ["mr number", "register", "doctors", "areas"] },
    // The doctor's page: the day's visits, a patient's history, and what is ordered.
    { to: "/tokens", label: "Tokens", icon: Ticket, section: "Hospital", show: !!ctx.tokens && hospitalPage(ctx, "patients"), keywords: ["queue", "reception", "front desk", "waiting", "fee", "number", "appointment", "opd"] },
    { to: "/visits", label: "Consultations", icon: NotebookPen, section: "Hospital", show: !!ctx.hospitalServices?.consultations && hospitalPage(ctx, "consultations"), keywords: ["opd", "visit", "doctor", "prescription", "history", "order", "token", "checkup"] },
    { to: "/procedures", label: "Procedures", icon: Stethoscope, section: "Hospital", show: hospitalPage(ctx, "procedures"), keywords: ["operations", "surgery", "angiography", "packages"] },
    // Packages of sessions sold at the till, and who is due for the next one.
    { to: "/sessions", label: "Sessions", icon: CalendarClock, section: "Hospital", show: !!ctx.hospitalServices?.walk_in_procedures && hospitalPage(ctx, "procedures"), keywords: ["package", "prp", "laser", "follow up", "next date", "before after"] },
    // Who is in now: bed, daily notes, what was used.
    { to: "/admissions", label: "Admissions", icon: BedDouble, section: "Hospital", show: !!ctx.hospitalServices?.admission_records && hospitalPage(ctx, "discharge"), keywords: ["ward", "bed", "admit", "inpatient", "ipd", "stay"] },
    // The case sheet. ⚠️ It bills nobody — see lib/discharge.ts — so it is not
    // filed under Selling however much it looks like an invoice.
    { to: "/discharges", label: "Discharges", icon: ClipboardPlus, section: "Hospital", show: hospitalPage(ctx, "discharge"), keywords: ["discharge", "case sheet", "case", "admitted", "net profit"] },
    { to: "/oil-changes", label: "Oil Changes", icon: Car, section: "Selling", show: oil && v("vehicles"), keywords: ["visits", "service"] },
    { to: "/vehicles", label: "Vehicles", icon: CarFront, section: "Selling", show: oil && v("vehicles"), keywords: ["cars", "register", "plates"] },
    { to: "/sales", label: t("nav.sales"), icon: Receipt, section: "Selling", show: sellsAtTill && v("sales"), keywords: ["bills", "receipts", "orders"] },
    { to: "/delivery-orders", label: "Delivery orders", icon: ClipboardCheck, section: "Selling", show: !craft && v("delivery_orders"), keywords: ["do", "gate pass", "truck", "dispatch", "order"] },
    { to: "/quotations", label: "Quotations", icon: FileSignature, section: "Selling", show: sellsAtTill && !!ctx.extra?.wholesale && v("quotations"), keywords: ["quote", "estimate", "price offer", "proforma"] },
    { to: "/repairs", label: "Repairs", icon: Wrench, section: "Selling", show: sellsAtTill && !!ctx.extra?.repairs && v("repairs"), keywords: ["job card", "warranty", "imei", "service", "claim"] },
    { to: "/returns", label: t("nav.returns"), icon: Undo2, section: "Selling", show: sellsAtTill && v("returns"), keywords: ["refunds"] },
    { to: "/customers", label: t("nav.customers"), icon: Users, section: "Selling", show: sellsAtTill && v("customers") },
    // Craft shops sell to customers on a challan, not through the till, so
    // they get their own Customers screen rather than the sales-shaped one.
    { to: "/customers", label: t("nav.customers"), icon: Users, section: "Selling", show: craft && v("customers"), keywords: ["challans"] },
    { to: "/analytics", label: t("nav.analytics"), icon: BarChart3, section: "Overview", show: !craft && v("analytics"), keywords: ["charts", "profit"] },
    { to: "/reports", label: "Reports", icon: FileBarChart, section: "Overview", show: v("reports") },
    { to: "/purchases", label: t("nav.purchases"), icon: PackageOpen, section: "Stock", show: !craft && v("purchases"), keywords: ["buying"] },
    { to: "/purchase-orders", label: "Purchase orders", icon: ClipboardList, section: "Stock", show: !craft && v("purchase_orders"), keywords: ["po", "order", "supplier order", "indent"] },
    { to: "/material-purchases", label: t("nav.purchases"), icon: PackageOpen, section: "Workshop", show: craft && v("purchases"), keywords: ["material", "yarn"] },
    { to: "/making", label: "Making", icon: Scissors, section: "Workshop", show: craft && v("job_work"), keywords: ["karigar"] },
    { to: "/job-work", label: "Job Work", icon: Factory, section: "Workshop", show: craft && v("job_work"), keywords: ["factory", "processing"] },
    { to: "/suppliers", label: craft ? "Parties" : t("nav.suppliers"), icon: Truck, section: craft ? "Workshop" : "Stock", show: v("suppliers"), keywords: craft ? ["suppliers"] : ["vendors", "parties"] },
    { to: "/expenses", label: t("nav.expenses"), icon: Wallet, section: "Money", show: v("expenses") },
    { to: "/accounts", label: "Accounts", icon: Landmark, section: "Money", show: v("accounts"), keywords: ["cash", "bank"] },
    // A craft shop keeps two books already — what it owes each party, on the
    // Parties page, and what customers owe it, on Customers — so the general
    // khata would be a third place for the same money.
    { to: "/debts", label: `${t("nav.debts")} (Khata)`, icon: HandCoins, section: "Money", show: !craft && v("debts"), keywords: ["ledger", "khata", "debts", "udhaar"] },
    { to: "/instalments", label: "Instalments", icon: CalendarRange, section: "Money", show: sellsAtTill && !!ctx.extra?.instalments && v("instalments"), keywords: ["qist", "emi", "guarantor", "schedule", "due"] },
    { to: "/till-closing", label: "Till closing", icon: Calculator, section: "Money", show: !!ctx.extra?.till_closing && v("till_closing"), keywords: ["cash count", "drawer", "shift", "day end", "short", "over"] },
    { to: "/cheques", label: "Cheques", icon: FileCheck2, section: "Money", show: !craft && !!ctx.chequesEnabled && v("cheques"), keywords: ["cheque", "check", "post-dated", "bank"] },
    { to: "/investors", label: t("nav.investors"), icon: TrendingUp, section: "Money", show: v("investors") && ctx.investorsEnabled },
    { to: "/payroll", label: t("nav.payroll"), icon: BadgeDollarSign, section: "Money", show: v("payroll"), keywords: ["salary", "wages"] },
    // Things the shop uses (fridge, generator, shelving) — cost spread as depreciation.
    { to: "/assets", label: "Assets", icon: Building2, section: "Money", show: v("assets"), keywords: ["equipment", "depreciation", "furniture", "generator", "fixed assets"] },
    // Every store type: zakat is on the owner's wealth, whatever the shop sells.
    { to: "/zakat", label: "Zakat", icon: HandHeart, section: "Money", show: v("zakat"), keywords: ["nisab", "charity"] },
    { to: "/staff", label: t("nav.staff"), icon: ShieldCheck, section: "Store", show: v("staff"), keywords: ["users", "roles", "employees"] },
    // Who did what in this store. Owner/manager only, matching the action's
    // own guard — a cashier must not be able to read their own trail.
    { to: "/activity", label: "Activity", icon: ScrollText, section: "Store", show: v("activity"), keywords: ["audit", "log", "history"] },
    // The online store (Zapzetta). Owner only; a handicraft shop has no catalogue to list.
    // Rosters, attendance and leaves. ⚠️ Attendance is open to every role —
    // staff check themselves in.
    { to: "/attendance", label: "Attendance", icon: CalendarCheck, section: "Store", show: hrPage(ctx, "attendance", true), keywords: ["register", "check in", "check out", "present", "absent", "late"] },
    { to: "/rosters", label: "Rosters", icon: CalendarClock, section: "Store", show: hrPage(ctx, "rosters"), keywords: ["shifts", "duty", "morning", "evening", "night", "roster"] },
    { to: "/leaves", label: "Leaves", icon: CalendarOff, section: "Store", show: hrPage(ctx, "leaves"), keywords: ["leave", "holiday", "absent", "casual", "sick", "annual"] },
    { to: "/sell-online", label: "Sell online", icon: Globe, section: "Store", show: ctx.role === "owner" && !ctx.craft && !ctx.hospital, keywords: ["zapzetta", "website", "online store", "ecommerce", "shop online"] },
    { to: "/settings", label: t("nav.settings"), icon: Settings, section: "Store", show: true, keywords: ["preferences", "receipt", "shop"] },
    { to: "/support", label: t("nav.support"), icon: LifeBuoy, section: "Store", show: true, keywords: ["help", "contact"] },
  ];
  const shown = pages.filter((p) => p.show);
  return ctx.hospital ? shown.filter((p) => hospitalOffers(ctx, p.to)) : shown;
}

/**
 * The only pages a hospital's menu offers.
 *
 * ⚠️ An ALLOWLIST, not a pile of `!ctx.hospital` tests, and that is the point:
 * a page added to this app later must be put here on purpose before a hospital
 * sees it. The scattered-negation version silently grew a hospital's menu every
 * time anyone shipped anything, which is how a cardiac centre ended up offered
 * Zakat, Assets and Delivery orders.
 *
 * The set is UHMS's own menu, which is what these hospitals have always had and
 * asked to keep. The mapping is not one to one, because this app folds some of
 * UHMS's registers into other pages: its Doctors and Addresses live inside
 * /patients, its Companies are /suppliers, its Salaries are /payroll, and its
 * Tickets are deliberately gone (docs/hospital-migration.md, Phase 11).
 *
 * ⚠️ Hiding a page is not the same as closing it. The permission system still
 * decides who may OPEN one — route-permissions.ts guards a typed address — so
 * this governs what is offered, not what is allowed. A hospital that wants its
 * khata or its money accounts back should have them put here rather than being
 * told to type the address.
 */
const HOSPITAL_PAGES = new Set([
  "/dashboard",
  "/tokens",
  "/patients",        // + UHMS's Doctors and Addresses registers
  "/procedures",
  "/discharges",
  "/products",
  "/purchases",
  "/suppliers",       // UHMS's Companies
  "/expenses",
  "/payroll",         // UHMS's Salaries
  "/rosters",
  "/attendance",
  "/leaves",
  "/analytics",
  "/reports",
  "/inventory-health",
  "/staff",
  "/settings",
  "/support",
]);

/**
 * What a till brings with it: the counter, its bills and returns, where the
 * money went, and who still owes. ⚠️ Not /customers — the patient is the
 * customer here, and a second register of the same people is two records of one.
 */
const HOSPITAL_TILL_PAGES = new Set(["/pos", "/sales", "/returns", "/returns/new", "/accounts", "/debts"]);
const HOSPITAL_LAB_PAGES = new Set(["/lab", "/lab-results"]);

/** Whether this hospital's menu has the page, by the services it runs. */
function hospitalOffers(ctx: NavContext, to: string): boolean {
  const s = ctx.hospitalServices;
  if (to === "/visits") return !!s?.consultations;
  if (to === "/tokens") return !!ctx.tokens;
  if (to === "/procedures") return s?.procedures !== false;
  if (to === "/admissions") return !!s?.admission_records;
  if (to === "/sessions") return !!s?.walk_in_procedures;
  if (to === "/discharges") return s?.admissions !== false;
  return HOSPITAL_PAGES.has(to)
    || (!!ctx.hospitalTill && HOSPITAL_TILL_PAGES.has(to))
    || (!!s?.lab && HOSPITAL_LAB_PAGES.has(to));
}

/**
 * Everything the Add new popup offers. Each `id` must be registered with
 * `useAddNew` by the page at `to`, or choosing it only opens the page.
 */
export function newActions(ctx: NavContext): NewAction[] {
  const { craft, oil, lab, perms } = ctx;
  const labView = lab && ctx.hasPerm("lab", "view");
  // Offered when the role may CREATE in that module (Staff → Roles).
  const c = (m: string) => ctx.hasPerm(m, "create");
  // Takes money over a counter, bill by bill: everything except a workshop
  // (which never sells through the app) and a hospital that only bills on a
  // discharge. The one test for every till-shaped page.
  const sellsAtTill = !craft && (!ctx.hospital || !!ctx.hospitalTill);
  const actions: (NewAction & { show: boolean })[] = [
    // Workshop (handicraft) shops
    { id: "daybook-entry", label: "Roznamcha entry", icon: BookOpenCheck, to: "/daybook", show: craft ? c("daybook") : !!ctx.daybookEnabled && c("daybook"), keywords: ["daybook"] },
    { id: "material-purchase", label: "Purchase", icon: PackageOpen, to: "/material-purchases", show: craft && c("purchases"), keywords: ["material", "yarn", "bill"] },
    { id: "making-challan", label: "Making challan", icon: Scissors, to: "/making", show: craft && c("job_work"), keywords: ["karigar"] },
    { id: "job-work-challan", label: "Job work challan", icon: Factory, to: "/job-work", show: craft && c("job_work"), keywords: ["factory"] },
    { id: "customer-challan", label: "Customer challan", icon: FileText, to: "/customers", show: craft && c("customers"), keywords: ["bill", "sale"] },
    { id: "customer-payment", label: "Customer payment", icon: Banknote, to: "/customers", show: craft && c("customers"), keywords: ["received"] },

    // Selling
    { id: "sale", label: "Sale", icon: ScanBarcode, to: "/pos", show: sellsAtTill && c("pos"), keywords: ["pos", "till", "bill"] },
    { id: "manual-sale", label: "Past sale (record)", icon: Receipt, to: "/sales", show: sellsAtTill && c("sales"), keywords: ["manual", "record"] },
    { id: "return", label: "Return", icon: Undo2, to: "/returns", show: sellsAtTill && c("returns"), keywords: ["refund", "sale return", "exchange"] },
    { id: "delivery-order", label: "Delivery order", icon: ClipboardCheck, to: "/delivery-orders", show: !craft && c("delivery_orders"), keywords: ["do", "gate pass", "dispatch", "order"] },
    { id: "quotation", label: "Quotation", icon: FileSignature, to: "/quotations", show: sellsAtTill && !!ctx.extra?.wholesale && c("quotations"), keywords: ["quote", "estimate"] },
    { id: "repair", label: "Repair job", icon: Wrench, to: "/repairs", show: sellsAtTill && !!ctx.extra?.repairs && c("repairs"), keywords: ["job card", "device"] },
    { id: "customer", label: "Customer", icon: Users, to: "/customers", show: c("customers") },
    { id: "vehicle", label: "Vehicle", icon: CarFront, to: "/vehicles", show: oil && c("vehicles"), keywords: ["car", "register"] },
    { id: "wastage", label: "Wastage / used in shop", icon: PackageMinus, to: "/write-offs", show: !!ctx.cafe && c("write_offs"), keywords: ["waste", "spilt", "write off"] },
    { id: "batch", label: "Batch (production)", icon: ChefHat, to: "/production", show: !!ctx.cafe && c("production"), keywords: ["make", "kitchen"] },
    { id: "visit", label: "Consultation", icon: NotebookPen, to: "/visits", show: !!ctx.hospital && !!ctx.hospitalServices?.consultations && c("consultations"), keywords: ["visit", "opd", "prescription", "doctor"] },
    { id: "admission", label: "Admission", icon: BedDouble, to: "/admissions", show: !!ctx.hospital && !!ctx.hospitalServices?.admission_records && c("discharge"), keywords: ["admit", "ward", "bed", "patient"] },
    { id: "patient", label: "Patient", icon: HeartPulse, to: "/patients", show: labView || (!!ctx.hospital && c("patients")) },

    // Stock
    { id: "product", label: "Product", icon: Package, to: "/products", show: !craft && c("products"), keywords: ["item"] },
    { id: "purchase", label: "Purchase", icon: PackageOpen, to: "/purchases", show: !craft && c("purchases"), keywords: ["buying", "stock in"] },
    { id: "purchase-order", label: "Purchase order", icon: ClipboardList, to: "/purchase-orders", show: !craft && c("purchase_orders"), keywords: ["po", "order", "supplier"] },
    { id: "supplier", label: craft ? "Party" : "Supplier", icon: Truck, to: "/suppliers", show: c("suppliers"), keywords: craft ? ["supplier", "maker", "factory"] : ["vendor"] },
    { id: "stock-adjustment", label: "Stock adjustment", icon: SlidersHorizontal, to: "/inventory", show: !craft && ctx.hasPerm("inventory", "edit"), keywords: ["inventory", "count"] },
    { id: "stock-count", label: "Stock count", icon: ListChecks, to: "/stock-counts", show: !craft && c("stock_counts"), keywords: ["physical count"] },
    { id: "transfer", label: "Branch transfer", icon: ArrowLeftRight, to: "/transfers", show: !craft && !!ctx.extra?.transfers && c("stock_transfers"), keywords: ["send stock"] },
    { id: "category", label: "Category", icon: FolderTree, to: "/categories", show: !craft && c("categories") },
    { id: "brand", label: "Brand", icon: Tag, to: "/brands", show: !craft && c("brands") },
    { id: "storage-location", label: "Shelf / rack", icon: MapPin, to: "/shelves", show: !craft && c("shelves"), keywords: ["location", "godown"] },

    // Money
    { id: "expense", label: "Expense", icon: Wallet, to: "/expenses", show: c("expenses") },
    { id: "ledger-entry", label: "Ledger entry", icon: HandCoins, to: "/debts", show: !craft && c("debts"), keywords: ["khata", "debt", "udhaar"] },
    { id: "instalment-plan", label: "Instalment plan", icon: CalendarRange, to: "/instalments", show: sellsAtTill && !!ctx.extra?.instalments && c("instalments"), keywords: ["qist"] },
    { id: "account", label: "Money account", icon: Landmark, to: "/accounts", show: ctx.hasPerm("accounts", "edit"), keywords: ["cash", "bank", "wallet"] },
    { id: "asset", label: "Asset", icon: Building2, to: "/assets", show: c("assets"), keywords: ["equipment", "fridge", "generator", "furniture"] },
    { id: "payroll-payment", label: "Wage advance", icon: BadgeDollarSign, to: "/payroll", show: c("payroll"), keywords: ["payroll", "advance", "salary", "wages", "employee"] },
    { id: "investor", label: "Investor", icon: TrendingUp, to: "/investors", show: c("investors") && ctx.investorsEnabled },

    // Store
    { id: "staff", label: "Staff member", icon: UserPlus, to: "/staff", show: c("staff"), keywords: ["user", "employee", "cashier"] },
    { id: "role", label: "Staff role", icon: KeyRound, to: "/staff", show: c("staff"), keywords: ["permissions"] },
  ];
  const offered = actions.filter((a) => a.show);
  // ⚠️ The same allowlist, so Add new cannot offer what the menu hides. An
  // action that opens a page a hospital has no menu entry for is a dead end
  // dressed up as a shortcut — it was offering a cardiac centre a delivery
  // order and a money account.
  return ctx.hospital ? offered.filter((a) => hospitalOffers(ctx, a.to)) : offered;
}
