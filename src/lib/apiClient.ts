import type { PosCostBasis } from "@/lib/pos-cost";
import type { PrintHeaderMode } from "@/lib/print-header";
import type { PartyField } from "@/lib/party-fields";
import type { NavOrder } from "@/lib/nav-order";
import type { ReturnReceiptOptions } from "@/lib/return-receipt";
import type { ReceiptSlipOptions } from "@/lib/receipt-slips";
/**
 * apiClient.ts — talks to the new UC Ultra backend (Next.js on ucultra.com),
 * replacing the old @supabase/supabase-js client.
 *
 * Auth: a long-lived device token from POST /api/desktop/login, kept in
 * localStorage and sent as `Authorization: Bearer`. Sync uses /api/sync/pull
 * and /api/sync/push (see the Next app's src/app/api).
 */

import { announceServerWrite } from "./serverWrites";
import { NetworkError, noteNetworkFailure, noteNetworkSuccess } from "./connectivity";
import { noteServerTime } from "@/lib/trustedClock";

export const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, "") ||
  "https://ucultra.com";

const TOKEN_KEY = "ucu.device.token";

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}
export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
}

/** How long an ordinary call may take before it counts as unreachable. */
export const RPC_TIMEOUT_MS = 30_000;
/** Sync moves whole batches, so it gets longer — but never forever. */
export const SYNC_TIMEOUT_MS = 180_000;

/**
 * fetch with a time limit. ⚠️ Without one a request on a weak line could hang
 * for many minutes — and the till waited on it (a 15-minute bill at NIAZ OIL
 * SWAT). A timeout or a network failure marks the line weak (lib/connectivity),
 * so screens stop waiting on the server and save locally instead.
 */
async function timedFetch(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    noteNetworkSuccess();
    return res;
  } catch {
    noteNetworkFailure();
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
  }
}

async function request<T>(path: string, init: RequestInit = {}, auth = true, timeoutMs = RPC_TIMEOUT_MS): Promise<T> {
  if (!navigator.onLine) throw new Error("offline");
  const headers: Record<string, string> = { "Content-Type": "application/json", ...(init.headers as Record<string, string>) };
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await timedFetch(`${API_BASE}${path}`, { ...init, headers }, timeoutMs);
  const body = await res.json().catch(() => ({}));
  // Any answer carrying the server's clock moves the trusted time forward (lib/trustedClock).
  if (body && typeof body === "object" && "server_time" in body) noteServerTime((body as { server_time?: unknown }).server_time);
  if (!res.ok) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return body as T;
}

// ─── Auth ────────────────────────────────────────────────────────────────────

export type ShopRole = "owner" | "manager" | "cashier";

