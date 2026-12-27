import type { ShopFeatures } from "./shop-features";

// Per-shop module permissions definition (mirrors UHMS structure).
export const MODULES = [
  // Selling
  "pos","sales","returns","customers","delivery_orders","quotations","online_orders","repairs","vehicles","lab",
  // Stock
  "products","categories","brands","inventory","stock_counts","stock_transfers","shelves","production","write_offs",
  // Buying
  "purchases","purchase_orders","suppliers","job_work",
  // Money
  "expenses","debts","instalments","till_closing","cheques","accounts","payroll","assets","investors","zakat","daybook",
  // Hospital
  "patients","consultations","procedures","discharge",
  // Attendance & leave
  "attendance","rosters","leaves",
  // Overview
  "analytics","reports","profit","activity",
  // Store
  "staff","settings",
] as const;
export const ACTIONS = ["view","create","edit","delete"] as const;
export type Module = typeof MODULES[number];
export type Action = typeof ACTIONS[number];

export const MODULE_LABEL: Record<Module, string> = {
  pos: "POS",
  products: "Products",
  sales: "Sales",
  customers: "Customers",
  suppliers: "Suppliers",
  purchases: "Purchases",
  returns: "Returns",
  expenses: "Expenses",
  debts: "Debts",
  analytics: "Analytics",
  accounts: "Money accounts",
  profit: "Profit & cost",
  lab: "Lab & Results",
  patients: "Patients",
  consultations: "Consultations & patient history",
  procedures: "Procedures",
  discharge: "Discharges",
  attendance: "Attendance",
  rosters: "Rosters",
  leaves: "Leaves",
  staff: "Staff & Roles",
  settings: "Settings",
  delivery_orders: "Delivery orders",
  quotations: "Quotations",
  repairs: "Repairs & warranty",
  stock_counts: "Stock counts",
  stock_transfers: "Branch transfers",
  instalments: "Instalments",
  till_closing: "Till closing",
  online_orders: "Online orders",
  vehicles: "Oil changes & vehicles",
  categories: "Categories",
  brands: "Brands",
  inventory: "Inventory (stock adjustments)",
  shelves: "Shelves & racks",
  production: "Production & raw materials",
  write_offs: "Used & wasted",
  purchase_orders: "Purchase orders",
  job_work: "Making & job work",
  cheques: "Cheques",
  payroll: "Payroll",
  assets: "Assets",
  investors: "Investors",
  zakat: "Zakat",
  daybook: "Roznamcha (daybook)",
  reports: "Reports",
  activity: "Activity log",
};

export const ACTION_LABEL: Record<Action, string> = {
  view: "View",
  create: "Create",
  edit: "Edit",
  delete: "Delete",
};

export const ACTION_HINT: Record<Action, string> = {
  view: "Open the page and see records",
  create: "Add new records",
  edit: "Modify existing records",
  delete: "Remove records",
};

/**
 * "Profit & cost" is a thing you either see or you don't — there is nothing to
 * create, edit or delete — so only its View cell is offered.
 */
export const moduleSupportsAction = (m: Module, a: Action): boolean =>
  !VIEW_ONLY.has(m) || a === "view";
const VIEW_ONLY = new Set<Module>(["profit", "reports", "activity"]);

/** Heading a module sits under in the role editor. */
export const MODULE_GROUP: Record<Module, string> = {
  pos: "Selling", sales: "Selling", returns: "Selling", customers: "Selling", delivery_orders: "Selling", quotations: "Selling", repairs: "Selling", online_orders: "Selling", vehicles: "Selling", lab: "Selling",
  products: "Stock", categories: "Stock", brands: "Stock", inventory: "Stock", stock_counts: "Stock", stock_transfers: "Stock", shelves: "Stock", production: "Stock", write_offs: "Stock",
  purchases: "Buying", purchase_orders: "Buying", suppliers: "Buying", job_work: "Buying",
  expenses: "Money", debts: "Money", instalments: "Money", till_closing: "Money", cheques: "Money", accounts: "Money", payroll: "Money", assets: "Money", investors: "Money", zakat: "Money", daybook: "Money",
  patients: "Hospital", consultations: "Hospital", procedures: "Hospital", discharge: "Hospital",
  attendance: "Staff time", rosters: "Staff time", leaves: "Staff time",
  analytics: "Overview", reports: "Overview", profit: "Overview", activity: "Overview",
  staff: "Store", settings: "Store",
};

