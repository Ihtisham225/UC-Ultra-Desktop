import { useSearchParams } from "react-router-dom";
import { salesTax, taxRateOf } from "@/lib/sales-tax";
import { DateInput } from "@/components/DateInput";
import { posCostBasis, posCostLabel, posCosts } from "@/lib/pos-cost";
import { offLabel, offPercent, storedListPrice } from "@/lib/discount";
import {
  defaultTillOrderType,
  effectiveTillOrderType,
  oilChangeEnabled,
  regularSaleEnabled,
  WHOLESALE_TILL,
  regularSaleLabel,
  tillOrderTypes,
} from "@/lib/order-types";
import { searchProducts } from "@/lib/product-search";
import { ChoiceToggle } from "@/components/NewReturnDialog";
import { isCafe } from "@/lib/cafe";
import { amountSetsQuantity, lineTotalOf, priceForAmount, qtyForAmount } from "@/lib/sell-by-amount";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatQty } from "@/lib/format";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/contexts/AuthContext";
import { useShop } from "@/contexts/ShopContext";
import { hasFeature } from "@/lib/shop-features";
import { overLimitBy, specialPriceFor, type CustomerPricing } from "@/lib/price-levels";
import { localCustomerPricing } from "@/lib/localCustomerPricing";
import type { QuotationDto } from "@/lib/quotations";
import { usePermissions } from "@/hooks/usePermissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { ScanBarcode, Search, Plus, Minus, X, Trash2, NotebookPen, Receipt, Layers, Tag, WifiOff, RefreshCw, FlaskConical, Car, UserRound, Droplet, History, Undo2, PauseCircle, FolderOpen } from "lucide-react";
import { Label } from "@/components/ui/label";
import { useOfflineProducts } from "@/hooks/useOfflineProducts";
import { upsertLocal, notifyChange, getAll } from "@/lib/localDb";
import { allocateTenders, capNonCash, round2 } from "@/lib/tender";
import { v4 as uuid } from "uuid";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { VehicleHistoryDialog, type HistoryVisit } from "@/components/VehicleHistoryDialog";
import { toHistoryVisits, visitsForVehicle, type LocalOilVisit } from "@/lib/vehicleHistory";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { toast } from "sonner";
import { ReceiptDialog } from "@/components/ReceiptDialog";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { CustomerPicker, type CustomerLite } from "@/components/CustomerPicker";
import type { CommissionTerms } from "@/lib/commission";
import { SalesmanPicker, useSalesmen } from "@/components/SalesmanPicker";
import type { DeliveryOrderRowDto } from "@/lib/delivery-orders";
import { PatientPicker, type PatientLite } from "@/components/PatientPicker";
import { PatientSessions } from "@/components/pos/PatientSessions";
import { sessionsApi } from "@/lib/sessionCalls";
import { LabTokenDialog, type LabTokenOrder } from "@/components/LabTokenDialog";
import { rpc } from "@/lib/apiClient";
import { pushNow } from "@/lib/syncEngine";
import { useWeakLine } from "@/hooks/useWeakLine";
import { isOnline as lineUsable, withinDeadline } from "@/lib/connectivity";
import type { LabOrderDto } from "@/lib/labTypes";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCustomerTypes } from "@/hooks/useCustomerTypes";
import { ClothLineFields } from "@/components/pos/ClothLineFields";
import { TillTabs } from "@/components/pos/TillTabs";
import {
  clothKindFor, clothProblem, clothSettingsOf, isCloth, newClothLine, pieceColumns, suitPriceOf, variantSuitPriceOf,
  type ClothKind, type WholesaleDraft,
} from "@/lib/cloth";
import { VariantPickerDialog, type VariantOption } from "@/components/VariantPickerDialog";
import { usePageMeta } from "@/hooks/usePageMeta";
import { cn } from "@/lib/utils";
import { isLabEnabled } from "@/lib/lab";
import { isOil, normalizePlate, tidyPlate } from "@/lib/oil";
import { VehicleFields, blankVehicle, vehicleDraftToInput, type VehicleDraft } from "@/components/VehicleFields";
import { VehiclePicker, type VehicleLite } from "@/components/VehiclePicker";
import { useLocalStore } from "@/hooks/useLocalStore";
import { STEP, advanceFrom, focusSoon, focusStep, stepsIn } from "@/lib/checkout-keys";
import { isPlainEnter, matchPosShortcut, shortcutLabel } from "@/lib/pos-shortcuts";
import { useIsMac } from "@/hooks/useIsMac";
import { useConfirm } from "@/components/ConfirmDialog";
import { useBarcodeWedge } from "@/hooks/useBarcodeWedge";
import { useProductArrows } from "@/hooks/useProductArrows";
import { useAddNew } from "@/hooks/useAddNew";
import { ProductThumb } from "@/components/ProductLook";
import { normalizeColor } from "@/lib/product-look";
import { fmtDate, fmtDateTime, fmtTime } from "@/lib/date-format";
import { MarginButton } from "@/components/pos/MarginButton";
import { DoctorOrdersDialog, type OrderPick } from "@/components/pos/DoctorOrdersDialog";
import type { CounterOrderDto } from "@/lib/visits";
import { UsedItemsDialog } from "@/components/pos/UsedItemsDialog";
import { shortItems, type TillUse } from "@/lib/used-items";
import { OffTillNotice, type OffTillItem } from "@/components/pos/OffTillNotice";
import { hospitalHasTill, servicesFor, TILL_KIND_LABEL, tillKindOf, tillKindsFor, type TillKind } from "@/lib/hospital-services";
import { localCartCost } from "@/lib/localCartCost";
import { useCheckoutMode } from "@/components/appearance/useCheckoutMode";