export interface DeviceShop {
  id: string;
  name: string;
  currency: string;
  /** SALES tax %. */
  tax_rate: number;
  /** Purchase tax % put on every new purchase line. Optional: an older server sends none. */
  purchase_tax_rate?: number;
  /** Which purchase cost the till shows (lib/pos-cost). */
  pos_cost_basis?: PosCostBasis;
  /** Reports and figures that need an owner's authenticator code (lib/store-locks). */
  code_locks?: string[];
  /** What heads every print (lib/print-header); null = each slip's own switch. */
  print_header?: PrintHeaderMode | null;
  receipt_footer: string | null;
  receipt_header: string | null;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  show_tax_line: boolean;
  notify_low_stock: boolean;
  notify_daily_summary: boolean;
  /** The server's word on the plan (a mirror of the subscription); judge it with lib/trustedClock planAccess. */
  is_pro: boolean;
  pro_until: string | null;
  /** The branch's plan and what it includes (null on an older server or before the first subscription row). */
  plan?: { code: string; name: string; features: string[]; limits: Record<string, number | null> } | null;
  investors_enabled?: boolean;
  lab_tests_enabled?: boolean;
  /** Hospitals: which services are on (lib/hospital-services). Null = never set. */
  hospital_services?: unknown;
  /** Oil shops: let the till sell stock the system doesn't know about yet. */
  allow_negative_stock?: boolean;
  /** Put each product's average landed cost on the POS card. Off by default. */
  show_cost_in_pos?: boolean;
  /** Custom order numbering: an optional prefix and the next number to issue. */
  receipt_prefix?: string | null;
  receipt_next_number?: number | null;
  /** Return numbering. Null prefix = the default "RET-" / "SRET-"; an empty
   *  string is a deliberate bare number. Null next-number starts at 1. */
  return_prefix?: string | null;
  return_next_number?: number | null;
  supplier_return_prefix?: string | null;
  supplier_return_next_number?: number | null;
  /** Ledger payment receipts: default prefix "PR-" (null), "" = bare numbers. */
  payment_receipt_prefix?: string | null;
  purchase_order_prefix?: string | null;
  delivery_order_prefix?: string | null;
  payment_receipt_next_number?: number | null;
  purchase_order_next_number?: number | null;
  delivery_order_next_number?: number | null;
  investor_mode?: "individual" | "shared" | "both";
  investor_default_commission?: number;
  investor_deduct_expenses?: boolean;
  store_type?: string;
  /**
   * Hospital shops (lib/hospital). A hospital bills on a discharge rather than
   * at a till, so these ride the session the same way every other shop column
   * does;  alone is what decides, the rest are its settings.
   */
  /** Settings → Track lots: the lot ledger, and so Inventory Health. */
  track_lots?: boolean;
  /** Hospital stores: tokens, fees, what doctors see, the patient page (lib/clinic-settings). */
  clinic_settings?: unknown;
  /** The patient page is ucultra.com/patient/<this>. */
  portal_code?: string | null;
  /** This login is a doctor here. */
  my_doctor_id?: string | null;
  /** Days before an expiry counts as "near" on Inventory Health. */
  expiry_warning_days?: number | null;
  /** Settings → Attendance: rosters, attendance and leaves. Every store type. */
  attendance_enabled?: boolean;
  /** The shop's own zone, so a shift is judged against its day (lib/shifts). */
  timezone?: string | null;
  /** The three shifts' hours and the grace minutes (lib/shifts shiftTimesOf). */
  shift_times?: unknown;
  /** What a hospital prints at the foot of its own papers (lib/print-notes). */
  print_notes?: unknown;
  number_formats?: unknown;
  imei_capture_mode?: "sale" | "product";
  show_customer_on_receipt?: boolean;
  show_imei_on_receipt?: boolean;
  show_previous_balance_on_receipt?: boolean;
  show_notes_on_receipt?: boolean;
  /** Print the logo at the top of the receipt. */
  show_logo_on_receipt?: boolean;
  show_shelf_on_receipt?: boolean;
  /** Cafe shops: tables offered for dine-in at checkout (lib/cafe-order). */
  cafe_tables?: string[];
  /** The till's order types and their labels, every store type (lib/order-types). */
  order_types?: { key: string; label: string; enabled: boolean }[];
  /** Cafe shops: products built from recipes (lib/cafe usesRecipes). Missing = yes. */
  cafe_recipes?: boolean;
  /** Cafe shops: raw materials switched on (lib/cafe usesRawMaterials). Missing = yes. */
  raw_materials_enabled?: boolean;
  /** Product form: selling price = latest purchase cost + markup %. */
  price_by_markup?: boolean;
  /** Cloth shops: words and options of the two tills (lib/cloth). */
  cloth_settings?: import("@/lib/cloth").ClothSettings | null;
  /** Purchase form: boxes for transport and other expenses. Missing = on. */
  purchase_expenses_enabled?: boolean;
  /** Settings → Features (lib/shop-features): read with featuresOf / hasFeature. Missing = all off. */
  extra_features?: import("@/lib/shop-features").ShopFeatures;
  /** The shop's own bank QR for its bills (lib/raast-qr); null = none. */
  raast_qr?: import("@/lib/raast-qr").RaastQrSettings | null;
  /** The signed-in person owns this store. */
  is_owner?: boolean;
  /** Bills are credited to a salesman, who may earn commission (lib/commission). Missing = off. */
  salesmen_enabled?: boolean;
  /** Order numbers were set for good (Settings → Shop → Numbering). */
  receipt_numbering_locked?: boolean;
  /** Every numbered sequence's lock (lib/numbering-locks). Older servers send none. */
  numbering_locked?: Record<import("@/lib/numbering-locks").LockableSequence, boolean>;
  /** This login belongs to someone on the payroll here: show "My earnings". */
  my_earnings?: boolean;
  /** "Share app login" is open to stores (Admin → Settings). Missing = closed. */
  share_logins?: boolean;
  /** Products may carry a discounted price the till sells at (lib/discount). Missing = off. */
  discount_prices_enabled?: boolean;
  /** Products carry a photo or colour (Settings → Shop → Features). Missing = off. */
  product_look_enabled?: boolean;
  /** Null = the store type decides; see lib/capital-names.ts. */
  capitalise_names?: boolean | null;
  /** Has an online store on Zapzetta: the product form offers "Show online". */
  online_store?: boolean;
  /** What the return slip prints (Settings → Receipt → Return receipt). */
  return_receipt?: ReturnReceiptOptions;
  /** What the purchase voucher and ledger payment receipt print (lib/receipt-slips). */
  receipt_slips?: ReceiptSlipOptions;
  /** The shop's own customer / supplier fields (lib/party-fields). */
  party_fields?: PartyField[];
  /** Settings → Shop → Menu: the sidebar order (lib/nav-order); null = the default. */
  nav_order?: NavOrder | null;
  /** Settings → Shop → Date & time (lib/date-format); null = the default. */
  date_format?: string | null;
  time_format?: string | null;
  /** Settings → Shop: what From / To open on everywhere; null = each page's own (lib/default-range). */
  default_date_range?: string | null;
  /** Settings → Shop: short name and dot colour in the top bar; null = worked out (lib/branch-label). */
  branch_label?: string | null;
  branch_color?: string | null;
  /** Cheques on the khata (Settings → Shop). */
  cheques_enabled?: boolean;
  /** Days before a cheque's date that it shows as due. */
  cheque_reminder_days?: number;
  /** The Roznamcha — always on for handicraft shops, a switch for the rest. */
  daybook_enabled?: boolean;
  receipt_terms?: string | null;
  print_terms_by_default?: boolean;
  created_by: string;
  role: ShopRole;
}