/**
 * The store features a module belongs to. A role editor hides the rows a shop
 * can't use (Oil changes in a pharmacy) — the permission itself still works.
 */
export interface ModuleFeatures {
  oil?: boolean; cafe?: boolean; craft?: boolean; lab?: boolean;
  /** store_type "hospital" — the patient, procedure and discharge pages. */
  hospital?: boolean;
  /** A hospital whose doctors see patients here (lib/hospital-services). */
  consultations?: boolean;
  /** Settings → Attendance — the register, rosters and leave. */
  attendance?: boolean;
  investors?: boolean; cheques?: boolean; daybook?: boolean; onlineStore?: boolean;
  /** Settings → Features (lib/shop-features). */
  extra?: ShopFeatures;
}
export function moduleApplies(m: Module, f: ModuleFeatures): boolean {
  switch (m) {
    case "vehicles": return !!f.oil;
    // ⚠️ Patients belong to a lab OR a hospital; the other two are a
    // hospital's alone. Deciding this by store type keeps a pharmacy's
    // role editor free of rows it has no page for.
    case "patients": return !!f.lab || !!f.hospital;
    case "consultations": return !!f.consultations;
    case "procedures": case "discharge": return !!f.hospital;
    case "attendance": case "rosters": case "leaves": return !!f.attendance;
    case "production": case "write_offs": return !!f.cafe;
    case "job_work": return !!f.craft;
    case "lab": return !!f.lab;
    case "investors": return !!f.investors;
    case "cheques": return !f.craft && !!f.cheques;
    case "daybook": return !!f.craft || !!f.daybook;
    case "online_orders": return !!f.onlineStore && !f.craft;
    case "quotations": return !f.craft && !!f.extra?.wholesale;
    case "repairs": return !f.craft && !!f.extra?.repairs;
    case "instalments": return !f.craft && !!f.extra?.instalments;
    case "till_closing": return !!f.extra?.till_closing;
    case "stock_transfers": return !f.craft && !!f.extra?.transfers;
    case "stock_counts": return !f.craft;
    case "pos": case "sales": case "returns": case "products": case "categories": case "brands":
    case "inventory": case "shelves": case "purchase_orders": case "delivery_orders": return !f.craft;
    default: return true;
  }
}

/** What a module's View cell really means, where it isn't a page. */
export const MODULE_HINT: Partial<Record<Module, string>> = {
  till_closing: "Create = open and close a till. Only roles that can edit see what should be in the drawer before counting it",
  stock_counts: "Create = count. Edit = post the differences into stock",
  stock_transfers: "Create = send. Edit = receive what another branch sent",
  profit: "See gross profit on the dashboard and each product's cost at the till",
  patients: "Hospital stores: the patient register, with its doctors and areas",
  consultations: "For doctors: every visit, diagnosis, prescription and test result of a patient. Create = start a visit",
  procedures: "Hospital stores: what the hospital does and what each one uses",
  discharge: "Hospital stores: the case sheet raised when a patient leaves",
  attendance: "Who was in, and when they arrived and left",
  rosters: "Who is on which shift",
  leaves: "Leave requests and the kinds of leave",
};

/** Every "module:action" pair that exists — what the system Manager role is seeded with. */
export const ALL_PERMISSIONS: string[] = MODULES.flatMap((m) =>
  ACTIONS.filter((a) => moduleSupportsAction(m, a)).map((a) => `${m}:${a}`),
);

/** What the system Cashier role is seeded with. */
export const CASHIER_PERMISSIONS: string[] = [
  ...ACTIONS.map((a) => `pos:${a}`),
  ...ACTIONS.map((a) => `online_orders:${a}`),
  "sales:view", "sales:create", "products:view", "customers:view", "customers:create",
  "vehicles:view", "vehicles:create",
  "delivery_orders:view", "delivery_orders:create",
  "till_closing:view", "till_closing:create",
  "quotations:view", "quotations:create",
  "repairs:view", "repairs:create", "repairs:edit",
  "instalments:view",
];

/**
 * Permissions for a staff member with NO role assigned — data from before roles
 * existed. They keep what their membership always gave them, so nobody loses
 * access when permissions started being enforced (2026-12-15).
 */
export function defaultPermissionsFor(memberRole: string | null): string[] {
  if (memberRole === "manager") return ALL_PERMISSIONS;
  if (memberRole === "cashier") return CASHIER_PERMISSIONS;
  return [];
}