interface Variant {
  id: string;
  product_id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  price_override: number | null;
  /** Normal price while a discount is in force (lib/discount). */
  list_price?: number | null;
  stock: number;
  imei1?: string | null;
  imei2?: string | null;
  expiry_date?: string | null;
  batch_no?: string | null;
  /** "Rack A › Shelf 3" when kept apart from its product. */
  location?: string | null;
}
interface Product {
  id: string;
  name: string;
  /** Matched by the scanner when no barcode is (lib/barcode-wedge). */
  sku?: string | null;
  barcode: string | null;
  price: number;
  /** Normal price while a discount is in force (lib/discount). */
  list_price?: number | null;
  stock: number;
  imei1?: string | null;
  imei2?: string | null;
  /** Phone shops: false for accessories, so POS skips the IMEI prompt. */
  tracks_imei?: boolean;
  expiry_date?: string | null;
  batch_no?: string | null;
  generic_name?: string | null;
  shelf_location?: string | null;
  is_service?: boolean;
  is_lab_test?: boolean;
  is_procedure?: boolean;
  uses?: TillUse[];
  /** What stock is counted in — the unit a bare quantity means. */
  unit?: string | null;
  /** Other units it can be billed in, e.g. a 4-litre bottle of a litre oil. */
  units?: { id: string; name: string; factor: number }[];
  variants?: Variant[];
}
/** Expiry status for pharmacy stock: null when no date or comfortably fresh. */
const expiryStatus = (d?: string | null): "expired" | "soon" | null => {
  if (!d) return null;
  const days = Math.floor((new Date(d + "T00:00:00").getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000);
  if (days < 0) return "expired";
  if (days <= 30) return "soon";
  return null;
};

/** Last-5-digit tail of an IMEI so staff know which handset a line refers to. */
const imeiTail = (s?: string | null) => (s && s.length > 5 ? `…${s.slice(-5)}` : (s || ""));

interface CartItem {
  /** Unique cart key: variant_id if present else product_id */
  key: string;
  product_id: string;
  variant_id: string | null;
  product_name: string;
  unit_price: number;
  quantity: number;
  /** available stock at the time of add (used for client-side checks) */
  stock: number;
  /** Serial(s) of the unit sold — captured at checkout for phone shops. */
  imei1?: string;
  imei2?: string;
  /** Services have no stock, so quantity is never capped. */
  is_service?: boolean;
  /** Lab tests are billed to a patient, not a customer. */
  is_lab_test?: boolean;
  /** Hospitals: a procedure, and what ONE of it uses on this patient (lib/used-items). */
  is_procedure?: boolean;
  uses?: TillUse[];
  /** Phone shops: accessories don't carry a serial, so no IMEI prompt. */
  tracks_imei?: boolean;
  /**
   * Selling in a unit other than the one stock is counted in (oil: stocked in
   * litres, sold by the bottle).
   *
   * `quantity` and `unit_price` on this line are in the unit the CASHIER
   * picked, because that's what they're typing and reading. `unit_factor` is
   * how many base units one of those is worth, and the conversion back to base
   * units happens once, on the way out — so nothing downstream ever sees a
   * bottle.
   */
  base_unit?: string | null;
  units?: { id: string; name: string; factor: number }[];
  /** The chosen unit's name; null means the product's own unit. */
  unit_label?: string | null;
  unit_factor: number;
  /** Where a customer's special price came from; absent = the ordinary price (lib/price-levels). */
  price_source?: "customer" | "wholesale";
  /** Typed by hand, or agreed on a quotation or delivery order: the customer chosen doesn't change it. */
  price_fixed?: boolean;
  /** Cloth shops: which till's boxes this line has, and what was typed in them (lib/cloth). */
  cloth?: ClothKind;
  piece?: WholesaleDraft;
  /** Price of one BASE unit, so changing unit can re-price the line. */
  base_price: number;
  /**
   * Normal price of one BASE unit when the product is on a discounted price
   * (lib/discount) — written on the bill line so the slip prints it struck through.
   */
  list_price?: number | null;
  /**
   * Sold by amount: what the customer is paying for this line ("24 for
   * Rs 1000"). The price per item was worked out from it; it's dropped the
   * moment the quantity, price or unit is changed by hand. See lib/sell-by-amount.
   */
  amount?: number;
  /**
   * Handed back before the bill was closed — the customer took 10 and returned
   * 2. In the line's own unit, like `quantity`, which stays what was TAKEN.
   * What leaves the shop is quantity − returned (see netQty); the slip prints
   * both (lib/bill-returns).
   */
  returned?: number;
}

/** A doctor's order on the till: the bill takes its number from it. */
interface TillVisit { id: string; number: string; patient_id: string }

/** The orders live on the server, so finding one needs a connection; selling doesn't. */
const loadDoctorOrders = async (q: string): Promise<CounterOrderDto[]> => {
  if (!lineUsable()) throw new Error("Finding a doctor's order needs a connection. You can still sell without it.");
  return rpc<CounterOrderDto[]>("searchCounterOrdersAction", q);
};

const round2Top = (n: number) => Math.round(n * 100) / 100;

/** An open bill as the server lists it (pos/held-bill-actions on the web). */
interface HeldBillSummary {
  id: string;
  label: string;
  item_count: number;
  total: number;
  created_at: string;
  updated_at: string;
  updated_by_name: string | null;
}

/** What actually leaves the shop on this line. */
const netQty = (c: { quantity: number; returned?: number }) =>
  Math.max(0, Math.round((c.quantity - (c.returned ?? 0)) * 10000) / 10000);
/** The line's money: a typed amount only counts while nothing came back. */
const lineAmountOf = (c: CartItem) =>
  lineTotalOf(c.unit_price, netQty(c), c.returned ? undefined : c.amount);

/**
 * The till parked as an open bill (pos/held-bill-actions). Client-shaped on
 * purpose: only this screen ever reads it back.
 */
interface HeldCart {
  v: 1;
  lines: CartItem[];
  customer: CustomerLite | null;
  patient: PatientLite | null;
  order_type: string | null;
  table_label: string;
  notes: string;
  discount_type: "amount" | "percent";
  discount_value: string;
  /** The tax % typed for this bill; absent/null = the shop's own rate. */
  tax_rate?: string | null;
  vehicle: VehicleDraft;
  picked_vehicle: VehicleLite | null;
  /** undefined = nobody chose, so the till's own default applies. */
  salesman_id?: string | null;
  /** Commission typed for this bill, when not the salesman's usual. */
  commission_override?: CommissionTerms;
  /** The delivery order this bill is being made from. */
  delivery_order?: { id: string; number: string } | null;
  quotation?: { id: string; number: string } | null;
  /** The doctor\'s order it is being given from. */
  visit?: TillVisit | null;
}


/** Longest the counter waits for the server's order number after a bill. */
const ORDER_NUMBER_WAIT_MS = 6_000;
/** Longest it waits for an open bill to be claimed before selling anyway. */
const HELD_CLAIM_WAIT_MS = 5_000;
/** Longest it waits for the lab token once the number is in. */
const LAB_TOKEN_WAIT_MS = 3_000;

export default function POS() {
  const { user } = useAuth();
  const { currentShop } = useShop();
  const posPerms = usePermissions();
  const { t } = useTranslation();
  usePageMeta({
    title: "Point of Sale — UCU",
    description: "Ring up sales, scan barcodes, apply discounts and print receipts from any device.",
  });
  const formatMoney = useFormatMoney();
  const weakLine = useWeakLine();
  const { products, isOnline, lastSynced, refresh } = useOfflineProducts(
    currentShop?.id, !!currentShop?.discount_prices_enabled, !!servicesFor(currentShop)?.walk_in_procedures,
    hasFeature(currentShop, "wholesale"),
  );
  /** A hospital's products this till doesn't offer, so an empty list can say why. Needs a line. */
  const [offTill, setOffTill] = useState<OffTillItem[]>([]);
  const loadOffTill = useCallback(async () => {
    if (!hospitalHasTill(currentShop)) { setOffTill([]); return; }
    await rpc<OffTillItem[]>("listOffTillAction").then(setOffTill).catch(() => setOffTill([]));
  }, [currentShop]);
  useEffect(() => { void loadOffTill(); }, [loadOffTill]);
  const sellAtTill = async (ids: string[]) => {
    try {
      const r = await rpc<{ ok: boolean; error?: string; count?: number }>("setProductsSellableAction", ids, true);
      if (!r.ok) { toast.error(r.error); return; }
      toast.success(`${r.count} product${r.count === 1 ? "" : "s"} now sold at the till`);
      await Promise.all([refresh(), loadOffTill()]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't reach the server");
    }
  };
  // Settings → Shop → "Product photo or colour": off, the till looks as it always did.
  const lookOn = !!currentShop?.product_look_enabled;
  // For the photo / colour on cart lines.
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  // Latest, average or first purchase cost, as the shop chose (lib/pos-cost).
  // Computed from the offline store so the figure is there on a till with no
  // connection, and only when the shop has switched it on.
  // The shop asks for it AND this person may see cost (Staff → Roles).
  const showCost = !!currentShop?.show_cost_in_pos && posPerms.canSeeProfit;
  const costBasis = posCostBasis(currentShop?.pos_cost_basis);
  const { data: purchaseItemRows } = useLocalStore<any>("purchase_items", showCost ? currentShop?.id : undefined);
  const { data: purchaseRows } = useLocalStore<any>("purchases", showCost ? currentShop?.id : undefined);
  const costByProduct = useMemo(() => {
    if (!showCost) return new Map<string, number>();
    // A line carries no date of its own: the purchase's is the one that counts.
    const dateOf = new Map<string, string>(purchaseRows.map((r) => [r.id, r.created_at]));
    return posCosts(
      purchaseItemRows
        .filter((pi) => dateOf.has(pi.purchase_id))
        .map((pi) => ({
          product_id: pi.product_id ?? null,
          quantity: pi.quantity,
          unit_cost: pi.unit_cost,
          expense_amount: pi.expense_amount,
          line_total: pi.line_total,
          at: dateOf.get(pi.purchase_id) as string,
        })),
      costBasis,
    );
  }, [purchaseItemRows, purchaseRows, showCost, costBasis]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [search, setSearch] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // The charge sheet. Money is settled here, not in the till panel.
  const [chargeOpen, setChargeOpen] = useState(false);

  /**
   * Opening the sheet seeds the single tender with the full amount, so the
   * ordinary sale — one account, paid in full — is Charge then Confirm and
   * nothing typed. Only a split or a part payment needs the boxes touched.
   */
  const openCharge = () => {
    if (cart.length === 0 || stopForCloth()) return;
    if (!tendersTouched) {
      setTenders((prev) =>
        prev.length > 0 ? [{ ...prev[0], amount: total > 0 ? String(total) : "" }] : prev,
      );
    }
    setChargeOpen(true);
  };
  // Accessories can still take a serial on request without cluttering every line.
  const [revealImei, setRevealImei] = useState<Record<string, boolean>>({});
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "mobile" | "other">("cash");
  const [isCredit, setIsCredit] = useState(false);
  const [amountPaid, setAmountPaid] = useState<string>("");
  /** Where the money is going: 500 cash + 500 wallet + the rest on credit. */
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string; type: string }>>([]);
  const [tenders, setTenders] = useState<Array<{ key: string; account_id: string; amount: string }>>([]);
  const [tendersTouched, setTendersTouched] = useState(false);
  /** The amount box being typed in shows its text as typed; the others show what counts. */
  const [typingTender, setTypingTender] = useState<string | null>(null);
  const [completedSale, setCompletedSale] = useState<any | null>(null);
  // Which receipt is on screen — the background number lookup stops once the
  // counter has closed it (the Sales page reprints from the synced copy).
  const openReceiptIdRef = useRef<string | null>(null);
  useEffect(() => { openReceiptIdRef.current = completedSale?.id ?? null; }, [completedSale]);
  const [customer, setCustomer] = useState<CustomerLite | null>(null);
  const [patient, setPatient] = useState<PatientLite | null>(null);
  const [labTokens, setLabTokens] = useState<LabTokenOrder[] | null>(null);
  const [variantPicker, setVariantPicker] = useState<Product | null>(null);
  const [discountType, setDiscountType] = useState<"amount" | "percent">("amount");
  const [discountValue, setDiscountValue] = useState<string>("");
  /** Sales tax % typed for this bill only; null = the rate in Settings. */
  const [taxInput, setTaxInput] = useState<string | null>(null);
  /** A note written at checkout, kept with the bill. */
  const [notes, setNotes] = useState("");
  /** When a credit balance should be paid ("yyyy-mm-dd", optional) — the khata row's due date. */
  const [dueDate, setDueDate] = useState("");
  /** How the order is served — one of the shop's own till order types
   *  (Settings → Shop, lib/order-types), and the table for dine-in. The type
   *  sticks between sales (a counter usually does one kind all day); the table
   *  doesn't. Tapping the chosen one again clears it: an ordinary counter sale. */
  const [orderType, setOrderType] = useState<string | null>(() => defaultTillOrderType(currentShop));
  const [tableLabel, setTableLabel] = useState("");
  /** Who the bill is credited to: undefined until someone chooses, which means
   *  the salesman signed in at this till, if they are one. */
  const salesmen = useSalesmen(!!currentShop?.salesmen_enabled, currentShop?.id);
  const [salesmanPick, setSalesmanPick] = useState<string | null | undefined>(undefined);
  const salesmanId = salesmanPick === undefined
    ? salesmen.find((s) => s.user_id && s.user_id === user?.id)?.id ?? null
    : salesmanPick;
  /** Commission typed for this bill only; undefined = the salesman's own. */
  const [commissionOverride, setCommissionOverride] = useState<CommissionTerms | undefined>(undefined);
  /** "Convert to bill" on a delivery order: Charge closes it along with the bill. */
  const [deliveryOrder, setDeliveryOrder] = useState<{ id: string; number: string } | null>(null);
  /** "Make the bill" on a quotation: closed along with the bill. */
  const [quotation, setQuotation] = useState<{ id: string; number: string } | null>(null);
  /** The chosen customer's prices, limit and what they last paid (wholesale shops). */
  const wholesale = hasFeature(currentShop, "wholesale");
  const [pricing, setPricing] = useState<CustomerPricing | null>(null);
  /** The doctor's order on the till (hospitals with consultations). */
  const [visit, setVisit] = useState<TillVisit | null>(null);
  /** The orders pop-up: null = closed, else what to search for. */
  const [ordersFor, setOrdersFor] = useState<string | null>(null);
  const isMac = useIsMac();
  /**
   * Per person (Settings → Appearance): finish the sale on the screen, in three
   * columns — products · customer & vehicle · bill & payment — or in the
   * checkout pop-up. Same fields and keys either way.
   */
  const inline = useCheckoutMode() === "inline";

  /**
   * The keyboard path through the till (lib/checkout-keys):
   * search → Enter adds the product and lands on its quantity → Enter → price
   * → Enter → back to search. Ctrl+Enter opens checkout, whose fields Enter
   * walks in order: customer, vehicle, discount, amount, account, notes —
   * and Enter on the notes places the order.
   */
  const chargeRef = useRef<HTMLDivElement>(null);
  const SEARCH = '[data-pos="search"]';
  const qtySel = (key: string) => `[data-pos-qty="${key}"]`;
  const priceSel = (key: string) => `[data-pos-price="${key}"]`;
  const advance = (from: Element) => advanceFrom(from, chargeRef.current ?? document);
  /** Move on from a dropdown step once its choice has been made. */
  const advancePastPicker = (step: number) =>
    requestAnimationFrame(() => {
      const el = chargeRef.current?.querySelector(`[data-checkout-step="${step}"][data-checkout-picker]`);
      if (el) advance(el);
    });
  /** Move on from a step that handles its own Enter (the order-type and table toggles). */
  const advanceFromStep = (step: number) =>
    requestAnimationFrame(() => {
      const el = chargeRef.current?.querySelector(`[data-checkout-step="${step}"]`);
      if (el) advance(el);
    });
  /** Plain Enter moves on. Ctrl/Cmd+Enter is left for the checkout shortcut. */
  const enterAdvances = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    advance(e.currentTarget);
  };
  /** Set when the account was changed from its menu, read when that menu closes. */
  const accountPickedRef = useRef(false);
  /**
   * ⚠️ Guards against ringing up the same sale twice. The Charge button is
   * disabled while busy, but only after a re-render — a second Enter on the
   * notes box can arrive before that. Held until the cart has been cleared.
   */
  const submittingRef = useRef(false);
  const { confirm, dialog: confirmDialog } = useConfirm();
  /**
   * Open bills. The till can park its bill under a name and serve someone
   * else; reopening it brings back every line, return and choice. `heldId` is
   * the open bill the till is showing now — closing it (Charge) deletes it in
   * the sale's own transaction, and holding again updates it.
   */
  const [heldId, setHeldId] = useState<string | null>(null);
  const [heldLabel, setHeldLabel] = useState("");
  const [heldBills, setHeldBills] = useState<HeldBillSummary[]>([]);
  const [openBillsOpen, setOpenBillsOpen] = useState(false);
  const [holdOpen, setHoldOpen] = useState(false);
  const [holdName, setHoldName] = useState("");
  const [holding, setHolding] = useState(false);
  const refreshHeld = useCallback(() => {
    if (!lineUsable()) return;
    rpc<HeldBillSummary[]>("listHeldBillsAction").then(setHeldBills).catch(() => {});
  }, []);
  useEffect(() => {
    refreshHeld();
    // Another till may have held or closed a bill meanwhile.
    window.addEventListener("focus", refreshHeld);
    return () => window.removeEventListener("focus", refreshHeld);
  }, [refreshHeld]);
  /** Which lines can still take a return: the open line shows its Return box. */
  const [returnOpen, setReturnOpen] = useState<Record<string, boolean>>({});
  const [returnDraft, setReturnDraft] = useState<Record<string, string>>({});
  const retSel = (key: string) => `[data-pos-return="${key}"]`;

  // Pharmacies with a lab split the catalog: goods vs lab tests.
  const labEnabled = isLabEnabled(currentShop);
  const [posTab, setPosTab] = useState<"products" | "lab">("products");
  // A hospital's tabs follow the services it runs (lib/hospital-services), and
  // whoever it bills is a patient, not a customer.
  const services = servicesFor(currentShop);
  const kinds = useMemo(() => (services ? tillKindsFor(services) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- worked out from the shop each render
    [currentShop?.store_type, currentShop?.hospital_services]);
  const [pickedKind, setPickedKind] = useState<TillKind | null>(null);
  const kind = pickedKind && kinds.includes(pickedKind) ? pickedKind : kinds[0];
  /** The procedure line whose items are being changed. */
  const [usesFor, setUsesFor] = useState<string | null>(null);
  /** What a procedure can use: stock items, from this till's own store. */
  const loadUsableItems = useCallback(async (): Promise<TillUse[]> => {
    if (!currentShop) return [];
    const rows = await getAll<{ id: string; name: string; unit?: string | null; stock: number | string; is_active?: boolean; is_service?: boolean; recipe_mode?: string | null }>("products", currentShop.id);
    return rows
      .filter((p) => p.is_active !== false && !p.is_service && p.recipe_mode !== "at_sale" && p.recipe_mode !== "deal")
      .map((p) => ({ product_id: p.id, quantity: 1, name: p.name, unit: p.unit ?? null, stock: Number(p.stock) || 0 }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [currentShop]);
  /** The product's own flag, synced with the catalog, so this works offline. */
  const isLabTest = useCallback(
    (p: { is_lab_test?: boolean }) => labEnabled && !!p.is_lab_test,
    [labEnabled],
  );
  // Shops that take delivery before the purchase bill is entered keep selling;
  // the stock goes negative and rights itself when the purchase is booked.
  const allowNegativeStock = !!currentShop?.allow_negative_stock;
  // Oil shops write the vehicle down at the counter. Optional, because not
  // every bill is a service — someone buying a filter has no odometer to give.
  // The shop can switch the vehicle form off (Settings → Shop → Till order types).
  const oilShop = isOil(currentShop) && oilChangeEnabled(currentShop);
  const cafeShop = isCafe(currentShop);
  const tillTypes = tillOrderTypes(currentShop);
  // With "Regular sale" switched off (Settings), a bill always carries a type.
  const chosenType = effectiveTillOrderType(currentShop, orderType);
  const regularOffered = regularSaleEnabled(currentShop);
  // The vehicle form stays open whatever the order type, and whatever is typed
  // into it is RECORDED whatever the order type — a Take away bill with a car
  // on it still registers the car and its oil change (the shop asked for this:
  // the counter fills the car in and expects to find it in Vehicles later).
  // Optional: an empty plate records none.
  const showVehicle = oilShop;
  const recordsOilChange = oilShop;
  // The terminal's shop can arrive after the first render (or be switched):
  // start that shop's till on its own default (Dine-in for a cafe).
  const [typesFor, setTypesFor] = useState(currentShop?.id ?? null);
  if ((currentShop?.id ?? null) !== typesFor) {
    setTypesFor(currentShop?.id ?? null);
    setOrderType(defaultTillOrderType(currentShop));
  }
  const cafeTables = currentShop?.cafe_tables ?? [];
  // A cloth shop's two tills: the bill's order type is the till it is made at.
  const clothShop = isCloth(currentShop);
  const clothSettings = useMemo(() => clothSettingsOf(currentShop?.cloth_settings), [currentShop?.cloth_settings]);
  const clothKind = (p: Product) => clothKindFor(currentShop, chosenType, p);
  /** What the card and the picker show: at the retail till, the price of a suit. */
  const cardPrice = (p: Product) => (clothKind(p) === "retail" ? suitPriceOf(p, clothSettings) : Number(p.price));
  const cardUnit = (p: Product) => {
    const k = clothKind(p);
    return k ? <span className="text-xs font-normal text-muted-foreground"> / {k === "retail" ? clothSettings.suit_label : "metre"}</span> : null;
  };
  const [vehicle, setVehicle] = useState<VehicleDraft>({ ...blankVehicle });
  /** The car chosen from the register; null until one is picked. */
  const [pickedVehicle, setPickedVehicle] = useState<VehicleLite | null>(null);
  /** Its last visit, so the counter sees when it was in and what it was due at. */
  const [knownVehicle, setKnownVehicle] = useState<{
    serviced_at: string; current_km: number | null; next_km: number | null; oil_changer: string | null; visits: number;
  } | null>(null);
  /** The picked car's full oil-change history, from the offline store (closed while false). */
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyVisits, setHistoryVisits] = useState<HistoryVisit[] | null>(null);
  // The register itself, to link a newly typed plate to a car already on it.
  const { data: localVehicles } = useLocalStore<{ id: string; vehicle_number: string; vehicle_key?: string | null }>("vehicles", currentShop?.id);
  // Past visits, synced like everything else, so the lookup works offline.
  const { data: oilChangeRows } = useLocalStore<LocalOilVisit>("oil_changes", currentShop?.id);
  const openVehicleHistory = () => {
    if (!pickedVehicle) return;
    setHistoryOpen(true);
    setHistoryVisits(null);
    toHistoryVisits(visitsForVehicle(oilChangeRows, pickedVehicle)).then(setHistoryVisits).catch(() => setHistoryVisits([]));
  };
  const isPhone = currentShop?.store_type === "phone";
  const imeiOnProduct = isPhone && currentShop?.imei_capture_mode === "product";
  const imeiOnSale = isPhone && currentShop?.imei_capture_mode !== "product";

  useEffect(() => { document.title = `${t("nav.pos")} — UCU`; }, [t]);

  /** One line at the price this customer pays, or back at the ordinary one. */
  const repriced = (c: CartItem, forWhom: CustomerPricing | null): CartItem => {
    if (c.price_fixed || c.amount != null) return c;
    const p = products.find((x) => x.id === c.product_id);
    const v = c.variant_id ? p?.variants?.find((x) => x.id === c.variant_id) : null;
    if (!p || (c.variant_id && !v)) return c;
    const ordinary = v ? Number(v.price_override ?? p.price) : Number(p.price);
    const special = specialPriceFor(forWhom, { product_id: c.product_id, variant_id: c.variant_id, ordinary, wholesale: (v ? v.wholesale_price : p.wholesale_price) ?? null });
    // A line nobody gave a special price is left exactly as it is.
    if (!special && !c.price_source) return c;
    const base = special?.price ?? ordinary;
    return {
      ...c, base_price: base, unit_price: Math.round(base * c.unit_factor * 100) / 100, price_source: special?.source,
      list_price: special ? null : ((v ? v.list_price : p.list_price) ?? null),
    };
  };
  const customerId = customer?.id ?? null;
  useEffect(() => {
    if (!wholesale) return;
    let live = true;
    const apply = (c: CustomerPricing | null) => {
      if (!live) return;
      setPricing(c);
      setCart((prev) => prev.map((l) => repriced(l, c)));
    };
    if (!customerId) { apply(null); return () => { live = false; }; }
    localCustomerPricing(currentShop!.id, customerId).then(apply).catch(() => apply(null));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as the customer changes, or the products first arrive
  }, [customerId, wholesale, products.length > 0]);

  /** Add a (product, optional variant) to the cart. */
  const pushToCart = (p: Product, v: Variant | null) => {
    const stock = Number(v ? v.stock : p.stock);
    // Services have no stock to run out of. Neither, in practice, does a shop
    // that's allowed to sell ahead of its paperwork — there it's a warning.
    if (!p.is_service && stock <= 0) {
      if (!allowNegativeStock) { toast.error(t("pos.outOfStock")); return; }
      toast.warning(t("pos.sellingBelowStock", { name: v ? `${p.name} — ${v.name}` : p.name }));
    }
    const exp = expiryStatus(v ? v.expiry_date : p.expiry_date);
    if (exp === "expired") toast.error(`${p.name} has EXPIRED — check before selling`);
    else if (exp === "soon") toast.warning(`${p.name} expires within 30 days`);
    const key = v ? v.id : p.id;
    const cloth = clothKind(p);
    const clothLine = cloth ? newClothLine(cloth, p, v?.price_override ?? null, clothSettings) : null;
    const unit_price = v ? Number(v.price_override ?? p.price) : Number(p.price);
    // The normal price while a discount is in force (Settings → Shop → Discounted prices).
    const list_price = v ? (v.list_price ?? null) : (p.list_price ?? null);
    const display_name = v ? `${p.name} — ${v.name}` : p.name;
    setCart((prev) => {
      const existing = prev.find((c) => c.key === key);
      // Already on the bill: its boxes are filled in again, not counted up.
      if (existing?.cloth === "wholesale") return prev;
      const currentQty = existing ? netQty(existing) : 0;
      // Stock is in base units, the line's quantity is in whatever the cashier
      // picked, so the comparison has to go through the factor.
      const factor = existing?.unit_factor ?? clothLine?.unit_factor ?? 1;
      if (!p.is_service && cloth !== "wholesale" && (currentQty + 1) * factor > stock && !allowNegativeStock) {
        toast.error(t("pos.insufficientStock", { name: display_name }));
        return prev;
      }
      if (existing) return prev.map((c) => c.key === key ? { ...c, quantity: c.quantity + 1 } : c);
      const src = (v ?? p) as { imei1?: string | null; imei2?: string | null };
      return [...prev, repriced({
        key,
        product_id: p.id,
        variant_id: v?.id ?? null,
        product_name: display_name,
        unit_price,
        quantity: 1,
        stock,
        imei1: imeiOnProduct ? (src.imei1 ?? undefined) : undefined,
        imei2: imeiOnProduct ? (src.imei2 ?? undefined) : undefined,
        is_service: p.is_service,
        is_lab_test: isLabTest(p),
        ...(p.is_procedure ? { is_procedure: true, uses: p.uses ?? [] } : {}),
        tracks_imei: p.tracks_imei !== false,
        base_unit: p.unit ?? null,
        units: p.units ?? [],
        unit_label: null,
        unit_factor: 1,
        base_price: unit_price,
        list_price,
        ...(clothLine ?? {}),
      }, pricing)];
    });
  };

  const handleProductClick = (p: Product) => {
    if (p.variants && p.variants.length > 0) {
      setVariantPicker(p);
    } else {
      pushToCart(p, null);
    }
  };

  /**
   * The quantity box's in-flight text, per line. The cart holds a number, but
   * a half-typed "3." or a momentarily empty box are normal states while
   * someone types — coercing on every keystroke fights them. Only a valid
   * positive value reaches the cart; the draft is dropped on blur so the box
   * snaps back to the canonical figure.
   */
  const [qtyDraft, setQtyDraft] = useState<Record<string, string>>({});
  const clearQtyDraft = (key: string) =>
    setQtyDraft((d) => {
      if (!(key in d)) return d;
      const next = { ...d };
      delete next[key];
      return next;
    });

  const setLineQuantity = (key: string, qty: number) => {
    setCart((prev) => prev.map((c) => (c.key === key
      ? { ...c, quantity: qty, amount: undefined, ...(c.returned ? { returned: Math.min(c.returned, qty) } : {}) }
      : c)));
  };

  /** The amount box's in-flight text, per line — same reasoning as qtyDraft. */
  const [amountDraft, setAmountDraft] = useState<Record<string, string>>({});
  const clearAmountDraft = (key: string) =>
    setAmountDraft((d) => {
      if (!(key in d)) return d;
      const next = { ...d };
      delete next[key];
      return next;
    });

  /**
   * Typing the amount (lib/sell-by-amount). Weighed or measured goods — "Rs
   * 1000 of milk" — get their QUANTITY from it at the shop's rate, so the right
   * amount leaves stock. Counted goods — "24 for Rs 1000" — keep the quantity
   * typed and the price per item follows.
   */
  const setLineAmount = (key: string, amount: number) => {
    setCart((prev) => prev.map((c) => {
      if (c.key !== key) return c;
      // With something returned the amount is for what is KEPT, and it isn't
      // remembered — the line is priced plainly from then on.
      const back = c.returned ?? 0;
      if (amountSetsQuantity(c.unit_label ?? c.base_unit)) {
        const qty = qtyForAmount(amount, c.unit_price);
        if (qty === null) return c;
        return back > 0 ? { ...c, quantity: qty + back, amount: undefined } : { ...c, quantity: qty, amount };
      }
      const price = priceForAmount(amount, back > 0 ? netQty(c) : c.quantity);
      if (price === null) return c;
      return back > 0 ? { ...c, unit_price: price, amount: undefined } : { ...c, unit_price: price, amount };
    }));
  };

  /**
   * Checked when the box is left rather than on each keystroke: typing "10"
   * passes through "1", and clamping mid-word is how you end up unable to type
   * the number you meant.
   */
  const commitQuantity = (key: string) => {
    clearQtyDraft(key);
    setCart((prev) => prev.map((c) => {
      if (c.key !== key) return c;
      // A cloth line says so beside its boxes instead (lib/cloth clothProblem).
      if (c.is_service || allowNegativeStock || c.cloth) return c;
      const max = c.stock / (c.unit_factor || 1);
      if (netQty(c) > max) {
        toast.error(t("pos.insufficientStock", { name: c.product_name }));
        return { ...c, quantity: Math.max(0, Math.round((max + (c.returned ?? 0)) * 10000) / 10000), amount: undefined };
      }
      return c;
    }).filter((c) => c.quantity > 0 || c.cloth));
  };

  const updateQty = (key: string, delta: number) => {
    clearQtyDraft(key);
    // Stepping the last one off removes the line, and the − button with it.
    const line = cart.find((c) => c.key === key);
    if (line && line.quantity + delta <= 0) focusSoon(SEARCH);
    setCart((prev) => prev
      .map((c) => {
        if (c.key !== key) return c;
        const newQty = c.quantity + delta;
        if (delta > 0 && !c.is_service && (newQty - (c.returned ?? 0)) * c.unit_factor > c.stock && !allowNegativeStock) {
          toast.error(t("pos.insufficientStock", { name: c.product_name }));
          return c;
        }
        return {
          ...c, quantity: newQty, amount: undefined,
          ...(c.returned ? { returned: Math.min(c.returned, Math.max(0, newQty)) } : {}),
        };
      })
      .filter((c) => c.quantity > 0 || c.cloth === "wholesale"));
  };

  /** To the other till. Cloth already on the bill starts again in that till's boxes. */
  const switchTill = async (key: string) => {
    const lines = cart.filter((c) => c.cloth);
    if (lines.length > 0) {
      const label = tillTypes.find((x) => x.key === key)?.label ?? key;
      const ok = await confirm({
        title: `Move this bill to the ${label} till?`,
        description: `${lines.length === 1 ? "The item" : `The ${lines.length} items`} on it will need the quantity and price entered again.`,
        confirmLabel: `Move to ${label}`, variant: "default",
      });
      if (!ok) return;
      setQtyDraft({}); setAmountDraft({}); setReturnOpen({}); setReturnDraft({});
      setCart((prev) => prev.map((c) => {
        const p = c.cloth ? products.find((x) => x.id === c.product_id) : undefined;
        const v = c.variant_id ? p?.variants?.find((x) => x.id === c.variant_id) : null;
        const kind = p ? clothKindFor(currentShop, key, p) : null;
        if (!p || !kind) return c;
        return repriced({
          ...c, amount: undefined, returned: undefined, piece: undefined, price_fixed: undefined, price_source: undefined,
          list_price: (v ? v.list_price : p.list_price) ?? null,
          ...newClothLine(kind, p, v?.price_override ?? null, clothSettings),
        }, pricing);
      }));
    }
    setOrderType(key);
    focusSoon(SEARCH);
  };

  const customerTypes = useCustomerTypes();
  /**
   * A cloth shop's wholesale customer belongs at the wholesale till. With no
   * cloth on the bill yet the till follows them; otherwise it is offered, since
   * moving means entering the lines again.
   */
  const chooseCustomer = (c: CustomerLite | null) => {
    setCustomer(c);
    const type = c ? customerTypes.typeOf(c.id) : null;
    const till = type && type !== chosenType ? tillTypes.find((t) => t.key === type) : undefined;
    if (!c || !till) return;
    if (!cart.some((l) => l.cloth)) {
      setOrderType(till.key);
      toast.info(`${c.name} is a ${till.label} customer, so this is the ${till.label} till now.`);
    } else {
      toast.info(`${c.name} is a ${till.label} customer. This bill is at the ${tillTypes.find((t) => t.key === chosenType)?.label ?? "other"} till.`, {
        action: { label: `Move to ${till.label}`, onClick: () => void switchTillRef.current(till.key) }, duration: 10000,
      });
    }
  };
  // The notice outlives the render it was made in: move the cart as it is when pressed.
  const switchTillRef = useRef(switchTill);
  useEffect(() => { switchTillRef.current = switchTill; });

  const removeItem = (key: string) => {
    clearQtyDraft(key);
    setCart((prev) => prev.filter((c) => c.key !== key));
    // The × button that had focus is gone with its line, which would leave
    // focus on nothing — back to the search, ready for the next scan.
    focusSoon(SEARCH);
  };

  /**
   * Bill this line in a different unit. The quantity the cashier typed stays
   * as it is — "2" means two of whatever is now selected — and the price is
   * re-derived from the base price, so switching litres → bottle turns
   * "2 at 250" into "2 at 1000" rather than silently selling four times the
   * oil for the same money. A price typed by hand is overwritten on purpose:
   * it belonged to the old unit.
   */
  const setLineUnit = (key: string, unitId: string) => {
    setCart((prev) => prev.map((c) => {
      if (c.key !== key) return c;
      const u = unitId === "__base" ? null : (c.units ?? []).find((x) => x.id === unitId);
      const factor = u ? u.factor : 1;
      return {
        ...c,
        unit_label: u ? u.name : null,
        unit_factor: factor,
        unit_price: Math.round(c.base_price * factor * 100) / 100,
        amount: undefined,
        price_fixed: undefined,
      };
    }));
  };

  /**
   * Picking a car brings its own history forward: who usually brings it in,
   * their number, and last visit's target reading as this visit's likely
   * odometer. Only blank boxes are filled — never overwrite what was typed.
   *
   * The register and its visits are both synced, so this works with no
   * connection, like the rest of the till.
   */
  const chooseVehicle = (v: VehicleLite | null) => {
    setPickedVehicle(v);
    if (!v) {
      setVehicle({ ...blankVehicle });
      setKnownVehicle(null);
      return;
    }
    const visits = visitsForVehicle(oilChangeRows, v);
    const last = visits[0];
    const kmOf = (raw: number | string | null | undefined) => {
      const x = raw === null || raw === undefined || raw === "" ? null : Number(raw);
      return x !== null && Number.isFinite(x) ? x : null;
    };
    const dueAt = kmOf(last?.next_km);
    setKnownVehicle(last ? {
      serviced_at: last.serviced_at,
      current_km: kmOf(last.current_km),
      next_km: dueAt,
      oil_changer: last.oil_changer ?? null,
      visits: visits.length,
    } : null);
    setVehicle((prev) => ({
      ...prev,
      vehicle_number: v.vehicle_number,
      make: v.make ?? "",
      model_number: v.model_number ?? "",
      visitor_name: prev.visitor_name || (last?.visitor_name ?? ""),
      phone: prev.phone || (last?.phone ?? ""),
      current_km: prev.current_km || (dueAt == null ? "" : String(dueAt)),
    }));
  };

  /**
   * A scanned code → the product or variant it belongs to. Exact barcode
   * first (variants before products), then the same ignoring case and
   * surrounding spaces (scanners differ on Caps Lock), then an exact SKU —
   * plenty of shops print the SKU as the barcode.
   */
  const findByCode = (raw: string): { p: Product; v: Variant | null } | null => {
    const code = raw.trim();
    if (!code) return null;
    const norm = (x: string | null | undefined) => (x ?? "").trim().toLowerCase();
    const tests: ((x: string | null | undefined) => boolean)[] = [
      (x) => !!x && x === code,
      (x) => !!x && norm(x) === code.toLowerCase(),
    ];
    for (const test of tests) {
      for (const p of products) {
        const v = p.variants?.find((x) => test(x.barcode));
        if (v) return { p, v };
      }
      const p = products.find((x) => test(x.barcode));
      if (p) return { p, v: null };
    }
    for (const p of products) {
      const v = p.variants?.find((x) => norm(x.sku) === code.toLowerCase());
      if (v) return { p, v };
    }
    const p = products.find((x) => norm(x.sku) === code.toLowerCase());
    return p ? { p, v: null } : null;
  };

  const handleScanned = (raw: string) => {
    const code = raw.trim();
    const hit = findByCode(code);
    // 1) Variant barcode wins
    if (hit?.v) { pushToCart(hit.p, hit.v); toast.success(`Added: ${hit.p.name} — ${hit.v.name}`); return; }
    // 2) Product barcode
    const p = hit?.p;
    if (p) {
      if (p.variants && p.variants.length > 0) {
        setVariantPicker(p);
      } else {
        pushToCart(p, null);
        toast.success(`Added: ${p.name}`);
      }
      return;
    }
    toast.error(`No product with barcode ${code}`);
  };

  /** ← → ↑ ↓ from the search box highlight a product; Enter adds it. */
  const arrows = useProductArrows();

  const filtered = useMemo(() => {
    // Lab-enabled pharmacies keep tests on their own tab so the goods grid
    // stays clean; everyone else sees one combined catalog.
    // In a lab-enabled pharmacy the Service toggle *is* the lab-test marker,
    // so the offline cache doesn't need a separate flag.
    // A hospital's tab only sorts the browsing: a typed search looks everywhere
    // the till sells from, so nobody has to know which tab a thing is under.
    const base = kinds.length > 0
      ? products.filter((p) => (search.trim() ? kinds.includes(tillKindOf(p)) : tillKindOf(p) === kind))
      : labEnabled
      ? products.filter((p) => (posTab === "lab" ? isLabTest(p) : !isLabTest(p)))
      : products;
    // Names match by words; barcodes and SKUs only from their start (lib/product-search).
    return searchProducts(base, search);
  }, [products, search, labEnabled, posTab, isLabTest, kinds, kind]);

  const subtotal = cart.reduce((a, c) => a + lineAmountOf(c), 0);
  // Returns inside this open bill: what was taken, and what came back.
  const returnedValue = round2Top(cart.reduce((a, c) => a + (c.returned ? lineTotalOf(c.unit_price, c.returned) : 0), 0));
  const takenValue = round2Top(subtotal + returnedValue);
  // The shop's sales tax, unless the counter typed another rate for this bill.
  const shopTaxRate = Number(currentShop?.tax_rate ?? 0);
  const taxRate = taxInput === null ? shopTaxRate : taxRateOf(taxInput);
  const showTaxRow = shopTaxRate > 0 || taxInput !== null;
  const costLabel = posCostLabel(currentShop?.pos_cost_basis);
  const discountInput = parseFloat(discountValue) || 0;
  const rawDiscount = discountType === "percent"
    ? (subtotal * discountInput) / 100
    : discountInput;
  const discount = Math.max(0, Math.min(rawDiscount, subtotal));
  const discountedSubtotal = subtotal - discount;
  const tax = salesTax(discountedSubtotal, taxRate);
  const total = discountedSubtotal + tax;
  // What each account really takes: a bank amount from before a discount is cut to the bill.
  const settledTenders = capNonCash(round2(total), tenders, (id) => accounts.find((a) => a.id === id)?.type === "cash");
  const tendered = round2(settledTenders.reduce((a, t) => a + (parseFloat(t.amount) || 0), 0));
  const paid = tendered;
  const effectivePaid = round2(Math.min(tendered, total));
  const change = round2(Math.max(0, tendered - total));
  const owed = round2(Math.max(0, total - tendered));
  const cur = currentShop?.currency ?? "USD";

  // A cart holding lab tests is billed to a patient, so the counter collects
  // the clinical details here — the lab shouldn't have to chase them later.
  const hasLabTests = cart.some((c) => c.is_lab_test);
  const hasProcedures = cart.some((c) => c.is_procedure);
  const toPatient = hasLabTests || !!services;
  const payer = toPatient ? patient : customer;

  useEffect(() => {
    if (!currentShop) return;
    // Read the cached copy first so an offline till still has its accounts,
    // then refresh from the server when it can.
    getAll<{ id: string; name: string; type: string; is_archived?: boolean }>("money_accounts", currentShop.id)
      .then((local) => {
        const usable = local.filter((a) => !a.is_archived);
        if (usable.length > 0) applyAccounts(usable);
      })
      .catch(() => {});
    rpc<Array<{ id: string; name: string; type: string }>>("listAccountOptionsAction")
      .then(applyAccounts)
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentShop]);

  const applyAccounts = (list: Array<{ id: string; name: string; type: string }>) => {
    setAccounts(list);
    setTenders((prev) => {
      if (prev.length > 0) return prev;
      const cash = list.find((a) => a.type === "cash") ?? list[0];
      return cash ? [{ key: "t0", account_id: cash.id, amount: "" }] : [];
    });
  };

  useEffect(() => {
    if (tendersTouched) return;
    setTenders((prev) =>
      prev.length === 1 ? [{ ...prev[0], amount: total > 0 ? String(round2(total)) : "" }] : prev,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, tendersTouched]);

  const setTender = (key: string, patch: Partial<{ account_id: string; amount: string }>) => {
    // Choosing the account is not typing an amount: it keeps following the bill,
    // or a discount typed afterwards leaves the old total as "paid" with change.
    if (patch.amount !== undefined) setTendersTouched(true);
    setTenders((prev) => prev.map((t) => (t.key === key ? { ...t, ...patch } : t)));
  };
  const addTender = () => {
    setTendersTouched(true);
    const used = new Set(tenders.map((t) => t.account_id));
    const next = accounts.find((a) => !used.has(a.id)) ?? accounts[0];
    if (!next) return;
    setTenders((prev) => [...prev, { key: `t${Date.now()}`, account_id: next.id, amount: owed > 0 ? String(owed) : "" }]);
  };
  const removeTender = (key: string) => {
    setTendersTouched(true);
    setTenders((prev) => (prev.length === 1 ? prev : prev.filter((t) => t.key !== key)));
  };
  const derivedMethod = (): "cash" | "card" | "mobile" | "other" => {
    const biggest = [...settledTenders]
      .filter((t) => (parseFloat(t.amount) || 0) > 0)
      .sort((a, b) => (parseFloat(b.amount) || 0) - (parseFloat(a.amount) || 0))[0];
    const type = accounts.find((a) => a.id === biggest?.account_id)?.type;
    return type === "cash" ? "cash" : type === "wallet" ? "mobile" : type === "bank" ? "card" : "other";
  };

  /** A cloth line that isn't finished: say which, and go to it. */
  const stopForCloth = () => {
    const bad = clothProblem(cart, allowNegativeStock);
    if (!bad) return false;
    toast.error(bad.text);
    setChargeOpen(false);
    focusSoon(qtySel(bad.key));
    return true;
  };

  const completeSale = async () => {
    if (!user || !currentShop || cart.length === 0) return;
    if (stopForCloth()) return;
    if (hasLabTests && !patient) return toast.error("Select a patient for the lab test");
    if (hasProcedures && !patient) return toast.error("Select the patient the procedure is for");
    // What the procedures use, together with the same items sold on this bill.
    if (hasProcedures && !allowNegativeStock) {
      const uses = cart.flatMap((c) => (c.uses ?? []).map((u) => ({ ingredient_id: u.product_id, quantity: u.quantity * netQty(c) })));
      const items = new Map(cart.flatMap((c) => (c.uses ?? []).map((u) => [u.product_id, u] as const)));
      const sold = cart.filter((c) => !c.is_service && items.has(c.product_id))
        .map((c) => ({ ingredient_id: c.product_id, quantity: netQty(c) * c.unit_factor }));
      const short = shortItems([...uses, ...sold], (id) => items.get(id)?.stock ?? 0)[0];
      if (short) {
        const item = items.get(short.product_id);
        return toast.error(`Not enough ${item?.name}: this bill uses ${formatQty(short.need)}, with ${formatQty(short.have)} ${item?.unit ?? ""} in stock.`);
      }
    }
    if (owed > 0 && !payer) {
      return toast.error(
        toPatient
          ? "Part of this sale is unpaid — select a patient"
          : "Part of this sale is unpaid — select a customer so the balance is recorded",
      );
    }

    // Past the customer's credit limit: a warning, not a refusal.
    const over = customer && !toPatient ? overLimitBy(pricing, owed) : 0;
    if (over > 0) {
      const go = await confirm({
        title: `${customer!.name} goes over the credit limit`,
        description: `The limit is ${formatMoney(pricing!.credit_limit!, cur)}. They owe ${formatMoney(Math.max(0, pricing!.balance), cur)} now, and this bill adds ${formatMoney(owed, cur)}: ${formatMoney(over, cur)} past it.`,
        confirmLabel: "Sell anyway", variant: "default",
      });
      if (!go) return;
    }

    if (submittingRef.current) return;
    submittingRef.current = true;
    try {
    setBusy(true);
    // Closing an open bill: claim it on the server first, so two tills can't
    // ring the same one up. Gone = closed elsewhere → refuse. Unreachable →
    // sell anyway (this till may be offline) and say the bill is still listed.
    let heldNotClosed = false;
    if (heldId) {
      // Bounded: a weak line must not hold the counter. Not heard back in time
      // = treated as unreachable, the same as offline.
      const claim = lineUsable()
        ? await withinDeadline(
            rpc<{ ok: boolean; error?: string; gone?: boolean }>("closeHeldBillAction", heldId).catch(() => null),
            HELD_CLAIM_WAIT_MS,
          )
        : ({ done: false } as const);
      const closed = claim.done ? claim.value : null;
      if (closed && !closed.ok && closed.gone) {
        setBusy(false);
        return toast.error(closed.error ?? "This open bill was already closed on another till.");
      }
      if (!closed || !closed.ok) heldNotClosed = true;
    }
    const now = new Date().toISOString();
    // ⚠️ The terminal does NOT invent an order number. It used to mint an
    // `R-<timestamp>` code, which is how bills ended up reading "R-MTO2I2OT"
    // instead of the shop's own sequence. The number belongs to the server's
    // counter — a till cannot join an atomic increment, and two of them would
    // hand out the same number — so the row goes up without one and the real
    // number is fetched as soon as the push lands (below). Offline it stays
    // blank until the terminal syncs, which is the honest answer.
    const receiptNumber: string | null = null;
    const saleId = uuid();
    const billSalesman = salesmen.find((s) => s.id === salesmanId);
    const billTerms = billSalesman ? commissionOverride ?? billSalesman : null;
    const saleRecord: Record<string, unknown> = {
      id: saleId,
      shop_id: currentShop.id,
      cashier_id: user.id,
      customer_id: toPatient ? null : (customer?.id ?? null),
      // Snapshotted with the sale so the lab order raised on sync (and the
      // printed report) keeps the patient even if the register changes.
      patient_id: toPatient ? (patient?.id ?? null) : null,
      patient_name: toPatient ? (patient?.name ?? null) : null,
      patient_phone: toPatient ? (patient?.phone ?? null) : null,
      patient_age: toPatient ? (patient?.age ?? null) : null,
      patient_gender: toPatient ? (patient?.gender ?? null) : null,
      subtotal, tax, discount, total,
      amount_paid: effectivePaid,
      change_due: change,
      payment_method: derivedMethod(),
      receipt_number: receiptNumber,
      notes: notes.trim() || null,
      // Plain columns, so they ride the bill row to the server offline too.
      order_type: chosenType,
      table_label: chosenType === "dine_in" ? tableLabel.trim() || null : null,
      // The server stamps the name and commission terms from the employee.
      ...(currentShop.salesmen_enabled
        ? {
            salesman_id: salesmanId,
            salesman_name: billSalesman?.name ?? null,
            // Until the server's copy comes back, so Edit bill can show it.
            commission_type: billTerms?.commission_type ?? null,
            commission_rate: billTerms?.commission_type ? billTerms.commission_rate : null,
            // Not a column: typed for this bill, the push takes it over the employee's own.
            ...(salesmanId && commissionOverride ? { commission_override: commissionOverride } : {}),
          }
        : {}),
      // Not a column: the push closes the delivery order with it.
      ...(deliveryOrder ? { delivery_order_id: deliveryOrder.id } : {}),
      // Not a column either: the push closes the quotation with it.
      ...(quotation ? { quotation_id: quotation.id } : {}),
      // A column: the push numbers the bill from the doctor's order (1045, 1045-2).
      ...(visit ? { visit_id: visit.id } : {}),
      updated_at: now,
      created_at: now,
    };

    await upsertLocal("sales", saleRecord, true);

    // Stock, returns and every report deal in base units only, and the push
    // route moves stock straight off `quantity` — so a line billed as "2
    // bottles at 4000" is written down as 8 litres at 1000, with the label and
    // factor kept alongside so the receipt can print it back as bottles.
    const itemRows = cart.map((c) => ({
      id: uuid(),
      sale_id: saleId,
      shop_id: currentShop.id,   // synthetic — for local IDB index only
      product_id: c.product_id,
      variant_id: c.variant_id,
      product_name: c.product_name,
      unit_price: c.unit_price / c.unit_factor,
      // NET: what left the shop. What came back inside the open bill rides
      // along for the slip (lib/bill-returns); the push moves stock on quantity.
      quantity: netQty(c) * c.unit_factor,
      returned_quantity: c.returned ? c.returned * c.unit_factor : null,
      line_total: lineAmountOf(c),
      // Always record what the line was measured in — the alternate unit if
      // one was picked, otherwise the product's own — so the receipt's Unit
      // column is filled whether or not any conversion happened.
      unit_label: c.unit_label ?? c.base_unit ?? null,
      unit_factor: c.unit_label ? c.unit_factor : null,
      // Normal base-unit price — only while the line really was sold below it.
      list_price: storedListPrice(c.list_price, c.unit_price / c.unit_factor),
      // Cloth shops: taan and detail, printed only (lib/cloth).
      ...pieceColumns(c),
      // IMEI(s) of the specific unit sold, entered at checkout (phone shops).
      imei1: c.imei1?.trim() || null,
      imei2: c.imei2?.trim() || null,
      // What ONE of the procedure used; the push takes it off stock.
      ...(c.uses ? { used_items: c.uses.map((u) => ({ product_id: u.product_id, quantity: u.quantity })) } : {}),
      created_at: now,
    }));

    for (const item of itemRows) {
      await upsertLocal("sale_items", item, true);
    }

    // Tender lines: each row books its own money into its account when the
    // push reaches the server.
    // Allocate the tenders against the bill in order, exactly as the server
    // does: each account keeps only what it covers, so an overpayment is
    // change rather than a phantom balance.
    for (const t of allocateTenders(total, settledTenders.map((x) => ({
      account_id: x.account_id, amount: parseFloat(x.amount) || 0,
    }))).applied) {
      await upsertLocal("sale_payments", {
        id: uuid(),
        shop_id: currentShop.id,
        sale_id: saleId,
        account_id: t.account_id,
        amount: t.amount,
        created_at: now,
      }, true);
    }

    if (owed > 0 && payer) {
      await upsertLocal("debts", {
        id: uuid(),
        shop_id: currentShop.id,
        created_by: user.id,
        direction: "owed_to_me",
        // ⚠️ Linked to the bill and to the customer. Without these the row
        // reached the khata unlinked: editing or voiding the bill couldn't find
        // it, and it never counted toward the customer's balance — which the
        // Ledger and the receipt both add up BY PARTY ID. A patient isn't a
        // party, so a lab sale carries only the bill.
        sale_id: saleId,
        party_id: toPatient ? null : (customer?.id ?? null),
        person_name: payer.name,
        phone: payer.phone ?? null,
        amount: owed,
        paid_amount: 0,
        currency: cur,
        status: "open",
        due_date: dueDate || null,
        // The order number is issued by the server after this row is written,
        // so it can't go in the note — this used to print "Sale null".
        notes: `Credit sale${effectivePaid > 0 ? ` (partial paid ${effectivePaid})` : ""}`,
        updated_at: now,
        created_at: now,
      }, true);
      toast.success(`Credit of ${formatMoney(owed, cur)} recorded for ${payer.name}`);
    }

    // The service record rides the same offline queue as the sale, so a
    // terminal with no connection still captures the vehicle at the counter.
    // A picked car, or a new plate typed into the form. A new one is added to
    // the local register first (same plate already there → that car), so the
    // visit links to it offline; the server merges a plate another till
    // registered meanwhile (/api/sync/push).
    let vehicleId: string | null = pickedVehicle?.id ?? null;
    if (recordsOilChange && !vehicleId && vehicle.vehicle_number.trim()) {
      const key = normalizePlate(vehicle.vehicle_number);
      const known = localVehicles.find((v) => v.vehicle_key === key || normalizePlate(v.vehicle_number) === key);
      if (known) vehicleId = known.id;
      else if (key) {
        vehicleId = uuid();
        await upsertLocal("vehicles", {
          id: vehicleId,
          shop_id: currentShop.id,
          vehicle_number: tidyPlate(vehicle.vehicle_number),
          vehicle_key: key,
          make: vehicle.make.trim() || null,
          model_number: vehicle.model_number.trim() || null,
          created_by: user.id,
          created_at: now,
          updated_at: now,
        }, true);
        notifyChange("vehicles");
      }
    }
    const oilChangeRow = recordsOilChange && vehicleId
      ? {
          ...vehicleDraftToInput(vehicle),
          vehicle_id: vehicleId,
          vehicle_number: tidyPlate(vehicle.vehicle_number),
          // The server's indexed lookup key. NOT NULL with no default, so the
          // push would be rejected without it.
          vehicle_key: normalizePlate(vehicle.vehicle_number),
        }
      : null;
    if (oilChangeRow) {
      await upsertLocal("oil_changes", {
        id: uuid(),
        shop_id: currentShop.id,
        sale_id: saleId,
        created_by: user.id,
        ...oilChangeRow,
        serviced_at: now,
        updated_at: now,
        created_at: now,
      }, true);
      notifyChange("oil_changes");
    }

    notifyChange("sales");
    notifyChange("sale_items");

    const receiptPayments = settledTenders
      .map((t) => ({
        account_name: accounts.find((a) => a.id === t.account_id)?.name ?? "Unassigned",
        amount: parseFloat(t.amount) || 0,
      }))
      .filter((p) => p.amount > 0);

    // Anything the server owns has to be in hand BEFORE the slip appears.
    // The order number is issued by the server's counter, and showing the
    // provisional code first means a counter who prints straight away puts a
    // number on a real bill that the books will never agree with. One round
    // trip is far cheaper than that. Shops with neither custom numbering nor
    // lab tests skip this entirely and the slip is instant, as before.
    let issuedNumber = receiptNumber;
    // The customer's khata balance before this bill is snapshotted by the
    // server when the push lands; it comes back with the order number.
    let issuedBalance: number | null = null;
    let labOrders: LabOrderDto[] = [];
    // ⚠️ BOUNDED. The till used to wait here until the server answered — three
    // full syncs and lookups with no time limit — and on a weak line a single
    // bill took 15 minutes (NIAZ OIL TRADING COMPANY SWAT). The bill is already
    // saved on this terminal; the server is only asked for its order number.
    // If the answer isn't back within a few seconds the slip opens as "Pending
    // sync" and the number drops in by itself as soon as the upload lands
    // (the background loop below).
    if (lineUsable()) {
      const fetchIssued = async () => {
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            if (attempt > 0) await new Promise((r) => setTimeout(r, 400 * attempt));
            // Upload only — the download that syncNow() adds is what was slow.
            await pushNow();
            const issued = await rpc<{ receipt_number: string | null; previous_balance?: number | null } | null>(
              "getSaleReceiptAction", saleId,
            );
            if (issued?.receipt_number) return issued;
          } catch {
            /* try again; the bill is already saved locally either way */
          }
          if (!lineUsable()) break;
        }
        return null;
      };
      const got = await withinDeadline(fetchIssued(), ORDER_NUMBER_WAIT_MS);
      if (got.done && got.value) {
        issuedNumber = got.value.receipt_number;
        issuedBalance = got.value.previous_balance ?? null;
      }
      if (hasLabTests && issuedNumber) {
        const lab = await withinDeadline(
          rpc<LabOrderDto[]>("listLabOrdersForSaleAction", saleId).catch(() => [] as LabOrderDto[]),
          LAB_TOKEN_WAIT_MS,
        );
        if (lab.done && lab.value.length > 0) { labOrders = lab.value; setLabTokens(labOrders); }
      }
      if (hasLabTests && labOrders.length === 0) {
        toast.info("Lab token will appear in the Lab screen once this sale syncs.");
      }
      if (!issuedNumber) {
        // Say so out loud rather than letting an unusable slip be printed.
        toast.info(
          "Slow connection — the bill is saved on this terminal and is uploading in the background. Its order number appears on the slip as soon as it lands.",
          { duration: 10000 },
        );
      }
    } else {
      toast.info(
        navigator.onLine
          ? "Slow connection — saved on this terminal. It uploads in the background and gets its order number then."
          : "Offline — this bill gets its order number when the terminal syncs.",
      );
      if (hasLabTests) toast.info("The lab token will be issued when this terminal syncs.");
    }

    setBusy(false);
    // The sheet has done its job — close it before the receipt appears, or
    // the slip opens behind it.
    setChargeOpen(false);
    setCompletedSale({
      ...saleRecord, items: itemRows, shop: currentShop, customer,
      receipt_number: issuedNumber,
      previous_balance: issuedBalance,
      payments: receiptPayments, balance_due: owed,
      oil_change: oilChangeRow,
      ...(labOrders.length > 0 ? { lab_orders: labOrders } : {}),
    });
    // The slip is on screen without a number. Keep trying quietly in the
    // background: the moment the server issues one, the open receipt picks it
    // up so the counter can print a correct bill without re-entering the sale.
    if (!issuedNumber) {
      void (async () => {
        // Keeps going for a good while — a weak line may take minutes to get
        // the bill up — and never blocks the counter, who is already ringing
        // up the next customer. Waits out a full outage without spinning.
        for (let i = 0; i < 40; i++) {
          await new Promise((r) => setTimeout(r, i < 10 ? 3000 : 15000));
          if (openReceiptIdRef.current !== saleId) return;
          if (!navigator.onLine) continue;
          try {
            await pushNow();
            const issued = await rpc<{ receipt_number: string | null; previous_balance?: number | null } | null>(
              "getSaleReceiptAction", saleId,
            );
            if (issued?.receipt_number) {
              setCompletedSale((prev) =>
                prev && prev.id === saleId
                  ? { ...prev, receipt_number: issued.receipt_number, previous_balance: issued.previous_balance ?? null }
                  : prev,
              );
              toast.success(`Order number ${issued.receipt_number} assigned — this bill can be printed now.`);
              return;
            }
          } catch {
            /* keep trying until the attempts run out */
          }
        }
      })();
    }

    setVehicle({ ...blankVehicle });
    setPickedVehicle(null);
    setKnownVehicle(null);
    setCart([]); setQtyDraft({}); setAmountDraft({}); setAmountPaid(""); setCustomer(null); setPatient(null); setDiscountValue(""); setTaxInput(null); setIsCredit(false);
    setNotes("");
    setDueDate("");
    setTableLabel("");
    setReturnOpen({}); setReturnDraft({});
    setSalesmanPick(undefined); setCommissionOverride(undefined); setDeliveryOrder(null); setQuotation(null); setVisit(null);
    if (heldId) {
      if (heldNotClosed) toast.warning(`"${heldLabel}" is still under Open bills — discard it there once this till is online.`, { duration: 10000 });
      setHeldId(null); setHeldLabel(""); refreshHeld();
    }
    setTendersTouched(false);
    setTenders((prev) => (prev.length > 0 ? [{ ...prev[0], amount: "" }] : prev));
    toast.success("Sale completed!");
    refresh();
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  /**
   * Empty the cart. The shortcut asks first — one key wiping a long order has
   * to be reversible — and the confirm dialog focuses Cancel, so a stray Enter
   * keeps the cart. The trash button clears at once, as it always has.
   */
  const clearCart = async (ask: boolean) => {
    if (cart.length === 0) return;
    if (ask) {
      const lines = cart.length;
      const ok = await confirm({
        title: "Clear the cart?",
        description: `This removes all ${lines} ${lines === 1 ? "item" : "items"} from the current sale.`,
        confirmLabel: "Clear cart",
      });
      if (!ok) return focusSoon(SEARCH);
    }
    setCart([]);
    // Stale typed quantities would otherwise resurface on the next line added.
    setQtyDraft({}); setAmountDraft({});
    setReturnOpen({}); setReturnDraft({});
    // Clearing the till while an open bill is on it only puts it down — the
    // bill stays saved under Open bills. Discarding it is done from that list.
    if (heldId) { setHeldId(null); setHeldLabel(""); }
    // The delivery order stays open on its page; what is rung up next isn't it.
    setDeliveryOrder(null); setQuotation(null); setVisit(null);
    focusSoon(SEARCH);
  };

  // ─── Returns inside the open bill ────────────────────────────────────────

  /**
   * Set how many of this line came back. Never more than was taken. Checked on
   * the way in rather than on blur: unlike quantity, there is no number on the
   * way to a valid one that is itself too big.
   */
  const setLineReturned = (key: string, n: number) => {
    setCart((prev) => prev.map((c) => {
      if (c.key !== key) return c;
      const back = Math.max(0, Math.min(n, c.quantity));
      return { ...c, returned: back > 0 ? back : undefined, amount: undefined };
    }));
  };
  const clearReturnDraft = (key: string) =>
    setReturnDraft((d) => {
      if (!(key in d)) return d;
      const next = { ...d };
      delete next[key];
      return next;
    });
  const openReturn = (key: string) => {
    setReturnOpen((r) => ({ ...r, [key]: true }));
    focusSoon(retSel(key));
  };

  // ─── Open bills (hold / reopen) ──────────────────────────────────────────

  const startHold = () => {
    if (cart.length === 0) return;
    setHoldName(
      heldLabel ||
      (toPatient ? patient?.name : customer?.name) ||
      (chosenType === "dine_in" && tableLabel.trim() ? `Table ${tableLabel.trim()}` : "") ||
      `Bill ${heldBills.length + 1}`,
    );
    setHoldOpen(true);
  };

  /** Park the till's bill and clear the till for the next customer. */
  const holdBill = async () => {
    const label = holdName.trim();
    if (!label || cart.length === 0 || holding) return;
    const snapshot: HeldCart = {
      v: 1,
      lines: cart,
      customer,
      patient,
      order_type: orderType,
      table_label: tableLabel,
      notes,
      discount_type: discountType,
      discount_value: discountValue,
      tax_rate: taxInput,
      vehicle,
      picked_vehicle: pickedVehicle,
      salesman_id: salesmanPick,
      commission_override: commissionOverride,
      delivery_order: deliveryOrder,
      quotation,
      visit,
    };
    setHolding(true);
    try {
      if (!lineUsable()) { toast.error("Holding a bill needs a connection — open bills are shared by every till."); return; }
      const res = await rpc<{ ok: boolean; id?: string; error?: string }>("saveHeldBillAction", {
        id: heldId,
        label,
        cart: snapshot as unknown as Record<string, unknown>,
        item_count: cart.length,
        total: round2Top(total),
      });
      if (!res.ok) { toast.error(res.error ?? "Could not hold the bill."); return; }
      toast.success(`Bill held as "${label}"`);
      setHoldOpen(false);
      setChargeOpen(false);
      setCart([]); setQtyDraft({}); setAmountDraft({}); setReturnOpen({}); setReturnDraft({});
      setCustomer(null); setPatient(null); setDiscountValue(""); setTaxInput(null); setNotes(""); setDueDate(""); setTableLabel("");
      setVehicle({ ...blankVehicle }); setPickedVehicle(null); setKnownVehicle(null);
      setTendersTouched(false);
      setTenders((prev) => (prev.length > 0 ? [{ ...prev[0], amount: "" }] : prev));
      setHeldId(null); setHeldLabel("");
      setSalesmanPick(undefined); setCommissionOverride(undefined); setDeliveryOrder(null); setQuotation(null); setVisit(null);
      refreshHeld();
      focusSoon(SEARCH);
    } finally {
      setHolding(false);
    }
  };

  /** Bring an open bill back onto the till. */
  const openHeldBill = async (id: string) => {
    if (cart.length > 0 && id !== heldId) {
      toast.error("Hold or clear the bill on the till first.");
      return;
    }
    const bill = await rpc<(HeldBillSummary & { cart: unknown }) | null>("getHeldBillAction", id).catch(() => null);
    if (!bill) {
      toast.error("That bill is no longer open — it was closed or discarded on another till.");
      refreshHeld();
      return;
    }
    const c = bill.cart as Partial<HeldCart>;
    // Stock may have moved since the bill was held; take today's figure.
    const lines = (c.lines ?? []).map((l) => {
      const p = products.find((x) => x.id === l.product_id);
      const v = l.variant_id ? p?.variants?.find((x) => x.id === l.variant_id) : null;
      const stock = v ? Number(v.stock) || 0 : p ? Number(p.stock) || 0 : l.stock;
      // An item on a procedure's list: today's shelf too, wherever we know it.
      const uses = l.uses?.map((u) => {
        const now = products.flatMap((x) => (x.id === u.product_id ? [{ stock: Number(x.stock) || 0 }] : (x.uses ?? []).filter((y) => y.product_id === u.product_id)))[0];
        return now ? { ...u, stock: now.stock } : u;
      });
      return { ...l, stock, ...(uses ? { uses } : {}) };
    });
    setCart(lines);
    setQtyDraft({}); setAmountDraft({}); setReturnDraft({});
    setReturnOpen(Object.fromEntries(lines.filter((l) => l.returned).map((l) => [l.key, true])));
    setCustomer(c.customer ?? null);
    setPatient(c.patient ?? null);
    if (c.order_type !== undefined) setOrderType(c.order_type);
    setTableLabel(c.table_label ?? "");
    setNotes(c.notes ?? "");
    setDiscountType(c.discount_type ?? "amount");
    setDiscountValue(c.discount_value ?? "");
    setTaxInput(c.tax_rate ?? null);
    setVehicle(c.vehicle ?? { ...blankVehicle });
    setPickedVehicle(c.picked_vehicle ?? null);
    setKnownVehicle(null);
    setTendersTouched(false);
    setSalesmanPick(c.salesman_id);
    setCommissionOverride(c.commission_override);
    setDeliveryOrder(c.delivery_order ?? null);
    setQuotation(c.quotation ?? null);
    setVisit(c.visit ?? null);
    setHeldId(bill.id);
    setHeldLabel(bill.label);
    setOpenBillsOpen(false);
    focusSoon(SEARCH);
  };

  /** "Convert to bill" on a delivery order, or "Make the bill" on a quotation: fill the till from it. */
  const openDocument = async (kind: "delivery" | "quote", id: string) => {
    const quote = kind === "quote" ? await rpc<QuotationDto | null>("getQuotationAction", id).catch(() => null) : null;
    const o = quote ? { ...quote, salesman_id: null } : kind === "delivery" ? await rpc<DeliveryOrderRowDto | null>("getDeliveryOrderAction", id).catch(() => null) : null;
    if (!o) return toast.error(`Could not open the ${kind === "quote" ? "quotation" : "delivery order"}. Check the connection.`);
    if (o.status !== "open") return toast.error(`${o.number} is already ${o.status}`);
    const missing: string[] = [];
    const short: string[] = [];
    const byMetre = tillTypes.some((x) => x.key === WHOLESALE_TILL) ? WHOLESALE_TILL : null;
    const lines = o.items.flatMap((i): CartItem[] => {
      const p = products.find((x) => x.id === i.product_id);
      const v = i.variant_id ? p?.variants?.find((x) => x.id === i.variant_id) : null;
      if (!p || (i.variant_id && !v)) { missing.push(i.product_name); return []; }
      const factor = i.unit_factor ?? 1;
      const stock = Number(v ? v.stock : p.stock) || 0;
      if (!p.is_service && i.quantity * factor > stock) short.push(i.product_name);
      const src = (v ?? p) as { imei1?: string | null; imei2?: string | null };
      return [{
        key: v?.id ?? p.id,
        product_id: p.id,
        variant_id: v?.id ?? null,
        product_name: i.product_name,
        // As agreed on the order, not today's price.
        unit_price: i.unit_price,
        quantity: i.quantity,
        stock,
        imei1: imeiOnProduct ? (src.imei1 ?? undefined) : undefined,
        imei2: imeiOnProduct ? (src.imei2 ?? undefined) : undefined,
        is_service: p.is_service,
        is_lab_test: isLabTest(p),
        ...(p.is_procedure ? { is_procedure: true, uses: p.uses ?? [] } : {}),
        tracks_imei: p.tracks_imei !== false,
        base_unit: p.unit ?? null,
        units: p.units ?? [],
        unit_label: factor !== 1 ? i.unit : null,
        unit_factor: factor,
        base_price: i.unit_price / factor,
        price_fixed: true,
        list_price: (v ? v.list_price : p.list_price) ?? null,
        // Agreed in metres, so it is billed at the wholesale till.
        ...(factor === 1 && clothKindFor(currentShop, byMetre, p) ? { cloth: "wholesale" as const, units: [], piece: { pieces: "", detail: "", meters: String(i.quantity) } } : {}),
      }];
    });
    if (lines.some((l) => l.cloth)) setOrderType(byMetre);
    setCart(lines);
    if (o.customer_id) setCustomer({ id: o.customer_id, name: o.customer_name ?? "Customer", phone: o.customer_phone });
    setNotes([o.number, o.customer_id ? null : [o.customer_name, o.customer_phone].filter(Boolean).join(" "), o.notes].filter(Boolean).join(" · ").slice(0, 500));
    if (o.salesman_id) { setSalesmanPick(o.salesman_id); setCommissionOverride(undefined); }
    if (quote) {
      setQuotation({ id: o.id, number: o.number });
      if (quote.discount > 0) { setDiscountType("amount"); setDiscountValue(String(quote.discount)); }
    } else setDeliveryOrder({ id: o.id, number: o.number });
    if (missing.length) toast.error(`No longer sold, so left off the bill: ${missing.join(", ")}`, { duration: 10000 });
    if (short.length) {
      const text = `Not enough stock for: ${short.join(", ")}`;
      if (allowNegativeStock) toast.warning(text);
      else toast.error(`${text}. Lower the quantity before charging.`, { duration: 10000 });
    }
    focusSoon(SEARCH);
  };
  /**
   * Put a doctor's order on the till. What is ticked joins whatever is already
   * there, so a shampoo picked up on the way goes on the same bill.
   */
  const loadDoctorOrder = (o: CounterOrderDto, picks: OrderPick[]) => {
    if (visit && visit.id !== o.id) return void toast.error(`Order ${visit.number} is on the till. Charge, hold or clear it first.`);
    if (patient && patient.id !== o.patient.id && cart.length > 0) return void toast.error(`The bill on the till is for ${patient.name}. Charge, hold or clear it first.`);
    const again = visit?.id === o.id;
    const missing: string[] = [];
    const lines = picks.flatMap(({ item: i, quantity }): CartItem[] => {
      const p = products.find((x) => x.id === i.product_id);
      const v = i.variant_id ? p?.variants?.find((x) => x.id === i.variant_id) : null;
      if (!p || (i.variant_id && !v)) { missing.push(i.name); return []; }
      const price = v ? Number(v.price_override ?? p.price) : Number(p.price);
      return [{
        key: v?.id ?? p.id,
        product_id: p.id,
        variant_id: v?.id ?? null,
        product_name: v ? `${p.name} — ${v.name}` : p.name,
        unit_price: price,
        quantity,
        stock: Number(v ? v.stock : p.stock) || 0,
        is_service: p.is_service,
        is_lab_test: isLabTest(p),
        ...(p.is_procedure ? { is_procedure: true, uses: p.uses ?? [] } : {}),
        tracks_imei: p.tracks_imei !== false,
        base_unit: p.unit ?? null,
        units: p.units ?? [],
        unit_label: null,
        unit_factor: 1,
        base_price: price,
        list_price: (v ? v.list_price : p.list_price) ?? null,
      }];
    });
    if (missing.length) toast.error(`Not sold at this till, so left off the bill: ${missing.join(", ")}`, { duration: 10000 });
    if (!lines.length) return;
    setCart((prev) => {
      const out = [...prev];
      for (const l of lines) {
        const at = out.findIndex((c) => c.key === l.key);
        if (at < 0) out.push(l);
        // Opened a second time, the order's figure replaces its line instead of doubling it.
        else out[at] = { ...out[at], amount: undefined, quantity: again ? l.quantity / out[at].unit_factor : out[at].quantity + l.quantity / out[at].unit_factor };
      }
      return out;
    });
    setQtyDraft({}); setAmountDraft({});
    setPatient({ id: o.patient.id, name: o.patient.name, phone: o.patient.phone, age: o.patient.age, gender: o.patient.gender });
    setVisit({ id: o.id, number: o.number, patient_id: o.patient.id });
    setOrdersFor(null);
    focusSoon(SEARCH);
  };
  /** Another patient on the bill means it is no longer for the order. */
  const choosePatient = (p: PatientLite | null) => {
    setPatient(p);
    if (visit && p?.id !== visit.patient_id) {
      setVisit(null);
      toast.info(`This bill is no longer for order ${visit.number}.`);
    }
  };
  // Every line taken off again: the next bill isn't for that order or patient.
  const tillEmpty = cart.length === 0;
  useEffect(() => {
    if (!tillEmpty || !visit) return;
    setVisit(null);
    setPatient(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only as the till empties
  }, [tillEmpty]);
  // ⚠️ HashRouter: the query lives in the router, not in window.location.search.
  const [searchParams, setSearchParams] = useSearchParams();
  const fromDo = searchParams.get("from_do");
  const fromQuote = searchParams.get("from_quote");
  const productsReady = products.length > 0;
  // "Bill at the till" on a consultation: open that order over the till.
  const fromVisit = searchParams.get("order");
  // "New test" on the Lab page opens the till on its tests.
  const tabAsked = searchParams.get("tab");
  useEffect(() => {
    if (tabAsked !== "lab") return;
    setSearchParams((p) => { p.delete("tab"); return p; }, { replace: true });
    setPosTab("lab");
    setPickedKind("lab");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per arrival
  }, [tabAsked]);
  useEffect(() => {
    if (!fromVisit || !productsReady) return;
    setSearchParams((p) => { p.delete("order"); return p; }, { replace: true });
    setOrdersFor(fromVisit);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the till first has its products
  }, [fromVisit, productsReady]);
  useEffect(() => {
    const id = fromQuote ?? fromDo;
    if (!id || !productsReady) return;
    setSearchParams((p) => { p.delete("from_do"); p.delete("from_quote"); return p; }, { replace: true });
    void openDocument(fromQuote ? "quote" : "delivery", id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the till first has its products
  }, [fromDo, fromQuote, productsReady]);

  const discardHeldBill = async (b: HeldBillSummary) => {
    const ok = await confirm({
      title: `Discard "${b.label}"?`,
      description: "The open bill is deleted without being rung up. Nothing was sold from it, so stock and money are untouched.",
      confirmLabel: "Discard bill",
    });
    if (!ok) return;
    const res = await rpc<{ ok: boolean; error?: string }>("deleteHeldBillAction", b.id).catch(() => ({ ok: false, error: "Can't reach the server — try again when online." }));
    if (!res.ok) return toast.error(res.error ?? "Could not discard the bill.");
    if (b.id === heldId) { setHeldId(null); setHeldLabel(""); }
    toast.success(`Discarded "${b.label}"`);
    refreshHeld();
  };

  /**
   * The hand-held scanner (hooks/useBarcodeWedge): a scan adds its product
   * wherever the focus happens to be — the search, a quantity or price box,
   * a button, or nothing at all. Its characters may already have changed the
   * focused line (a quantity box takes them as a number), so the cart and the
   * in-flight drafts are put back to how they were when the run began before
   * the product is added. Focus then returns to the search, NOT the new
   * line's quantity: the next thing a scanning cashier does is scan again.
   */
  const scanSnap = useRef<{ cart: CartItem[]; qty: Record<string, string>; amount: Record<string, string>; ret: Record<string, string> } | null>(null);
  useBarcodeWedge({
    enabled: !chargeOpen && !completedSale && !variantPicker && !scannerOpen && !usesFor && ordersFor === null,
    onRunStart: () => {
      scanSnap.current = { cart, qty: qtyDraft, amount: amountDraft, ret: returnDraft };
    },
    onScan: (code) => {
      const snap = scanSnap.current;
      scanSnap.current = null;
      if (snap) {
        setCart(snap.cart);
        setQtyDraft(snap.qty);
        setAmountDraft(snap.amount);
        setReturnDraft(snap.ret);
      }
      const hit = findByCode(code);
      handleScanned(code);
      // A product with variants opens its picker, which takes the focus itself.
      // Wholesale cloth can't be sold by scanning alone: on to its boxes.
      if (hit && !(!hit.v && (hit.p.variants?.length ?? 0) > 0) && clothKind(hit.p) === "wholesale") focusSoon(qtySel(hit.v?.id ?? hit.p.id), true, SEARCH);
      else if (!(hit && !hit.v && (hit.p.variants?.length ?? 0) > 0)) focusSoon(SEARCH);
    },
  });

  /**
   * Ctrl/Cmd+Enter: opens checkout from the till, places the order from inside
   * it. Ignored while the slip, a variant picker or the scanner is up, so it
   * can never fire a sale behind a dialog. Re-subscribed each render so it
   * always sees the current cart and totals.
   */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const hit = matchPosShortcut(e);
      if (hit === "clearCart") {
        // The till panel only: never from inside checkout, the slip or a picker.
        if (chargeOpen || completedSale || variantPicker || scannerOpen || cart.length === 0) return;
        if ((e.target as HTMLElement | null)?.closest?.("[role='dialog']")) return;
        e.preventDefault();
        void clearCart(true);
        return;
      }
      if (hit !== "checkout") return;
      if (completedSale || variantPicker || scannerOpen) return;
      // ⚠️ Not from inside a dropdown or a nested dialog. A search list takes
      // Enter to pick its highlighted item, and the sale would be placed before
      // that choice reached it — billing whoever was selected a moment before.
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("[cmdk-root], [role='listbox']")) return;
      const dialog = target?.closest?.("[role='dialog']");
      if (dialog && dialog !== chargeRef.current) return;
      e.preventDefault();
      // On-screen checkout has nothing to open: the shortcut places the order.
      if (chargeOpen || inline) void completeSale();
      else openCharge();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Add new → Sale: this is the sale screen, so just put the cursor in search.
  useAddNew({ sale: () => focusSoon(SEARCH) });

  const variantOptions: VariantOption[] = useMemo(() => {
    if (!variantPicker) return [];
    return (variantPicker.variants ?? []).map((v) => ({
      id: v.id, name: v.name, sku: v.sku, barcode: v.barcode,
      // At a cloth shop's retail till every price shown is a suit's.
      price_override: clothKind(variantPicker) === "retail" && v.price_override != null ? variantSuitPriceOf(variantPicker, v.price_override, clothSettings) : v.price_override,
      stock: Number(v.stock),
      imei1: v.imei1, imei2: v.imei2,
      expiry_date: v.expiry_date, batch_no: v.batch_no,
      // Kept apart from the product? Say where; otherwise the card already did.
      location: v.location ?? null,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clothKind reads the shop and the till below
  }, [variantPicker, currentShop, chosenType, clothSettings]);


  // ─── The pieces of the till, shared by both checkout layouts ─────────────
  // Rendered inline below, or inside the pop-up — the same fields, the same
  // Enter chain (lib/checkout-keys), only where they sit differs.

  // An item that left the list (a refresh, a sale elsewhere) can't be added.
  const arrowPick = arrows.highlighted ? filtered.find((p) => p.id === arrows.highlighted) ?? null : null;

  const searchBar = (
    <>
        {clothShop && <TillTabs tills={tillTypes} value={chosenType} onChange={(k) => void switchTill(k)} />}
        {kinds.length > 1 && (
          <div className="inline-flex max-w-full overflow-x-auto rounded-lg border bg-muted/40 p-1 mb-3 self-start" role="tablist" aria-label="What to sell">
            {kinds.map((k) => (
              <button
                key={k} type="button" role="tab" aria-selected={kind === k}
                onClick={() => { setPickedKind(k); setSearch(""); arrows.clear(); }}
                className={`shrink-0 px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${kind === k ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
              >
                {TILL_KIND_LABEL[k]}
              </button>
            ))}
          </div>
        )}
        {labEnabled && !services && (
          <div className="inline-flex rounded-lg border bg-muted/40 p-1 mb-3 self-start">
            <button type="button" onClick={() => setPosTab("products")}
              className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${posTab === "products" ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              Products
            </button>
            <button type="button" onClick={() => setPosTab("lab")}
              className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors inline-flex items-center gap-1.5 ${posTab === "lab" ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              <FlaskConical className="size-3.5" /> Lab Tests
            </button>
          </div>
        )}
        <div className="flex gap-2 mb-1">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              autoFocus data-pos="search" placeholder={t("pos.searchProducts")} value={search}
              onChange={(e) => { setSearch(e.target.value); arrows.clear(); }}
              onBlur={arrows.clear}
              onKeyDown={(e) => {
                if (arrows.onArrow(e)) return;
                // Only a plain Enter adds: Ctrl/Cmd+Enter is the checkout
                // shortcut and must not also drop a product into the cart.
                if (isPlainEnter(e.nativeEvent)) {
                  // Try barcode-style match across products + variants first
                  const code = search.trim();
                  // Straight to the new line's quantity, so the counter can
                  // type how many without touching the mouse. A product with
                  // variants opens its picker instead, which lands there itself.
                  const addAndFocus = (p: Parameters<typeof handleProductClick>[0]) => {
                    handleProductClick(p);
                    setSearch("");
                    if (!(p.variants && p.variants.length > 0)) focusSoon(qtySel(p.id));
                  };
                  // Picked with the arrow keys: that one, whatever is typed.
                  if (arrowPick) {
                    e.preventDefault();
                    arrows.clear();
                    addAndFocus(arrowPick);
                    return;
                  }
                  if (code) {
                    const hit = findByCode(code);
                    if (hit?.v) { pushToCart(hit.p, hit.v); setSearch(""); focusSoon(qtySel(hit.v.id)); return; }
                    if (hit) { addAndFocus(hit.p); return; }
                  }
                  // Nothing typed: the products are in — on to the customer.
                  // (It used to drop the first product in the list into the
                  // cart, which nobody ever meant.)
                  if (!code) {
                    e.preventDefault();
                    if (inline) {
                      const first = chargeRef.current ? stepsIn(chargeRef.current)[0] : null;
                      if (first) focusStep(first);
                    } else {
                      openCharge();
                    }
                    return;
                  }
                  if (filtered[0]) addAndFocus(filtered[0]);
                  // No such product, but it reads like an order number: find the order.
                  else if (services?.consultations && /\d/.test(code)) { setOrdersFor(code); setSearch(""); }
                }
              }}
              className="ps-9 h-12 text-base"
            />
          </div>
          {services?.consultations && (
            <Button variant="outline" size="lg" onClick={() => setOrdersFor("")} title="What the doctor ordered, by order number or patient">
              <NotebookPen className="size-5 sm:me-2" /> <span className="hidden sm:inline">Doctor&apos;s orders</span>
            </Button>
          )}
          <Button variant="outline" size="lg" onClick={() => setScannerOpen(true)} aria-label={t("pos.scanBarcode")}>
            <ScanBarcode className="size-5" />
          </Button>
          <Button variant="ghost" size="icon" className="h-12 w-12 shrink-0" onClick={refresh} title="Sync products">
            <RefreshCw className="size-4" />
          </Button>
        </div>
        <p className="mb-3 px-1 text-[11px] text-muted-foreground">
          {inline ? "↑ ↓" : "← ↑ ↓ →"} to pick a product, Enter to add it · Enter on an empty search → {inline ? "customer" : "checkout"}
        </p>

        {/* Online / offline status bar */}
        {!isOnline && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
            <WifiOff className="size-4 shrink-0" />
            <span>Offline — showing cached products. Sales will sync when back online.</span>
          </div>
        )}
        {isOnline && weakLine && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
            <WifiOff className="size-4 shrink-0" />
            <span>Slow connection — bills are saved on this terminal and upload in the background. Keep selling.</span>
          </div>
        )}
        {isOnline && !weakLine && lastSynced && (
          <div className="text-[11px] text-muted-foreground px-1">
            Last synced: {fmtTime(lastSynced)}
          </div>
        )}
    </>
  );

  // A hospital's item can exist and still not be offered here; say so.
  const noResults = (
    <OffTillNotice items={offTill} search={search} empty={t("common.noResults")} onSell={posPerms.can("products", "edit") ? sellAtTill : null} />
  );

  const productGrid = (
        <div ref={arrows.listRef} className="md:flex-1 md:overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            noResults
          ) : (
            <div className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
              {/* As many cards across as fit at a readable width, so a long
                  name wraps inside its card instead of running out of it. */}
              {filtered.map((p) => {
                const hasVariants = (p.variants?.length ?? 0) > 0;
                const totalStock = hasVariants
                  ? p.variants!.reduce((s, v) => s + Number(v.stock), 0)
                  : Number(p.stock);
                return (
                  <button
                    key={p.id}
                    data-pos-product={p.id}
                    onClick={() => handleProductClick(p)}
                    disabled={!p.is_service && totalStock <= 0 && !allowNegativeStock}
                    className={`text-start p-3 rounded-xl border bg-card hover:border-primary hover:shadow-card transition-all disabled:opacity-40 disabled:cursor-not-allowed group relative overflow-hidden w-full min-w-0 ${arrowPick?.id === p.id ? "border-primary shadow-card outline outline-2 -outline-offset-2 outline-primary" : ""}`}
                  >
                    {/* A photo or colour to spot it by; cards with neither stay as they were. */}
                    {lookOn && (p.image_url || normalizeColor(p.color)) && (
                      <ProductThumb
                        name={p.name}
                        imageUrl={p.image_url}
                        color={p.color}
                        // block + max-w-none: Tailwind caps every <img> at max-width 100%,
                        // which kept a photo from bleeding to the card's right edge. The
                        // card (overflow-hidden) rounds the top corners.
                        className="block max-w-none w-[calc(100%+1.5rem)] h-20 -mx-3 -mt-3 mb-2"
                        rounded="rounded-none"
                        textClassName="text-xl"
                      />
                    )}
                    {hasVariants && (
                      <span className="absolute top-2 end-2 inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary text-[10px] font-medium px-1.5 py-0.5">
                        <Layers className="size-3" />{p.variants!.length}
                      </span>
                    )}
                    <div className={cn("font-semibold text-sm leading-snug [overflow-wrap:anywhere] group-hover:text-primary mb-2", hasVariants && "pe-8")}>{p.name}{p.is_deal && <span className="ms-1.5 align-middle text-[10px] uppercase rounded px-1 py-0.5 bg-primary/10 text-primary font-semibold">Deal</span>}</div>
                    <div className={cn("font-bold break-words", formatMoney(p.price, cur).length > 12 ? "text-sm" : "text-base")}>{formatMoney(cardPrice(p), cur)}{cardUnit(p)}</div>
                    {p.list_price != null && clothKind(p) !== "retail" && (
                      <div className="text-xs text-muted-foreground tabular-nums">
                        <s>{formatMoney(p.list_price, cur)}</s>{" "}
                        <span className="text-success font-semibold">{offLabel(offPercent(p.list_price, p.price), false)}</span>
                      </div>
                    )}
                    {/* Lab tests have nothing to stock — showing a count (often
                        negative from older sales) only confuses the counter. */}
                    {!isLabTest(p) && (
                      <div
                        className={`text-xs mt-0.5 ${
                          !p.is_service && totalStock <= 0 ? "text-amber-600 font-medium" : "text-muted-foreground"
                        }`}
                      >
                        {p.is_service ? (cafeShop ? "Made fresh" : "Service") : `${t("common.stock")}: ${formatQty(totalStock)}`}
                      </div>
                    )}
                    {/* Only present when the shop has switched it on. */}
                    {costByProduct.get(p.id) != null && (
                      <div className="text-[10px] text-muted-foreground mt-0.5">
                        {costLabel} {formatMoney(costByProduct.get(p.id) as number, cur)}
                      </div>
                    )}
                    {imeiOnProduct && !hasVariants && (p.imei1 || p.imei2) && (
                      <div className="text-[10px] font-mono text-muted-foreground mt-0.5 [overflow-wrap:anywhere]">IMEI {imeiTail(p.imei1 || p.imei2)}</div>
                    )}
                    {p.shelf_location && (
                      <div className="text-[10px] text-muted-foreground mt-0.5 [overflow-wrap:anywhere]">📍 {p.shelf_location}</div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
  );

  /** On-screen checkout: rows, so a long catalogue reads like a price list. */
  const productList = (
        <div ref={arrows.listRef} className="md:flex-1 md:overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            noResults
          ) : (
            <Card className="overflow-hidden divide-y">
              {filtered.map((p, i) => {
                const hasVariants = (p.variants?.length ?? 0) > 0;
                const totalStock = hasVariants
                  ? p.variants!.reduce((s, v) => s + Number(v.stock), 0)
                  : Number(p.stock);
                const st = expiryStatus(p.expiry_date);
                // Enter in the search box adds the arrow-key pick, else the first
                // match — show which.
                const next = arrowPick ? p.id === arrowPick.id : !!search && i === 0;
                return (
                  <button
                    key={p.id}
                    data-pos-product={p.id}
                    onClick={() => handleProductClick(p)}
                    disabled={!p.is_service && totalStock <= 0 && !allowNegativeStock}
                    className={`w-full text-start block px-3 py-2 hover:bg-primary/5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed group ${next ? "bg-primary/10" : ""} ${arrowPick?.id === p.id ? "outline outline-2 -outline-offset-2 outline-primary" : ""}`}
                  >
                    {/* Name gets the whole width; price and stock sit under it,
                        so the column can stay narrow and the bill gets the room. */}
                    <div className="flex items-start gap-1.5">
                      {lookOn && <ProductThumb name={p.name} imageUrl={p.image_url} color={p.color} className="size-8" />}
                      <span className="font-medium text-sm leading-snug line-clamp-3 break-words flex-1 min-w-0 group-hover:text-primary">{p.name}{p.is_deal && <span className="ms-1.5 align-middle text-[10px] uppercase rounded px-1 py-0.5 bg-primary/10 text-primary font-semibold">Deal</span>}</span>
                      {hasVariants && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary/10 text-primary text-[10px] font-medium px-1.5 py-0.5">
                          <Layers className="size-3" />{p.variants!.length}
                        </span>
                      )}
                      {next && (
                        <kbd className="shrink-0 rounded border px-1 text-[10px] text-muted-foreground">Enter</kbd>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-[11px] text-muted-foreground">
                      <span className="text-sm font-semibold tabular-nums text-foreground">{formatMoney(cardPrice(p), cur)}{cardUnit(p)}</span>
                      {p.list_price != null && clothKind(p) !== "retail" && (
                        <span className="tabular-nums">
                          <s>{formatMoney(p.list_price, cur)}</s>{" "}
                          <span className="text-success font-semibold">{offLabel(offPercent(p.list_price, p.price), false)}</span>
                        </span>
                      )}
                      {!isLabTest(p) && (
                        <span className={`tabular-nums ${!p.is_service && totalStock <= 0 ? "text-amber-600 font-medium" : ""}`}>
                          {p.is_service ? (cafeShop ? "Made fresh" : "Service") : `${formatQty(totalStock)}${p.unit ? ` ${p.unit}` : ""} in stock`}
                        </span>
                      )}
                      {p.shelf_location && <span>📍 {p.shelf_location}</span>}
                      {st && (
                        <span className={`font-medium ${st === "expired" ? "text-destructive" : "text-amber-600"}`}>
                          {st === "expired" ? "EXPIRED" : "Expires soon"} · {fmtDate(p.expiry_date)}
                        </span>
                      )}
                      {imeiOnProduct && !hasVariants && (p.imei1 || p.imei2) && <span className="font-mono">IMEI {imeiTail(p.imei1 || p.imei2)}</span>}
                      {costByProduct.get(p.id) != null && <span>{costLabel} {formatMoney(costByProduct.get(p.id) as number, cur)}</span>}
                    </div>
                  </button>
                );
              })}
            </Card>
          )}
        </div>
  );

  const cartLines = (
    <>
          {cart.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm text-muted-foreground p-8 text-center">
              {t("pos.cartEmpty")}
            </div>
          ) : (
            <ul className="space-y-1">
              {cart.map((c) => (
                <li key={c.key} className="p-3 rounded-lg hover:bg-muted/40 group">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 flex items-center gap-2">
                      {lookOn && (() => {
                        const prod = productById.get(c.product_id);
                        return prod ? <ProductThumb name={prod.name} imageUrl={prod.image_url} color={prod.color} className="size-6" rounded="rounded" textClassName="text-[9px]" /> : null;
                      })()}
                      <div className="min-w-0">
                        <div className="font-medium text-sm truncate">{c.product_name}</div>
                        {(() => {
                          const orig = c.list_price != null ? c.list_price * c.unit_factor : null;
                          const pct = orig != null ? offPercent(orig, c.unit_price) : null;
                          return pct != null && orig != null ? (
                            <div className="text-[11px] text-muted-foreground tabular-nums">
                              <s>{formatMoney(orig, cur)}</s> <span className="text-success font-semibold">{offLabel(pct, false)}</span>
                            </div>
                          ) : null;
                        })()}
                        {wholesale && (() => {
                          const last = pricing?.last[c.variant_id ?? c.product_id];
                          const lastPrice = last ? Math.round(last.price * c.unit_factor * 100) / 100 : null;
                          return (
                            <div className="text-[11px] text-muted-foreground tabular-nums flex flex-wrap gap-x-2">
                              {c.price_source && <span className="text-primary">{c.price_source === "customer" ? "Their own price" : "Wholesale price"}</span>}
                              {last && lastPrice !== null && (
                                <button type="button" className="hover:underline" title="Use this price"
                                  onClick={() => setCart((prev) => prev.map((x) => (x.key === c.key ? { ...x, unit_price: lastPrice, amount: undefined, price_fixed: true } : x)))}>
                                  Last paid {formatMoney(lastPrice, cur)} on {fmtDate(last.at)}
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                    {/* The line's amount, editable: type what the customer wants to
                        spend for this quantity and the price per item is worked out. */}
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      title={amountSetsQuantity(c.unit_label ?? c.base_unit)
                        ? "Amount — type what the customer is paying and the quantity is worked out at this price"
                        : "Amount — type what the customer is paying for this quantity and the price per item is worked out"}
                      aria-label={`Amount for ${c.product_name}`}
                      value={amountDraft[c.key] ?? String(lineAmountOf(c))}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setAmountDraft((d) => ({ ...d, [c.key]: raw }));
                        clearQtyDraft(c.key);
                        const n = parseFloat(raw);
                        if (Number.isFinite(n) && n > 0) setLineAmount(c.key, n);
                      }}
                      onBlur={() => { clearAmountDraft(c.key); commitQuantity(c.key); }}
                      onFocus={(e) => e.currentTarget.select()}
                      data-pos-amount={c.key}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter" || e.ctrlKey || e.metaKey) return;
                        e.preventDefault();
                        clearAmountDraft(c.key);
                        commitQuantity(c.key);
                        focusSoon(SEARCH);
                      }}
                      className="h-7 w-24 text-end font-semibold tabular-nums px-2"
                    />
                  </div>
                  {c.cloth && (
                    <ClothLineFields
                      line={c} settings={clothSettings} allowNegative={allowNegativeStock}
                      onChange={(patch) => setCart((prev) => prev.map((x) => (x.key === c.key ? { ...x, ...patch } : x)))}
                      onDone={() => focusSoon(SEARCH)}
                      onRemove={() => removeItem(c.key)}
                    />
                  )}
                  {!c.cloth && <div className="flex items-center gap-1 mt-2">
                    <Button aria-label="One less" size="icon" variant="outline" className="size-7" onClick={() => updateQty(c.key, -1)}><Minus className="size-3" /></Button>
                    {/* Typed as well as stepped: oil goes out in 3.7 litres,
                        which is a lot of clicking on a + button. */}
                    <Input
                      type="number"
                      step="any"
                      min="0"
                      inputMode="decimal"
                      aria-label={`Quantity of ${c.product_name}`}
                      value={qtyDraft[c.key] ?? formatQty(c.quantity)}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setQtyDraft((d) => ({ ...d, [c.key]: raw }));
                        const n = parseFloat(raw);
                        if (Number.isFinite(n) && n > 0) setLineQuantity(c.key, n);
                      }}
                      onBlur={() => commitQuantity(c.key)}
                      onFocus={(e) => e.currentTarget.select()}
                      data-pos-qty={c.key}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter" || e.ctrlKey || e.metaKey) return;
                        e.preventDefault();
                        commitQuantity(c.key);
                        // If running out of stock removed the line, there's no
                        // price box to reach — fall back to the search.
                        focusSoon(priceSel(c.key), true, SEARCH);
                      }}
                      className="h-7 w-16 text-center text-sm px-1 tabular-nums"
                    />
                    <Button aria-label="One more" size="icon" variant="outline" className="size-7" onClick={() => updateQty(c.key, 1)}><Plus className="size-3" /></Button>
                    {(c.units?.length ?? 0) > 0 ? (
                      <Select
                        value={c.unit_label ? (c.units!.find((u) => u.name === c.unit_label)?.id ?? "__base") : "__base"}
                        onValueChange={(v) => setLineUnit(c.key, v)}
                      >
                        <SelectTrigger className="h-7 w-24 text-xs px-2"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__base">{c.base_unit || "pcs"}</SelectItem>
                          {c.units!.map((u) => (
                            <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      c.base_unit && !c.is_service && (
                        <span className="text-[11px] text-muted-foreground">{c.base_unit}</span>
                      )
                    )}
                    <div className="ms-auto flex items-center gap-1">
                      <span className="text-[10px] text-muted-foreground">{t("pos.price") ?? "Price"}</span>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        inputMode="decimal"
                        value={c.unit_price}
                        onFocus={(e) => e.currentTarget.select()}
                        data-pos-price={c.key}
                        aria-label={`Price of ${c.product_name}`}
                        onKeyDown={(e) => {
                          if (e.key !== "Enter" || e.ctrlKey || e.metaKey) return;
                          e.preventDefault();
                          focusSoon(SEARCH);
                        }}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          setCart((prev) => prev.map((x) => x.key === c.key ? { ...x, unit_price: isNaN(v) ? 0 : v, amount: undefined, price_fixed: true } : x));
                        }}
                        className="h-7 w-20 text-xs px-2 tabular-nums"
                      />
                    </div>
                    <Button
                      size="icon" variant="ghost"
                      className={`size-7 ${c.returned ? "text-amber-600" : ""}`}
                      onClick={() => openReturn(c.key)}
                      title="Customer handed some back"
                      aria-label={`Return some ${c.product_name}`}
                    >
                      <Undo2 className="size-3" />
                    </Button>
                    <Button aria-label="Remove item" size="icon" variant="ghost" className="size-7" onClick={() => removeItem(c.key)}><X className="size-3" /></Button>
                  </div>}
                  {(returnOpen[c.key] || (c.returned ?? 0) > 0) && (
                    // Handed back before the bill is closed: the line keeps what
                    // was taken, and only the rest leaves stock and is charged.
                    <div className="mt-2 flex items-center gap-2 rounded-md border border-amber-300/70 bg-amber-50 dark:bg-amber-950/30 px-2 py-1.5">
                      <Undo2 className="size-3.5 text-amber-700 shrink-0" />
                      <span className="text-xs text-amber-800 dark:text-amber-300">Returned</span>
                      <Input
                        type="number" step="any" min="0" inputMode="decimal"
                        aria-label={`Returned ${c.product_name}`}
                        data-pos-return={c.key}
                        value={returnDraft[c.key] ?? (c.returned ? formatQty(c.returned) : "")}
                        placeholder="0"
                        onChange={(e) => {
                          const raw = e.target.value;
                          setReturnDraft((d) => ({ ...d, [c.key]: raw }));
                          const n = parseFloat(raw);
                          setLineReturned(c.key, Number.isFinite(n) ? n : 0);
                        }}
                        onFocus={(e) => e.currentTarget.select()}
                        onBlur={() => {
                          clearReturnDraft(c.key);
                          if (!c.returned) setReturnOpen((r) => ({ ...r, [c.key]: false }));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") { setLineReturned(c.key, 0); focusSoon(SEARCH); return; }
                          if (e.key !== "Enter" || e.ctrlKey || e.metaKey) return;
                          e.preventDefault();
                          focusSoon(SEARCH);
                        }}
                        className="h-7 w-16 text-center text-sm px-1 tabular-nums bg-background"
                      />
                      <span className="text-[11px] text-muted-foreground">of {formatQty(c.quantity)} taken</span>
                      <span className="ms-auto text-xs font-medium tabular-nums text-amber-800 dark:text-amber-300">
                        {(c.returned ?? 0) > 0 ? `−${formatMoney(lineTotalOf(c.unit_price, c.returned ?? 0), cur)}` : ""}
                      </span>
                      {(c.returned ?? 0) > 0 && (
                        <Button size="icon" variant="ghost" className="size-6" title="Undo the return"
                          onClick={() => { setLineReturned(c.key, 0); clearReturnDraft(c.key); setReturnOpen((r) => ({ ...r, [c.key]: false })); }}>
                          <X className="size-3" />
                        </Button>
                      )}
                    </div>
                  )}
                  {c.is_procedure && (
                    <p className="mt-1.5 text-[11px] text-muted-foreground">
                      {c.uses?.length
                        ? `Uses ${c.uses.map((u) => `${formatQty(u.quantity)}${u.unit ? ` ${u.unit}` : " ×"} ${u.name}`).join(", ")}`
                        : "Uses nothing from stock"}
                      {" · "}
                      <button type="button" className="text-primary underline underline-offset-2" onClick={() => setUsesFor(c.key)}>
                        Change
                      </button>
                    </p>
                  )}
                  {c.unit_label && (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      = {formatQty(c.quantity * c.unit_factor)} {c.base_unit || "pcs"} off stock
                    </p>
                  )}
                  {imeiOnSale && !c.tracks_imei && !c.is_service && !revealImei[c.key] && (
                    <button
                      type="button"
                      onClick={() => setRevealImei((r) => ({ ...r, [c.key]: true }))}
                      className="mt-1 text-[11px] text-muted-foreground hover:text-primary underline underline-offset-2"
                    >
                      + Add IMEI
                    </button>
                  )}
                  {imeiOnSale && (c.tracks_imei ? !c.is_service : revealImei[c.key]) && (
                    <div className="grid grid-cols-2 gap-1 mt-2">
                      <Input
                        value={c.imei1 ?? ""}
                        onChange={(e) => setCart((prev) => prev.map((x) => x.key === c.key ? { ...x, imei1: e.target.value } : x))}
                        placeholder="IMEI 1" inputMode="numeric" className="h-7 text-xs px-2"
                      />
                      <Input
                        value={c.imei2 ?? ""}
                        onChange={(e) => setCart((prev) => prev.map((x) => x.key === c.key ? { ...x, imei2: e.target.value } : x))}
                        placeholder="IMEI 2 (dual SIM)" inputMode="numeric" className="h-7 text-xs px-2"
                      />
                    </div>
                  )}
                  {imeiOnProduct && (c.imei1 || c.imei2) && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {c.imei1 && <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">IMEI {imeiTail(c.imei1)}</span>}
                      {c.imei2 && <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">IMEI2 {imeiTail(c.imei2)}</span>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
    </>
  );

  const customerSection = (
    <>
                {tillTypes.length > 0 && !clothShop && (
                  <div className="space-y-2">
                    {/* Keyboard: the first stop in the checkout chain. ←/→ switch the
                        type, Enter moves on (to the table for dine-in, else the customer). */}
                    <ChoiceToggle<string>
                      label="Order type"
                      value={chosenType ?? ""}
                      options={[
                        ...(regularOffered ? [{ value: "", label: regularSaleLabel(currentShop) }] : []),
                        ...tillTypes.map((o) => ({ value: o.key, label: o.label })),
                      ]}
                      onChange={(v) => setOrderType(v || null)}
                      step={STEP.orderType}
                      onEnter={() => advanceFromStep(STEP.orderType)}
                      className="flex flex-wrap gap-1"
                      buttonClassName="flex-1 min-w-[5.5rem] px-2 py-1.5 text-sm truncate"
                    />
                    {chosenType === "dine_in" && (
                      cafeTables.length > 0 ? (
                        <ChoiceToggle<string>
                          label="Table"
                          value={cafeTables.includes(tableLabel) ? tableLabel : ""}
                          options={[{ value: "", label: "No table" }, ...cafeTables.map((tb) => ({ value: tb, label: tb }))]}
                          onChange={setTableLabel}
                          step={STEP.table}
                          onEnter={() => advanceFromStep(STEP.table)}
                          className="flex flex-wrap gap-1"
                          buttonClassName="px-2 py-1 text-xs"
                        />
                      ) : (
                        <Input placeholder="Table (optional)" value={tableLabel} maxLength={30}
                          data-checkout-step={STEP.table} onKeyDown={enterAdvances}
                          onChange={(e) => setTableLabel(e.target.value)} aria-label="Table" />
                      )
                    )}
                  </div>
                )}
                {toPatient
                  ? <PatientPicker allowNone={!hasLabTests && !hasProcedures} value={patient} onChange={choosePatient} step={STEP.customer} onPicked={() => advancePastPicker(STEP.customer)} />
                  : <CustomerPicker value={customer} onChange={chooseCustomer} till={chosenType} step={STEP.customer} onPicked={() => advancePastPicker(STEP.customer)} />}
                {toPatient && services?.walk_in_procedures && <PatientSessions api={sessionsApi} patientId={patient?.id ?? null} />}

                {currentShop?.salesmen_enabled && (
                  <SalesmanPicker
                    value={salesmanId}
                    onChange={(id) => { setSalesmanPick(id); setCommissionOverride(undefined); }}
                    commission={{
                      base: round2Top(subtotal - discount),
                      currency: currentShop.currency,
                      value: commissionOverride,
                      onChange: setCommissionOverride,
                    }}
                    options={salesmen}
                    step={STEP.salesman}
                    onAdvance={() => advanceFromStep(STEP.salesman)}
                  />
                )}

                {showVehicle && (
                  <div className="rounded-lg border p-3 space-y-3">
                    <div className="flex items-center gap-2">
                      <Car className="size-4 text-primary shrink-0" />
                      <span className="text-sm font-medium">Vehicle</span>
                      <span className="text-[11px] text-muted-foreground ms-auto">Optional</span>
                    </div>

                    {/* Look up a registered car — or skip it and type a new one's
                        plate below; it is registered when the sale completes. */}
                    <VehiclePicker
                      value={pickedVehicle}
                      onChange={chooseVehicle}
                      step={STEP.vehicle}
                      onPicked={() => advancePastPicker(STEP.vehicle)}
                      onRegisterInline={(plate) => {
                        void chooseVehicle(null);
                        if (plate) setVehicle({ ...blankVehicle, vehicle_number: plate });
                      }}
                    />
                    {knownVehicle && (
                      // The car's last visit: who changed the oil, and when it's next due.
                      <div className="rounded-md border border-primary/30 bg-primary/5 px-2.5 py-2 text-xs">
                        <div className="flex items-center gap-2">
                          <Droplet className="size-3.5 text-primary shrink-0" />
                          <span className="text-muted-foreground">Last oil changer</span>
                          <span className="min-w-0 truncate font-semibold">{knownVehicle.oil_changer || "not recorded"}</span>
                          <Button
                            type="button" variant="ghost" size="sm"
                            className="ms-auto h-6 px-2 text-xs text-primary"
                            onClick={openVehicleHistory}
                          >
                            <History className="size-3.5 me-1" /> History{knownVehicle.visits > 0 ? ` (${knownVehicle.visits})` : ""}
                          </Button>
                        </div>
                        <div className="mt-0.5 text-muted-foreground">
                          Last in {fmtDate(knownVehicle.serviced_at)}
                          {knownVehicle.current_km != null && ` at ${knownVehicle.current_km.toLocaleString()} km`}
                          {knownVehicle.next_km != null && ` · due at ${knownVehicle.next_km.toLocaleString()} km`}
                        </div>
                      </div>
                    )}
                    {!pickedVehicle && vehicle.vehicle_number.trim() && (
                      <p className="text-[11px] text-muted-foreground">New vehicle — it is registered when the sale completes.</p>
                    )}
                    <VehicleFields
                      value={vehicle}
                      onChange={setVehicle}
                      compact
                      identityLocked={!!pickedVehicle}
                      step={STEP.vehicle}
                    />
                  </div>
                )}
    </>
  );

  const discountRow = (
            <div className="flex items-center gap-2">
              <Tag className="size-4 text-muted-foreground shrink-0" />
              <div className="relative flex-1 min-w-0">
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  inputMode="decimal"
                  placeholder="Discount"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  data-checkout-step={STEP.discount}
                  onKeyDown={enterAdvances}
                  className="pe-16 h-9"
                />
                {discountValue && rawDiscount > subtotal && (
                  <span className="absolute -bottom-4 left-0 text-[10px] text-warning">capped at subtotal</span>
                )}
              </div>
              <Select value={discountType} onValueChange={(v) => setDiscountType(v as any)}>
                <SelectTrigger className="w-20 h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="amount">{cur}</SelectItem>
                  <SelectItem value="percent">%</SelectItem>
                </SelectContent>
              </Select>
              {discountValue && (
                <Button variant="ghost" size="icon" className="size-9 shrink-0" onClick={() => setDiscountValue("")} title="Clear discount">
                  <X className="size-4" />
                </Button>
              )}
            </div>
  );

  const taxRow = showTaxRow && (
    <div className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        {t("common.tax")}
        <Input
          inputMode="decimal"
          value={taxInput ?? String(shopTaxRate)}
          onChange={(e) => {
            const v = e.target.value.replace(/[^0-9.]/g, "");
            setTaxInput(v);
          }}
          onFocus={(e) => e.currentTarget.select()}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.ctrlKey || e.metaKey) return;
            e.preventDefault();
            e.currentTarget.blur();
            focusSoon(`[data-checkout-step="${STEP.amount}"]`);
          }}
          onBlur={() => { if (taxInput !== null && (taxInput.trim() === "" || parseFloat(taxInput) === shopTaxRate)) setTaxInput(taxInput.trim() === "" ? "0" : null); }}
          className="h-7 w-16 px-2 text-right tabular-nums"
          aria-label="Sales tax % for this bill"
          title="Sales tax for this bill"
        />
        %
      </span>
      <span className="tabular-nums">{formatMoney(tax, cur)}</span>
    </div>
  );

  const totalsBlock = (
            <div className="space-y-1 text-sm">
              {returnedValue > 0 && (
                <>
                  <div className="flex justify-between"><span className="text-muted-foreground">Sold</span><span className="tabular-nums">{formatMoney(takenValue, cur)}</span></div>
                  <div className="flex justify-between text-amber-700"><span>Returned</span><span className="tabular-nums">−{formatMoney(returnedValue, cur)}</span></div>
                </>
              )}
              <div className="flex justify-between"><span className="text-muted-foreground">{t("common.subtotal")}</span><span className="tabular-nums">{formatMoney(subtotal, cur)}</span></div>
              {discount > 0 && (
                <div className="flex justify-between text-success">
                  <span>Discount{discountType === "percent" && discountInput > 0 ? ` (${discountInput}%)` : ""}</span>
                  <span className="tabular-nums">−{formatMoney(discount, cur)}</span>
                </div>
              )}
              {taxRow}
              <div className="flex justify-between text-lg font-bold pt-1 border-t"><span>{t("common.total")}</span><span className="tabular-nums text-primary">{formatMoney(total, cur)}</span></div>
            </div>
  );

  const tendersBlock = (
            <div className="space-y-2">
              {tenders.map((tRow, idx) => (
                <div key={tRow.key} className="flex items-center gap-2">
                  <Select
                    value={tRow.account_id}
                    onValueChange={(v) => {
                      if (idx === 0) accountPickedRef.current = true;
                      setTender(tRow.key, { account_id: v });
                    }}
                  >
                    {/* Only the first tender is in the Enter chain; splitting a
                        bill across accounts stays a mouse job, as agreed. */}
                    <SelectTrigger
                      className="flex-1"
                      data-checkout-step={idx === 0 ? STEP.account : undefined}
                      // Enter keeps the account shown and moves on. Arrow keys
                      // or Space open the list to change it.
                      onKeyDown={idx === 0 ? enterAdvances : undefined}
                    >
                      <SelectValue placeholder="Account" />
                    </SelectTrigger>
                    <SelectContent
                      onCloseAutoFocus={(e) => {
                        if (idx !== 0 || !accountPickedRef.current) return;
                        accountPickedRef.current = false;
                        e.preventDefault();
                        const trigger = chargeRef.current?.querySelector(`[data-checkout-step="${STEP.account}"]`);
                        if (trigger) advance(trigger);
                      }}
                    >
                      {accounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.type === "cash" ? "\u{1F4B5}" : a.type === "wallet" ? "\u{1F4F1}" : "\u{1F3E6}"} {a.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="number" step="0.01" inputMode="decimal" placeholder="0.00"
                    className="w-28 tabular-nums"
                    value={typingTender === tRow.key ? tRow.amount : settledTenders[idx].amount}
                    onChange={(e) => setTender(tRow.key, { amount: e.target.value })}
                    data-checkout-step={idx === 0 ? STEP.amount : undefined}
                    onKeyDown={idx === 0 ? enterAdvances : undefined}
                    onFocus={(e) => {
                      setTypingTender(tRow.key);
                      const shown = settledTenders[idx].amount;
                      if (shown !== tRow.amount) setTender(tRow.key, { amount: shown });
                      e.currentTarget.select();
                    }}
                    // ⚠️ Cash may be over the bill — that is how change gets
                    // given, and the difference shows as Change due. Nothing
                    // else may: a transfer larger than the bill is money the
                    // shop never received, and it lands in the books as if it
                    // had. Capped on blur, never mid-keystroke.
                    onBlur={() => {
                      setTypingTender(null);
                      const type = accounts.find((a) => a.id === tRow.account_id)?.type;
                      if (type === "cash") return;
                      const others = round2(
                        tenders
                          .filter((x) => x.key !== tRow.key)
                          .reduce((a, x) => a + (parseFloat(x.amount) || 0), 0),
                      );
                      const room = round2(Math.max(0, total - others));
                      if ((parseFloat(tRow.amount) || 0) > room) {
                        setTender(tRow.key, { amount: String(room) });
                        toast.info(
                          `Capped at ${formatMoney(room, cur)} — only cash can be over the bill, for change.`,
                        );
                      }
                    }}
                  />
                  {tenders.length > 1 && (
                    <Button aria-label="Remove payment" size="icon" variant="ghost" className="size-8 shrink-0" onClick={() => removeTender(tRow.key)}>
                      <X className="size-3.5" />
                    </Button>
                  )}
                  {tenders.length === 1 && idx === 0 && <span className="w-8 shrink-0" />}
                </div>
              ))}
              {accounts.length > 1 && (
                <Button variant="outline" size="sm" className="w-full" onClick={addTender}>
                  <Plus className="size-3.5 me-1" /> Split across another account
                </Button>
              )}
              {accounts.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  No payment accounts yet \u2014 add one under Accounts.
                </p>
              )}
            </div>
  );

  const notesInput = (
            <Input
              placeholder="Notes (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              data-checkout-step={STEP.notes}
              aria-label="Notes"
              onKeyDown={(e) => {
                // The end of the chain: Enter here places the order.
                if (e.key !== "Enter" || e.nativeEvent.isComposing || e.ctrlKey || e.metaKey) return;
                e.preventDefault();
                void completeSale();
              }}
            />
  );

  // What leaves the shop, in stock units — the margin button prices these.
  const marginLines = cart
    .map((c) => ({ product_id: c.product_id, variant_id: c.variant_id, quantity: netQty(c) * (c.unit_factor || 1), is_service: c.is_service, ...(c.uses ? { used_items: c.uses } : {}) }))
    .filter((l) => l.quantity > 0);

  const settleSummary = (
    <>
            <div className="text-sm flex justify-between px-3 py-2 rounded-lg bg-muted/50">
              <span className="text-muted-foreground">Paying now</span>
              <span className="tabular-nums font-medium">{formatMoney(effectivePaid, cur)}</span>
            </div>
            {posPerms.canSeeProfit && currentShop && (
              <MarginButton
                lines={marginLines} total={total} tax={tax} money={(n) => formatMoney(n, cur)}
                loadCost={(lines) => localCartCost(currentShop.id, lines, costBasis)}
              />
            )}

            {owed > 0 && (
              <div className="space-y-2 bg-warning/10 px-3 py-2 rounded-lg">
                <div className="text-sm flex justify-between text-warning font-medium">
                  <span>To be paid later</span>
                  <span className="tabular-nums">{formatMoney(owed, cur)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">Due date (optional)</span>
                  <DateInput className="h-8 w-36" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </div>
              </div>
            )}

            {change > 0 && (
              <div className="text-sm flex justify-between bg-success/10 text-success px-3 py-2 rounded-lg font-medium">
                <span>{t("pos.changeDue")}</span>
                <span className="tabular-nums">{formatMoney(change, cur)}</span>
              </div>
            )}
    </>
  );

  const chargeLabel = (
    <>
      {busy ? t("common.processing") : owed > 0
                ? `Take ${formatMoney(effectivePaid, cur)} · ${formatMoney(owed, cur)} later`
                : t("pos.charge", { amount: formatMoney(total, cur) })}
      {!busy && (
        <kbd className="ms-2 rounded border border-white/40 px-1 text-[10px] font-medium text-white/80">
          {shortcutLabel("checkout", isMac)}
        </kbd>
      )}
    </>
  );

  const cartHeader = (
    <div className="p-3 border-b bg-muted/30 flex items-center gap-1.5 flex-wrap">
      <div className="font-semibold flex items-center gap-2 min-w-0 me-auto">
        <Receipt className="size-4 shrink-0" />
        {heldId ? (
          <span className="truncate" title="Open bill — Charge closes it, Hold keeps it open">
            Open bill: <span className="text-primary">{heldLabel}</span>
          </span>
        ) : deliveryOrder ? (
          <span className="truncate" title="Charging this bill closes the delivery order">
            From <span className="text-primary">{deliveryOrder.number}</span>
          </span>
        ) : quotation ? (
          <span className="truncate" title="Charging this bill closes the quotation">
            From <span className="text-primary">{quotation.number}</span>
          </span>
        ) : visit ? (
          <span className="truncate" title="This bill takes its number from the doctor's order">
            Order <span className="text-primary">{visit.number}</span> · {patient?.name}
          </span>
        ) : t("pos.cart")}
      </div>
      <Button
        variant="outline" size="sm" className="h-8"
        onClick={() => { refreshHeld(); setOpenBillsOpen(true); }}
        title="Bills left open for customers still shopping"
      >
        <FolderOpen className="size-4 me-1" /> Open bills
        {heldBills.length > 0 && (
          <span className="ms-1 rounded-full bg-primary text-primary-foreground text-[10px] px-1.5 py-0.5 leading-none">{heldBills.length}</span>
        )}
      </Button>
      {cart.length > 0 && (
        <Button variant="outline" size="sm" className="h-8" onClick={startHold} title="Keep this bill open and serve someone else">
          <PauseCircle className="size-4 me-1" /> Hold
        </Button>
      )}
      {cart.length > 0 && (
        <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => void clearCart(false)} title={`Clear cart (${shortcutLabel("clearCart", isMac)})`}>
          <Trash2 className="size-4" />
        </Button>
      )}
    </div>
  );

  const usesLine = usesFor ? cart.find((c) => c.key === usesFor) : undefined;

  const extraDialogs = (
    <>
      <BarcodeScanner open={scannerOpen} onClose={() => { setScannerOpen(false); focusSoon(SEARCH); }} onDetected={handleScanned} />
      {ordersFor !== null && <DoctorOrdersDialog
        initial={ordersFor}
        load={loadDoctorOrders}
        allowShort={allowNegativeStock}
        stockOf={(pid, vid) => {
          const p = products.find((x) => x.id === pid);
          const v = vid ? p?.variants?.find((x) => x.id === vid) : null;
          if (!p || (vid && !v)) return undefined;
          return p.is_service ? null : Number(v ? v.stock : p.stock) || 0;
        }}
        onPick={loadDoctorOrder}
        onClose={() => setOrdersFor(null)}
      />}
      {usesLine && <UsedItemsDialog
        name={usesLine.product_name}
        quantity={usesLine.quantity}
        uses={usesLine.uses ?? []}
        loadItems={loadUsableItems}
        onSave={(uses) => setCart((prev) => prev.map((c) => (c.key === usesFor ? { ...c, uses } : c)))}
        onClose={() => { setUsesFor(null); focusSoon(SEARCH); }}
      />}
      {variantPicker && (
        <VariantPickerDialog
          open={!!variantPicker}
          onClose={() => setVariantPicker(null)}
          productName={variantPicker.name}
          basePrice={cardPrice(variantPicker)}
          variants={variantOptions}
          onPick={(v) => {
            const variant = variantPicker.variants?.find((x) => x.id === v.id) ?? null;
            if (variant) {
              pushToCart(variantPicker, variant);
              focusSoon(qtySel(variant.id));
            }
          }}
        />
      )}
      {completedSale && (
        <ReceiptDialog
          sale={completedSale}
          // New sale: the cart is already clear, so go straight to the search.
          onClose={() => { setCompletedSale(null); focusSoon(SEARCH); }}
        />
      )}
      <LabTokenDialog orders={labTokens} onClose={() => setLabTokens(null)} />
      <Dialog open={holdOpen} onOpenChange={(o) => { if (!holding) setHoldOpen(o); }}>
        <DialogContent
          className="sm:max-w-sm"
          onCloseAutoFocus={(e) => { e.preventDefault(); focusSoon(SEARCH); }}
        >
          <DialogHeader>
            <DialogTitle>{heldId ? "Keep this bill open" : "Hold this bill"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="hold-name">Name it so you can find it again</Label>
            <Input
              id="hold-name" autoFocus value={holdName} maxLength={80}
              onChange={(e) => setHoldName(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                e.preventDefault();
                void holdBill();
              }}
              placeholder="Customer, table or bill name"
            />
            <p className="text-xs text-muted-foreground">
              {cart.length} {cart.length === 1 ? "item" : "items"} · {formatMoney(total, cur)}. Nothing leaves stock until you open it again and charge it.
            </p>
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setHoldOpen(false)} disabled={holding}>{t("common.cancel")}</Button>
            <Button onClick={() => void holdBill()} disabled={holding || !holdName.trim()} data-enter-submit>
              <PauseCircle className="size-4 me-1" /> {holding ? "Holding…" : "Hold bill"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={openBillsOpen} onOpenChange={setOpenBillsOpen}>
        <DialogContent
          className="sm:max-w-lg"
          onCloseAutoFocus={(e) => { e.preventDefault(); focusSoon(SEARCH); }}
        >
          <DialogHeader>
            <DialogTitle>Open bills</DialogTitle>
          </DialogHeader>
          {heldBills.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">
              No bills are open. Use <span className="font-medium">Hold</span> on the till to keep a bill open while the customer is still shopping.
            </p>
          ) : (
            <ul className="divide-y max-h-[60vh] overflow-y-auto -mx-2">
              {heldBills.map((b) => (
                <li key={b.id} className="flex items-center gap-2 px-2 py-2">
                  <button
                    type="button"
                    className="flex-1 min-w-0 text-start rounded-md px-2 py-1 hover:bg-muted focus-visible:bg-muted outline-none"
                    onClick={() => void openHeldBill(b.id)}
                  >
                    <div className="font-medium truncate">
                      {b.label}
                      {b.id === heldId && <span className="ms-2 text-[10px] uppercase text-primary">On the till</span>}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {b.item_count} {b.item_count === 1 ? "item" : "items"} · {fmtDateTime(b.updated_at)}
                      {b.updated_by_name ? ` · ${b.updated_by_name}` : ""}
                    </div>
                  </button>
                  <span className="tabular-nums font-semibold text-sm">{formatMoney(b.total, cur)}</span>
                  <Button size="sm" variant="outline" className="h-8" onClick={() => void openHeldBill(b.id)}>Open</Button>
                  <Button size="icon" variant="ghost" className="size-8" title="Discard this bill" onClick={() => void discardHeldBill(b)}>
                    <Trash2 className="size-4 text-destructive" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
      {confirmDialog}
      <VehicleHistoryDialog
        vehicle={historyOpen ? pickedVehicle : null}
        visits={historyVisits}
        onClose={() => setHistoryOpen(false)}
        formatMoney={(n) => formatMoney(n, currentShop?.currency ?? "PKR")}
      />
    </>
  );

  if (inline) {
    return (
      <div className="mx-auto grid gap-4 md:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[250px_320px_minmax(0,1fr)] 2xl:grid-cols-[300px_380px_minmax(0,1fr)] md:h-[calc(100vh-9rem)] md:min-h-[620px]">
        <h1 className="sr-only">Point of Sale</h1>

        {/* 1 · Products */}
        <div className={`flex flex-col min-h-0 ${services ? "min-w-0" : ""}`}>
          {searchBar}
          {productList}
        </div>

        {/* 2 + 3 share one scope for the Enter chain, and stack on a narrower
            screen, where there's room for only one column beside the list. */}
        <div
          ref={chargeRef}
          className="grid gap-4 min-h-0 content-start md:overflow-y-auto xl:contents"
        >
          {/* 2 · Who it's for, and the car on an oil shop */}
          <Card className="flex flex-col min-h-0 overflow-hidden">
            <div className="p-4 border-b bg-muted/30 font-semibold flex items-center gap-2">
              <UserRound className="size-4" /> {toPatient ? "Patient" : "Customer"}{showVehicle ? " & vehicle" : ""}
            </div>
            <div className="p-4 space-y-3 xl:overflow-y-auto xl:flex-1">
              {customerSection}
              {notesInput}
            </div>
          </Card>

          {/* 3 · The bill and the money */}
          {/* Below xl the two cards scroll together, so the button sticks to
              the bottom instead of scrolling away (hence no overflow-hidden
              there — it would trap the sticky). */}
          <Card className="flex flex-col min-h-0 xl:overflow-hidden shadow-elevated">
            {cartHeader}
            <div className="xl:flex-1 overflow-y-auto p-2 min-h-[140px] max-h-[45vh] xl:max-h-none">
              {cartLines}
            </div>
            <div className="border-t p-4 space-y-3 shrink-0 xl:max-h-[55%] xl:overflow-y-auto">
              {discountRow}
              {totalsBlock}
              {tendersBlock}
              {settleSummary}
            </div>
            <div className="p-4 pt-3 shrink-0 border-t bg-card rounded-b-lg sticky bottom-0 z-10 xl:static">
              <Button
                disabled={cart.length === 0 || busy}
                onClick={completeSale}
                size="lg"
                className="w-full bg-gradient-primary hover:opacity-90 text-primary-foreground h-14 text-base font-semibold shadow-glow"
              >
                {chargeLabel}
              </Button>
            </div>
          </Card>
        </div>

        {extraDialogs}
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto grid md:grid-cols-[1fr_380px] lg:grid-cols-[1fr_420px] gap-4 md:gap-6 md:h-[calc(100vh-9rem)] md:min-h-[620px]">
      <h1 className="sr-only">Point of Sale</h1>
      <div className={`flex flex-col min-h-0 order-2 md:order-1 ${services ? "min-w-0" : ""}`}>
        {searchBar}
        {productGrid}
      </div>

      <Card className="flex flex-col shadow-elevated overflow-hidden order-1 md:order-2 md:max-h-full">
        {cartHeader}

        <div className="flex-1 overflow-y-auto p-2 min-h-[160px]">
          {cartLines}
        </div>

        {/* Checkout: the tender rows grow as the bill is split, so this block
            scrolls instead of pushing Charge off a short screen. Charge itself
            sits outside the scroller and stays put. */}
        <div className="border-t bg-card flex flex-col min-h-0">
          <div className="p-4 space-y-3 overflow-y-auto min-h-0 flex-1">
          {/* Only what is being sold and what it comes to. Who the bill is
              for, the car it belongs to and every decision about the money
              live in the checkout modal — none of it matters while the
              counter is still scanning, and all of it was taking space from
              the product grid. */}
          <div className="space-y-1 text-sm">
            {returnedValue > 0 && (
              <>
                <div className="flex justify-between"><span className="text-muted-foreground">Sold</span><span className="tabular-nums">{formatMoney(takenValue, cur)}</span></div>
                <div className="flex justify-between text-amber-700"><span>Returned</span><span className="tabular-nums">−{formatMoney(returnedValue, cur)}</span></div>
              </>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("common.subtotal")}</span>
              <span className="tabular-nums">{formatMoney(subtotal, cur)}</span>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-success">
                <span>Discount</span>
                <span className="tabular-nums">−{formatMoney(discount, cur)}</span>
              </div>
            )}
            {taxRow}
            <div className="flex justify-between text-lg font-bold pt-1 border-t">
              <span>{t("common.total")}</span>
              <span className="tabular-nums text-primary">{formatMoney(total, cur)}</span>
            </div>
          </div>

          </div>

          <div className="p-4 pt-3 shrink-0 border-t bg-card">
          <Button
            disabled={cart.length === 0 || busy}
            onClick={openCharge}
            size="lg"
            className="w-full bg-gradient-primary hover:opacity-90 text-primary-foreground h-14 text-base font-semibold shadow-glow"
          >
            {/* The total sits directly above in a larger font, so the button
                does not repeat it. */}
            {busy ? t("common.processing") : t("pos.checkout", { defaultValue: "Checkout" })}
            {!busy && (
              <kbd className="ms-2 rounded border border-white/40 px-1.5 text-xs font-medium text-white/80">
                {shortcutLabel("checkout", isMac)}
              </kbd>
            )}
          </Button>
          </div>
        </div>
      </Card>

      {/* The charge sheet. Splitting a bill, discounting it and counting out
          change all need room, and none of it matters while the counter is
          still scanning — so it opens on Charge rather than sitting in the
          till panel taking space from the product grid. */}
      <Dialog open={chargeOpen} onOpenChange={(o) => { if (!busy) setChargeOpen(o); }}>
        {/* Wide, because everything the counter needs to finish a sale is in
            here: who it is for, the car on an oil shop, and the money. An oil
            shop fills a whole column with the vehicle, so it gets two columns;
            anywhere else the left side is just a picker, and a second column
            would only leave it stranded beside the money. */}
        <DialogContent
          ref={chargeRef}
          // Checkout keeps its own numbered Enter chain (lib/checkout-keys).
          data-enter-chain="off"
          className={`max-h-[92vh] overflow-y-auto ${oilShop ? "sm:max-w-4xl" : "sm:max-w-2xl"}`}
          // Land on the customer and open its list, so typing searches at once.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            requestAnimationFrame(() => {
              const first = chargeRef.current ? stepsIn(chargeRef.current)[0] : null;
              if (first) focusStep(first);
            });
          }}
          // Dismissed without a sale: straight back to the search box.
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            focusSoon(SEARCH);
          }}
        >
          <DialogHeader>
            <DialogTitle className="flex items-baseline justify-between gap-4 pe-6">
              <span>{t("pos.checkout", { defaultValue: "Checkout" })}</span>
              <span className="tabular-nums text-primary">{formatMoney(total, cur)}</span>
            </DialogTitle>
          </DialogHeader>

          <div className={`grid grid-cols-1 gap-x-6 gap-y-3 items-start ${oilShop ? "md:grid-cols-2" : ""}`}>
            <div className="space-y-3 min-w-0">
              {customerSection}
            </div>

            <div className="space-y-3 min-w-0">
              {discountRow}
              {totalsBlock}
              {tendersBlock}
              {notesInput}
              {settleSummary}
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="outline" onClick={() => setChargeOpen(false)} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button
              disabled={busy}
              onClick={completeSale}
              className="bg-gradient-primary hover:opacity-90 text-primary-foreground font-semibold"
            >
              {chargeLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {extraDialogs}
    </div>
  );
}