export interface DeviceUser {
  id: string;
  email: string;
  display_name: string | null;
  username: string | null;
  is_super_admin?: boolean;
}

export interface DeviceLoginResult {
  token: string;
  user: DeviceUser;
  currentShopId: string;
  shops: DeviceShop[];
  permissionsByShop: Record<string, string[]>;
}

export async function deviceLogin(identifier: string, password: string, shopId?: string): Promise<DeviceLoginResult> {
  const result = await request<DeviceLoginResult>(
    "/api/desktop/login",
    { method: "POST", body: JSON.stringify({ identifier, password, shopId }) },
    false
  );
  setToken(result.token);
  return result;
}

export interface DeviceSessionResult {
  user: DeviceUser;
  currentShopId: string;
  shops: DeviceShop[];
  permissionsByShop: Record<string, string[]>;
}

/**
 * Re-hydrate the session for the given device token (defaults to the stored
 * one). Validates the token server-side and returns fresh user/shops. Throws
 * "HTTP 401" when the token is expired/invalid so callers can prompt for a
 * password instead. Online-only.
 */
export async function getDeviceSession(token?: string): Promise<DeviceSessionResult> {
  const init: RequestInit = {};
  if (token) init.headers = { Authorization: `Bearer ${token}` };
  return request<DeviceSessionResult>("/api/desktop/session", init, !token);
}

export interface SwitchShopResult {
  token: string;
  currentShopId: string;
  shops: DeviceShop[];
  permissionsByShop: Record<string, string[]>;
}

export async function switchShop(shopId: string): Promise<SwitchShopResult> {
  const result = await request<SwitchShopResult>(
    "/api/desktop/switch-shop",
    { method: "POST", body: JSON.stringify({ shopId }) },
  );
  setToken(result.token);
  return result;
}

export function logout() {
  setToken(null);
}

// ─── Password reset (unauthenticated) ─────────────────────────────────────────

/** Request a password-reset email. Always resolves (server never reveals if the email exists). */
export async function requestPasswordReset(email: string): Promise<void> {
  await request("/api/desktop/forgot-password", { method: "POST", body: JSON.stringify({ email }) }, false);
}

/** Complete a password reset using the email + token from the reset link. */
export async function resetPasswordWithToken(input: {
  email: string;
  token: string;
  password: string;
}): Promise<{ ok: boolean; error?: string }> {
  return request<{ ok: boolean; error?: string }>(
    "/api/desktop/reset-password",
    { method: "POST", body: JSON.stringify(input) },
    false,
  );
}

// ─── Sync ────────────────────────────────────────────────────────────────────

export interface PullResult {
  changes: Record<string, Record<string, unknown>[]>;
  serverTime: string;
  /**
   * Every live id of the catalogue tables, and the shop they belong to. Absent
   * from an older server, in which case nothing is pruned.
   */
  liveIds?: Record<string, string[]>;
  liveShopId?: string;
  /** When the owner last cleared the store (lib/resetMarker). Null if never. */
  dataResetAt?: string | null;
  /** The khatas shared with the person they are about (lib/khataLocks). Absent when nothing changed, and from an older server. */
  khataLocks?: { party_id: string; live: boolean; seen_until: string | null }[];
}
export async function syncPull(tables: { table: string; since: string | null }[]): Promise<PullResult> {
  return request<PullResult>("/api/sync/pull", { method: "POST", body: JSON.stringify({ tables }) }, true, SYNC_TIMEOUT_MS);
}

export interface PushOp {
  table: string;
  recordId: string;
  op: "upsert" | "delete";
  payload: Record<string, unknown>;
}
export interface PushResult {
  results: { recordId: string; table: string; status: string }[];
  pulled: Record<string, Record<string, unknown>[]>;
  serverTime: string;
}
/**
 * `sent_at` is this computer's clock at the moment of sending: the server works
 * out from it how fast or slow the clock runs, so an edit made here is compared
 * with the server's own by when it really happened (lib/till-clock there).
 */
export async function syncPush(ops: PushOp[]): Promise<PushResult> {
  return request<PushResult>("/api/sync/push", { method: "POST", body: JSON.stringify({ ops, sent_at: new Date().toISOString() }) }, true, SYNC_TIMEOUT_MS);
}

// ─── RPC ─────────────────────────────────────────────────────────────────────

/**
 * The owner's-code token for locked reports (lib/store-locks). The browser keeps
 * it in a cookie; here it rides on every call and dies with the window — the
 * server stops accepting it after half an hour.
 */
let storeUnlock: string | null = null;
export function setStoreUnlock(token: string | null) {
  storeUnlock = token;
}

/**
 * Invoke a server action on the Next backend by name via /api/desktop/rpc.
 * The dispatcher runs the real web server action, shop-scoped by our device
 * token, so the desktop's online-only screens (staff, settings, reports,
 * analytics, admin, catalog…) reuse the exact web logic instead of talking to
 * Supabase directly. Throws the action's error message on failure.
 *
 * These calls are ONLINE-ONLY — they hit the network every time (unlike the
 * offline-first POS domain, which goes through the sync engine). `request()`
 * already throws "offline" when navigator.onLine is false.
 */
export async function rpc<T = unknown>(action: string, ...args: unknown[]): Promise<T> {
  const { result } = await request<{ result: T }>("/api/desktop/rpc", {
    method: "POST",
    body: JSON.stringify({ action, args, unlock: storeUnlock ?? undefined }),
  });
  // The server changed something the offline store also holds (a purchase's
  // khata row, the stock, an account) — pull it now, not on the next tick.
  announceServerWrite(action);
  return result;
}

/**
 * Upload a shop logo. Multipart (a File can't go through the JSON RPC
 * dispatcher), so it hits a dedicated token-authed endpoint. Returns the new
 * public URL. Online-only.
 */
export async function uploadShopLogo(file: File): Promise<string> {
  if (!navigator.onLine) throw new Error("offline");
  const form = new FormData();
  form.append("file", file);
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api/desktop/upload-logo`, { method: "POST", headers, body: form });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !(body as { url?: string }).url) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return (body as { url: string }).url;
}

/** Upload a site-branding asset (og | logo | favicon) — super-admin only; URL is saved server-side. */
export async function uploadSiteAsset(kind: "og" | "logo" | "favicon", file: File): Promise<string> {
  if (!navigator.onLine) throw new Error("offline");
  const form = new FormData();
  form.append("kind", kind);
  form.append("file", file);
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api/desktop/upload-site-asset`, { method: "POST", headers, body: form });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !(body as { url?: string }).url) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return (body as { url: string }).url;
}

/** Upload a purchase-invoice image, returning its public URL (stored on the purchase when saved). */
export async function uploadInvoiceImage(file: File): Promise<string> {
  if (!navigator.onLine) throw new Error("offline");
  const form = new FormData();
  form.append("file", file);
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api/desktop/upload-invoice`, { method: "POST", headers, body: form });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !(body as { url?: string }).url) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return (body as { url: string }).url;
}

/**
 * Attach a photo of a paper bill to a handicraft record. Multipart, so it goes
 * to its own route rather than the JSON rpc bridge, and the row is written
 * server-side once the record is confirmed to belong to this shop.
 */
export async function uploadAttachment(
  entityType: string,
  entityId: string,
  file: File,
): Promise<{ id: string; url: string }> {
  if (!navigator.onLine) throw new Error("offline");
  const form = new FormData();
  form.append("entity_type", entityType);
  form.append("entity_id", entityId);
  form.append("file", file);
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api/desktop/upload-attachment`, { method: "POST", headers, body: form });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return (body as { attachment: { id: string; url: string } }).attachment;
}

/**
 * Upload an image the terminal has already compressed (lib/image-compress,
 * lib/product-look) to one of the server's small-image routes, returning its
 * public URL. Online only — the URL is saved on the record afterwards.
 */
async function uploadSmallImage(route: "upload-product-image", file: Blob, fileName: string): Promise<string> {
  if (!navigator.onLine) throw new Error("You're offline — connect to upload an image.");
  const form = new FormData();
  form.append("file", new File([file], fileName, { type: file.type }));
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api/desktop/${route}`, { method: "POST", headers, body: form });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !(body as { url?: string }).url) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return (body as { url: string }).url;
}

/** A patient's before / after photo. The server files it with the session or visit, so there is no URL to save. */
export async function uploadPatientPhoto(on: string, recordId: string, label: string, file: Blob): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!navigator.onLine) return { ok: false, error: "You're offline. Connect to add a photo." };
  const form = new FormData();
  form.append("file", new File([file], `photo.${file.type === "image/webp" ? "webp" : "jpg"}`, { type: file.type }));
  form.append("on", on);
  form.append("record_id", recordId);
  form.append("label", label);
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api/desktop/upload-patient-photo`, { method: "POST", headers, body: form });
  if (res.ok) return { ok: true };
  const body = await res.json().catch(() => ({}));
  return { ok: false, error: (body as { error?: string }).error || `HTTP ${res.status}` };
}

/** A product photo (compressed WebP). */
export const uploadProductImage = (file: Blob, fileName: string) => uploadSmallImage("upload-product-image", file, fileName);

/** A money account's logo (compressed WebP). */

/** Upload a walk-in seller's CNIC photo (front/back), returning its public URL. */
export async function uploadCnicImage(file: File): Promise<string> {
  if (!navigator.onLine) throw new Error("offline");
  const form = new FormData();
  form.append("file", file);
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}/api/desktop/upload-cnic`, { method: "POST", headers, body: form });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !(body as { url?: string }).url) throw new Error((body as { error?: string }).error || `HTTP ${res.status}`);
  return (body as { url: string }).url;
}
