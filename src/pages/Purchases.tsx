import { PieceFields } from "@/components/pos/PieceFields";
import { blankWholesale, clothPricesToSave, clothSettingsOf, draftOf, isCloth, metersOf, pieceColumns, pieceNote, soldByLength, type WholesaleDraft } from "@/lib/cloth";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CatalogFilterBar, useCatalogFilter } from "@/components/reports/CatalogFilterBar";
import type { CatalogBrand, CatalogCategory } from "@/lib/sales-report";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { useLandingParams } from "@/hooks/useLandingParams";
import type { PurchaseOrderDto } from "@/lib/purchase-orders";
import { rpc, uploadInvoiceImage, uploadCnicImage } from "@/lib/apiClient";
import { purchaseTaxRows, type PurchaseSlip } from "@/lib/purchase-receipt";
import { useShop } from "@/contexts/ShopContext";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RowActions } from "@/components/RowActions";
import { Plus, X, PackageOpen, Truck, Eye, Edit2, Trash2, Search, Check, Undo2, Printer, Wheat } from "lucide-react";
import { SupplierReturnDialog } from "@/components/SupplierReturnDialog";
import { PurchaseReceiptDialog } from "@/components/PurchaseReceiptDialog";
import { PageTip } from "@/components/PageTip";
import { DetailsDialog } from "@/components/DetailsDialog";
import { VariantPickerDialog } from "@/components/VariantPickerDialog";
import { sentToThem, useKhataReason } from "@/components/SharedKhata";
import { useKhataLocks } from "@/lib/khata-api";
import { useConfirm } from "@/components/ConfirmDialog";
import { useDuplicatePartyConfirm } from "@/components/DuplicatePartyDialog";
import { findDuplicateParties } from "@/lib/party-duplicates";
import { Pagination } from "@/components/Pagination";
import { SCROLL_BATCH } from "@/hooks/usePagination";
import { toast } from "sonner";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { useProductsWithVariants } from "@/hooks/useProductsWithVariants";
import { pushNow, syncNow } from "@/lib/syncEngine";
import { createLocalParty } from "@/lib/localParty";
import { isOnline, withinDeadline } from "@/lib/connectivity";
import { useLocalStore } from "@/hooks/useLocalStore";
import { useDaybookHandoff } from "@/hooks/useDaybookHandoff";
import { upsertLocal, notifyChange, getAllQueued, removeFromQueue, deleteLocal } from "@/lib/localDb";
import { unsentLines } from "@/lib/unsentLines";
import { generateSku, generateBarcode } from "@/lib/sku";
import { v4 as uuid } from "uuid";
import { ProductFormFields, type ProductFormValue } from "@/components/ProductFormFields";
import { AccountPicker } from "@/components/AccountPicker";
import { ExpensesPaidTo } from "@/components/ExpensesPaidTo";
import { expensesApart, purchaseMoney, storedPaid, supplierSide } from "@/lib/purchase-money";
import { PartySelect } from "@/components/PartySelect";
import { useAddNew } from "@/hooks/useAddNew";
import { DateInput } from "@/components/DateInput";
import { NewRawMaterialDialog, type NewRawMaterial } from "@/components/NewRawMaterialDialog";
import { usesRawMaterials } from "@/lib/cafe";
import { lineGoodsTotal, quantityForLineTotal } from "@/lib/purchase-line";
import { billTaxAmount, billTaxBase, goodsFromLineTotal, purchaseLineTax, purchaseTotals, spreadBillTax, splitCharges } from "@/lib/purchase-tax";
import { fmtDate, fmtDateTime } from "@/lib/date-format";
import { PhoneInput } from "@/components/PhoneInput";

interface Supplier { id: string; party_number?: number | null; name: string; phone: string | null; }
interface Investor { id: string; name: string; balance: number; }
interface PoolLite { id: string; cash: number; }
interface Variant {
  id: string; product_id: string; name: string;
  sku: string | null; barcode: string | null;
  price_override: number | null; stock: number;
}
interface Product {
  id: string; name: string; price: number; variants?: Variant[];
  unit?: string | null;
  is_service?: boolean;
  /** False for a raw material (cafes): listed under "Add material", not "Add product". */
  is_sellable?: boolean;
  /** For the form's Category / Brand filter on the product picker. */
  category_id?: string | null;
  category?: string | null;
  brand_id?: string | null;
  brand?: string | null;
}
interface Purchase {
  id: string;
  reference_number: string | null;
  supplier_id: string | null;
  seller_name?: string | null;
  total: number;
  paid_amount?: number | null;
  payment_method: string;
  created_at: string;
  invoice_image_url?: string | null;
}
interface Line {
  /** Cart key: variant_id if present else product_id */
  key: string;
  product_id: string;
  variant_id: string | null;
  product_name: string;
  unit_cost: number | null;
  /** Null until typed, so a fresh line shows an empty box instead of a 1 the
   *  user has to clear first. Services are a flat charge and stay at 1. */
  quantity: number | null;
  /** Landed-cost charges for the whole line (transport, loading, …). */
  expense_amount: number | null;
  /** Purchase tax % on the goods. Starts on the shop's rate, editable per line. */
  tax_rate: number | null;
  /** Services (lab tests, labour) are a flat charge — no quantity. */
  is_service?: boolean;
  /** The goods total typed into Line total (expenses excluded), kept exactly
   *  instead of being re-worked from the rounded quantity. Cleared when the
   *  unit cost or quantity is typed by hand. */
  goods_total?: number | null;
  /** Cloth shops: taan and detail as typed; the metres are `quantity` (lib/cloth). */
  piece?: WholesaleDraft;
  /** The lot this line is, for a shop that tracks them. */
  expiry_date?: string | null;
  batch_no?: string | null;
  selling_price?: number | null;
}

/**
 * A line's total as an input: typing it works the quantity out (see
 * quantityForLineTotal). The typed text is kept while the box has focus, so
 * "75" on the way to "750" isn't rewritten to what 0.33 units would cost.
 * The typed figure is kept as the line's goods total, so Rs 740 stays Rs 740
 * even though its quantity rounds to 3.22 (which × 230 would be 740.60).
 * Services have no quantity, so theirs stays a plain figure.
 */
function LineTotalInput({ line, className, onTotal }: {
  line: Line;
  className?: string;
  onTotal: (patch: { quantity: number | null; goods_total: number | null }) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const total = totalOfLine(line);
  const shown = line.quantity == null && !line.expense_amount ? "" : total.toFixed(2);
  return (
    <Input type="number" inputMode="decimal" step="0.01" placeholder="0.00"
      className={className}
      value={draft ?? shown}
      disabled={!line.unit_cost}
      title={line.unit_cost ? undefined : "Enter the unit cost first"}
      onFocus={() => setDraft(shown)}
      onBlur={() => setDraft(null)}
      onChange={(e) => {
        const v = e.target.value;
        setDraft(v);
        const typed = parseFloat(v);
        const goods = goodsFromLineTotal(typed, line.tax_rate, line.expense_amount);
        const quantity = v === "" ? null : quantityForLineTotal(goods, line.unit_cost, 0);
        onTotal({ quantity, goods_total: quantity == null ? null : goods });
      }} />
  );
}

/** A line's goods value: the typed total when it still fits, else cost × qty. */
function goodsOfLine(l: Line): number {
  return lineGoodsTotal(l.unit_cost ?? 0, l.quantity ?? 0, l.goods_total);
}

const taxOfLine = (l: Line) => purchaseLineTax(goodsOfLine(l), l.tax_rate);

/** Taan or detail typed: the metres follow while the detail is what set them. */
const pieceLinePatch = (l: Line, piece: WholesaleDraft): Partial<Line> => ({
  piece,
  ...(piece.meters !== l.piece?.meters ? { quantity: metersOf(piece) || null, goods_total: null } : {}),
});

/** What the line comes to: goods, its tax and its own expenses. */
const totalOfLine = (l: Line) => goodsOfLine(l) + taxOfLine(l) + (l.expense_amount ?? 0);

/** A Date's local calendar day as yyyy-MM-dd. */
function localDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * The instant to store for a purchase dated `day` (same rule as the web form).
 * An unchanged date keeps the saved instant; otherwise the day is taken at the
 * time of day of the saved purchase (or now), in local time, so it can't slip
 * a day across timezones.
 */
function purchaseInstant(day: string, savedAt: string | null): string {
  const base = savedAt ? new Date(savedAt) : new Date();
  if (savedAt && localDay(base) === day) return savedAt;
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d, base.getHours(), base.getMinutes(), base.getSeconds()).toISOString();
}

function InvoiceImage({ value }: { value: string }) {
  // Invoice images are now stored as public URLs (Vercel Blob) — render directly.
  return (
    <a href={value} target="_blank" rel="noreferrer">
      <img src={value} alt="invoice" className="max-h-64 rounded border mt-1" />
    </a>
  );
}

export default function Purchases() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { currentShop, role } = useShop();
  const canDelete = role === "owner";
  const formatMoney = useFormatMoney();
  const { data: allPurchases, loading: purchasesLoading } = useLocalStore<Purchase>("purchases", currentShop?.id);
  // Parties the shop actually buys from. Mirrors the server's filter — the
  // one party table holds customers too, so an unfiltered list would offer
  // every customer as a seller.
  const { data: allParties } = useLocalStore<Supplier & {
    is_supplier?: boolean; is_maker?: boolean; is_processor?: boolean; is_archived?: boolean;
  }>("suppliers", currentShop?.id);
  const suppliers = useMemo(
    () => allParties
      .filter((p) => p.is_supplier || p.is_maker || p.is_processor)
      .sort((a, b) => a.name.localeCompare(b.name)),
    [allParties],
  );
  // Product picker feeds from the local offline store, not the server — a
  // just-added product must appear instantly, before background sync runs.
  const { data: localProducts } = useProductsWithVariants<{
    id: string; name: string; price: number | string; is_active?: boolean; is_service?: boolean; is_sellable?: boolean;
    category_id?: string | null; category?: string | null; brand_id?: string | null; brand?: string | null; unit?: string | null;
  }>(currentShop?.id);
  const products: Product[] = useMemo(
    () =>
      localProducts
        .filter((p) => p.is_active !== false)
        .map((p) => ({
          id: p.id,
          name: p.name,
          price: Number(p.price),
          unit: p.unit ?? null,
          is_service: !!p.is_service,
          is_sellable: p.is_sellable,
          category_id: p.category_id ?? null,
          category: p.category ?? null,
          brand_id: p.brand_id ?? null,
          brand: p.brand ?? null,
          variants: p.product_variants
            .filter((v) => v.is_active !== false)
            .map((v) => ({
              id: v.id,
              product_id: v.product_id,
              name: v.name,
              sku: v.sku,
              barcode: v.barcode,
              price_override: v.price_override,
              stock: v.stock,
            })),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [localProducts],
  );
  const loading = purchasesLoading;
  const sortedPurchases = useMemo(
    () => [...allPurchases].sort(
      (a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime(),
    ),
    [allPurchases],
  );
  const totalCount = sortedPurchases.length;
  const grandTotal = sortedPurchases.reduce((a, p) => a + Number(p.total ?? 0), 0);
  const grandPaid = sortedPurchases.reduce((a, p) => a + Number(p.paid_amount ?? 0), 0);
  const [page, setPage] = useState(1);
  // Infinite scroll: `page` counts the batches of SCROLL_BATCH shown so far.
  const pageSize = SCROLL_BATCH;

  const purchases = useMemo(
    // Infinite scroll: every batch shown so far.
    () => sortedPurchases.slice(0, page * pageSize),
    [sortedPurchases, page, pageSize],
  );
  const setPageSize = (_n: number) => { setPage(1); };
  const [open, setOpen] = useState(false);
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /** When set, the open dialog is editing this purchase id instead of creating a new one. */
  const [editingId, setEditingId] = useState<string | null>(null);

  const [supplierId, setSupplierId] = useState<string>("");
  const [reference, setReference] = useState("");
  const [purchaseAccountId, setPurchaseAccountId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "mobile" | "other">("cash");
  /**
   * What the shop handed over; anything short goes on the supplier's khata.
   * Blank is sent as "paid in full", but only once `paidInFull` says so.
   */
  const [amountPaid, setAmountPaid] = useState<string>("");
  /**
   * "Paid in full" was pressed. A new purchase starts with NOTHING chosen and
   * can't be saved until it is: a blank amount used to mean paid in full, and
   * credit bills were taking their whole price out of the Cash drawer.
   */
  const [paidInFull, setPaidInFull] = useState(false);
  /** Save was pressed with no answer — the question is marked until it has one. */
  const [paidMissing, setPaidMissing] = useState(false);
  const paidChoiceRef = useRef<HTMLDivElement>(null);
  /** The expenses went to someone other than the supplier (lib/purchase-money). `amountPaid` is then the SUPPLIER's money only. */
  const [paidApart, setPaidApart] = useState(false);
  const [expensesAccountId, setExpensesAccountId] = useState<string | null>(null);
  /** The purchase being edited was saved this way, so its account (or none) stands. */
  const [savedApart, setSavedApart] = useState(false);
  /** When the balance owed should be paid ("yyyy-mm-dd", optional) — the khata row's due date. */
  const [dueDate, setDueDate] = useState("");
  const [notes, setNotes] = useState("");
  // The purchase date as a local yyyy-MM-dd; "" until the form opens. When
  // editing, `savedAt` keeps the original instant so an untouched date isn't moved.
  const [purchaseDay, setPurchaseDay] = useState("");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  // Cloth shops write the taan and the detail beside the metres (lib/cloth).
  const clothSettings = clothSettingsOf(currentShop?.cloth_settings);
  const hasPieces = (productId: string | null | undefined, known?: Product) => {
    const p = known ?? products.find((x) => x.id === productId);
    return isCloth(currentShop) && clothSettings.purchase_pieces && !p?.is_service && soldByLength(p?.unit);
  };
  const [invoiceImageUrl, setInvoiceImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Purchase source: regular supplier, or a walk-in person selling to the shop
  // (used phones etc.). Walk-in captures name/phone/CNIC + optional ID photos.
  const [sourceType, setSourceType] = useState<"supplier" | "walkin">("supplier");
  const [sellerName, setSellerName] = useState("");
  const [sellerPhone, setSellerPhone] = useState("");
  const [sellerCnic, setSellerCnic] = useState("");
  const [cnicFrontUrl, setCnicFrontUrl] = useState<string | null>(null);
  const [cnicBackUrl, setCnicBackUrl] = useState<string | null>(null);
  const [uploadingCnic, setUploadingCnic] = useState<"front" | "back" | null>(null);

  const [newSupplier, setNewSupplier] = useState({ name: "", phone: "", email: "", notes: "" });

  // Quick "new product" from inside the purchase form, so the user never has
  // to leave the page to stock an item they haven't catalogued yet.
  const [productOpen, setProductOpen] = useState(false);
  const blankProduct: ProductFormValue = { name: "", sku: "", barcode: "", unit: isCloth(currentShop) ? "meter" : "pcs", hasVariants: false, variants: [] };
  const [newProduct, setNewProduct] = useState<ProductFormValue>({ ...blankProduct });
  const [savingProduct, setSavingProduct] = useState(false);
  // Stocking a brand-new batch of an existing medicine, mid-purchase.
  const [batchFor, setBatchFor] = useState<Product | null>(null);
  const [newBatch, setNewBatch] = useState({ batch_no: "", expiry_date: "", price: "" });
  const [savingBatch, setSavingBatch] = useState(false);

  // Investors module (Settings toggle): who funds this purchase.
  const investorsEnabled = !!currentShop?.investors_enabled;
  // Pharmacies stock by batch, so the picker offers "+ New batch".
  const isPharmacy = currentShop?.store_type === "pharmacy";
  // Hospitals (and any shop that switched it on) keep each line as a lot.
  const trackLots = !!currentShop?.track_lots;
  const [investors, setInvestors] = useState<Investor[]>([]);
  const [pool, setPool] = useState<PoolLite | null>(null);
  const [investorId, setInvestorId] = useState<string>("");
  const [investorOpen, setInvestorOpen] = useState(false);
  const [newInvestor, setNewInvestor] = useState({ name: "", phone: "", amount: "" });
  const [details, setDetails] = useState<any | null>(null);
  // The purchase voucher (lib/purchase-receipt), resolved on the server so it
  // carries the shop's slip settings and the supplier's balance at the time.
  const [printPurchase, setPrintPurchase] = useState<PurchaseSlip | null>(null);
  /**
   * ⚠️ The voucher, the details and Edit all read the purchase from the
   * SERVER. One entered on this till whose lines haven't uploaded yet would
   * show there with no products (Tech Town Swat printed an empty voucher,
   * opened Edit on an empty form, and deleted the purchase). Upload first,
   * and if its lines are still here, say so rather than show it empty.
   */
  const linesReachedServer = async (purchaseId: string): Promise<boolean> => {
    if (unsentLines(await getAllQueued(), "purchase_items", purchaseId).length === 0) return true;
    await withinDeadline(pushNow().catch(() => {}), 15_000);
    if (unsentLines(await getAllQueued(), "purchase_items", purchaseId).length === 0) return true;
    toast.error(
      "This purchase's products are still uploading from this terminal. They are saved here and will appear as soon as they arrive — try again in a moment.",
    );
    return false;
  };
  const openVoucher = async (id: string) => {
    if (!(await linesReachedServer(id))) return;
    const slip = await rpc<PurchaseSlip | null>("getPurchaseReceiptAction", id).catch(() => null);
    if (!slip) return toast.error("Could not load this purchase");
    setPrintPurchase(slip);
  };
  const [detailsItemSearch, setDetailsItemSearch] = useState("");
  const { confirm, dialog: confirmDialog } = useConfirm();
  // Suppliers who see their account in their own app are told why a purchase of theirs changes.
  const { askReason, shared, reasonDialog } = useKhataReason(useKhataLocks(currentShop?.id));
  const [editedOwed, setEditedOwed] = useState<{ supplier: string | null; owed: number }>({ supplier: null, owed: 0 });
  const { confirmDuplicates, duplicateDialog } = useDuplicatePartyConfirm();
  const [supplierReturnFor, setSupplierReturnFor] = useState<string | null>(null);

  // Product-level search across purchase_items
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    if (!currentShop || !debouncedSearch) { setSearchResults([]); return; }
    let cancelled = false;
    (async () => {
      setSearching(true);
      try {
        const data = await rpc<any[]>("searchPurchaseItemsAction", debouncedSearch);
        if (!cancelled) setSearchResults(data ?? []);
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    })();
    return () => { cancelled = true; };
  }, [debouncedSearch, currentShop]);

  const searchSummary = useMemo(() => {
    if (!searchResults.length) return null;
    const totalQty = searchResults.reduce((a, r) => a + Number(r.quantity), 0);
    const totalCost = searchResults.reduce((a, r) => a + Number(r.line_total), 0);
    const avgCost = totalQty > 0 ? totalCost / totalQty : 0;
    const suppliers = new Map<string, { name: string; phone: string | null; qty: number; cost: number }>();
    searchResults.forEach((r) => {
      const sName = r.purchases?.suppliers?.name ?? "—";
      const sPhone = r.purchases?.suppliers?.phone ?? null;
      const cur = suppliers.get(sName) ?? { name: sName, phone: sPhone, qty: 0, cost: 0 };
      cur.qty += Number(r.quantity);
      cur.cost += Number(r.line_total);
      suppliers.set(sName, cur);
    });
    return { totalQty, totalCost, avgCost, suppliers: Array.from(suppliers.values()), purchaseCount: new Set(searchResults.map(r => r.purchases?.id)).size };
  }, [searchResults]);

  // Global search lands here with `?purchase=<id>`: open that purchase.
  useLandingParams(["purchase"] as const, ({ purchase }) => { if (purchase) void openDetails(purchase); });

  const openDetails = async (id: string) => {
    try {
      if (!(await linesReachedServer(id))) return;
      const data = await rpc<any>("getPurchaseDetailAction", id);
      if (data) {
        setDetailsItemSearch("");
        setDetails(data);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("purchases.failed"));
    }
  };

  const generateReference = () => {
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `PO-${ymd}-${rand}`;
  };

  const startEdit = async (purchaseId: string) => {
    if (!isOnline()) return toast.error("Editing a purchase needs a working connection — try again once the line is back.");
    let data: any;
    try {
      // It may have been entered on this till and still be uploading.
      await withinDeadline(pushNow().catch(() => {}), 15_000);
      if (!(await linesReachedServer(purchaseId))) return;
      data = await rpc<any>("getPurchaseDetailAction", purchaseId);
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : t("purchases.failed"));
    }
    if (!data) return toast.error(t("purchases.failed"));
    setEditingId(purchaseId);
    setEditedOwed({ supplier: data.supplier_id ?? null, owed: Number(data.total) - Number(data.paid_amount) });
    setSupplierId((data as any).supplier_id ?? "");
    setReference((data as any).reference_number ?? "");
    setPaymentMethod(((data as any).payment_method as any) ?? "cash");
    // Blank when it was settled in full, so reopening a paid purchase doesn't
    // look like a partial payment.
    setDueDate((data as any).due_date ?? "");
    setAmountPaid(
      Number((data as any).paid_amount) < Number((data as any).total)
        ? String(purchaseMoney(data as any).supplier.amount)
        : "",
    );
    setPaidInFull(Number((data as any).paid_amount) >= Number((data as any).total));
    setPaidMissing(false);
    // The account it was paid from, or saving would move the money to the drawer.
    setPurchaseAccountId((data as any).account_id ?? null);
    setPaidApart(!!(data as any).expenses_paid_apart);
    setSavedApart(!!(data as any).expenses_paid_apart);
    setExpensesAccountId((data as any).expenses_account_id ?? null);
    setNotes((data as any).notes ?? "");
    setBillTaxLabel((data as any).bill_tax_label || "Income tax");
    setBillTaxRate((data as any).bill_tax_rate && Number((data as any).bill_tax_amount) > 0 ? String(Number((data as any).bill_tax_rate)) : "");
    setSavedAt((data as any).created_at ?? null);
    setPurchaseDay((data as any).created_at ? localDay(new Date((data as any).created_at)) : localDay(new Date()));
    setInvestorId((data as any).investor_id ?? "");
    setInvoiceImageUrl((data as any).invoice_image_url ?? null);
    setSourceType((data as any).seller_name ? "walkin" : "supplier");
    setSellerName((data as any).seller_name ?? "");
    setSellerPhone((data as any).seller_phone ?? "");
    setSellerCnic((data as any).seller_cnic ?? "");
    setCnicFrontUrl((data as any).seller_cnic_front_url ?? null);
    setCnicBackUrl((data as any).seller_cnic_back_url ?? null);
    setLines((((data as any).purchase_items ?? []) as any[]).map((it) => ({
      // The line's own id: two batches of one product are two lines, and one
      // key for both made every change to either land on both.
      key: it.id,
      product_id: it.product_id ?? "",
      variant_id: it.variant_id ?? null,
      product_name: it.product_name,
      unit_cost: Number(it.unit_cost),
      quantity: Number(it.quantity),
      // Stored with the tax inside it (lib/purchase-tax); the form shows them apart.
      expense_amount: splitCharges(it).expenses || null,
      tax_rate: Number(it.tax_rate ?? 0) || null,
      goods_total: Number(it.line_total),
      expiry_date: it.expiry_date ?? null,
      batch_no: it.batch_no ?? null,
      selling_price: it.selling_price ?? null,
      ...(it.pieces || it.detail || hasPieces(it.product_id) ? { piece: draftOf(it) } : {}),
    })));
    setHadExpenses((data.purchase_items ?? []).some((it) => splitCharges(it).expenses > 0));
    setDetails(null);
    setOpen(true);
  };

  const deletePurchase = async (id: string) => {
    const p = allPurchases.find((x) => x.id === id), owed = p ? Number(p.total) - Number(p.paid_amount ?? p.total) : 0;
    if (p && owed > 0.004 && shared(p.supplier_id, p.created_at)) {
      const why = await askReason("cancel", { party_id: p.supplier_id, created_at: p.created_at, person: suppliers.find((s) => s.id === p.supplier_id)?.name ?? "The supplier" });
      if (why === null) return;
      if (!isOnline()) return toast.error("Cancelling a purchase needs a working connection.");
      await withinDeadline(pushNow().catch(() => {}), 15_000);
      const r = await rpc<{ ok: boolean; error?: string; waiting?: boolean }>("deletePurchaseAction", id, why).catch((e) => ({ ok: false, waiting: false, error: e instanceof Error ? e.message : undefined }));
      if (sentToThem(r)) return;
      if (!r.ok) return toast.error(r.error ?? t("purchases.failed"));
      toast.success("Purchase cancelled");
      return void syncNow().catch(() => {});
    }
    const ok = await confirm({
      title: t("purchases.deletePurchase"),
      description: t("purchases.deleteConfirm"),
      variant: "destructive",
    });
    if (!ok) return;
    if (!isOnline()) return toast.error("Deleting a purchase needs a working connection — the stock and balances are reversed on the server.");
    try {
      await withinDeadline(pushNow().catch(() => {}), 15_000);
      const res = await rpc<{ ok: boolean; error?: string }>("deletePurchaseAction", id);
      if (!res.ok) return toast.error(res.error ?? t("purchases.failed"));
      // Lines still waiting to upload belong to a purchase that no longer
      // exists — the server would refuse them on every upload from now on.
      for (const q of unsentLines(await getAllQueued(), "purchase_items", id)) {
        await removeFromQueue(q.qid);
        await deleteLocal(q.table, q.recordId, false);
      }
      notifyChange("purchase_items");
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : t("purchases.failed"));
    }
    toast.success(t("common.deleted"));
    load();
  };

  const cur = currentShop?.currency ?? "USD";

  useEffect(() => { document.title = "UCU"; }, []);

  /**
   * The register reads from the local store, so a shop with no line can still
   * look up what it bought and enter today's stock. Investors and the pool
   * stay online-only — they are a funding decision, not something the counter
   * needs mid-entry, and they simply come back empty offline.
   */
  const load = useCallback(async () => {
    if (!currentShop) return;
    if (!investorsEnabled) return;
    try {
      const [investorList, poolState] = await Promise.all([
        rpc<Investor[]>("listInvestorsAction"),
        rpc<PoolLite | null>("getPoolAction"),
      ]);
      setInvestors(investorList ?? []);
      setPool(poolState ?? null);
    } catch {
      /* offline: funding options are simply unavailable until the line is back */
    }
  }, [currentShop, investorsEnabled]);

  useEffect(() => { load(); }, [load]);

  const subtotal = useMemo(() => lines.reduce((a, l) => a + goodsOfLine(l), 0), [lines]);
  const expensesTotal = useMemo(() => lines.reduce((a, l) => a + (l.expense_amount ?? 0), 0), [lines]);
  const taxTotal = useMemo(() => Math.round(lines.reduce((a, l) => a + taxOfLine(l), 0) * 100) / 100, [lines]);
  /** Tax on the whole bill (lib/purchase-tax): on goods + the lines' tax, as the supplier's invoice adds it. */
  const [billTaxLabel, setBillTaxLabel] = useState("Income tax");
  const [billTaxRate, setBillTaxRate] = useState("");
  const billTaxParts = useMemo(() => lines.map((l) => ({ goods: goodsOfLine(l), tax: taxOfLine(l) })), [lines]);
  const billTaxRateNum = Math.min(100, Math.max(0, parseFloat(billTaxRate) || 0));
  const billTax = billTaxAmount(billTaxBase(billTaxParts), billTaxRateNum);
  const purchaseTotal = Math.round((subtotal + taxTotal + expensesTotal + billTax) * 100) / 100;
  // Settings → Shop → "Expenses on purchases". Off hides the boxes, except on a
  // purchase that already has some: they must stay in its total and its cost.
  const [hadExpenses, setHadExpenses] = useState(false);
  const showExpenses = currentShop?.purchase_expenses_enabled !== false || hadExpenses;
  /** Paid to a driver or loader, so not on the supplier's bill. */
  const apartExpenses = expensesApart({ expenses_total: expensesTotal, expenses_paid_apart: paidApart && showExpenses });
  const supplierBill = Math.round((purchaseTotal - apartExpenses) * 100) / 100;
  const shopTaxRate = Number(currentShop?.purchase_tax_rate ?? 0) || null;
  /** Shops that don't use purchase tax never see the column. */
  const showTax = shopTaxRate !== null || lines.some((l) => (l.tax_rate ?? 0) > 0);
  /** Neither button pressed and no amount typed. A bill of nothing needs no answer. */
  const paidUnanswered = !paidInFull && amountPaid.trim() === "" && supplierBill > 0;
  /** Nothing handed over — the whole purchase goes on the supplier's khata. */
  const onCredit = amountPaid.trim() !== "" && (parseFloat(amountPaid) || 0) === 0;
  const purchaseOwed = (() => {
    if (amountPaid.trim() === "") return 0;
    const paid = parseFloat(amountPaid);
    if (!Number.isFinite(paid)) return 0;
    return Math.max(0, Math.round((supplierBill - paid) * 100) / 100);
  })();
  const [sharedExpense, setSharedExpense] = useState<string>("");

  /**
   * Split a shared charge (e.g. one transport bill) across the lines,
   * proportionally to each line's goods value (equally when all costs are
   * still blank). Rounded to 2dp; the rounding remainder lands on the last line.
   */
  const distributeShared = () => {
    const amount = parseFloat(sharedExpense) || 0;
    if (amount <= 0 || lines.length === 0) return;
    const values = lines.map(goodsOfLine);
    const totalValue = values.reduce((a, v) => a + v, 0);
    const shares = lines.map((_, i) =>
      totalValue > 0 ? (values[i] / totalValue) * amount : amount / lines.length,
    );
    let assigned = 0;
    const rounded = shares.map((sh, i) => {
      if (i === shares.length - 1) return Math.round((amount - assigned) * 100) / 100;
      const r = Math.round(sh * 100) / 100;
      assigned += r;
      return r;
    });
    setLines((prev) => prev.map((l, i) => ({
      ...l,
      expense_amount: Math.round(((l.expense_amount ?? 0) + rounded[i]) * 100) / 100,
    })));
    setSharedExpense("");
    toast.success(t("purchases.sharedSplit", { defaultValue: "Shared expense split across items" }));
  };

  const [variantPicker, setVariantPicker] = useState<Product | null>(null);

  const pushLine = (p: Product, v: Variant | null) => {
    const taken = lines.some((l) => l.product_id === p.id && l.variant_id === (v?.id ?? null));
    // A shop that tracks batches can receive two of one product on one bill.
    if (taken && !trackLots) return toast.error(t("purchases.alreadyAdded"));
    const display_name = v ? `${p.name} — ${v.name}` : p.name;
    setLines((prev) => [...prev, {
      key: taken ? uuid() : v ? v.id : p.id,
      product_id: p.id,
      variant_id: v?.id ?? null,
      product_name: display_name,
      unit_cost: null,
      quantity: (p as { is_service?: boolean }).is_service ? 1 : null,
      expense_amount: null,
      tax_rate: shopTaxRate,
      is_service: (p as { is_service?: boolean }).is_service,
      ...(hasPieces(p.id, p) ? { piece: { ...blankWholesale } } : {}),
    }]);
  };

  // Cafes with raw materials on (lib/cafe) pick them from their own list —
  // a menu of milk, sugar and cups beside the cakes and teas is hard to scan.
  const rawOn = usesRawMaterials(currentShop);
  // Category / Brand narrow the "Add product" list (a parent category takes its
  // sub-categories too). The lists come from the server; offline the filter
  // still offers the names the products carry, just without the tree.
  const [catalog, setCatalog] = useState<{ categories: CatalogCategory[]; brands: CatalogBrand[] }>({ categories: [], brands: [] });
  useEffect(() => {
    let live = true;
    Promise.all([
      rpc<CatalogCategory[]>("listCategoriesAction").catch(() => []),
      rpc<CatalogBrand[]>("listBrandsAction").catch(() => []),
    ]).then(([categories, brands]) => { if (live) setCatalog({ categories: categories ?? [], brands: brands ?? [] }); });
    return () => { live = false; };
  }, [currentShop?.id]);
  const catalogFilter = useCatalogFilter(products, catalog.categories, catalog.brands);
  const showCatalogFilter = catalogFilter.options.categories.length > 0 || catalogFilter.options.brands.length > 0;
  const pickerProducts = (rawOn ? products.filter((p) => p.is_sellable !== false) : products)
    .filter((p) => catalogFilter.match(p));
  const pickerMaterials = products.filter((p) => p.is_sellable === false);
  const [materialOpen, setMaterialOpen] = useState(false);
  /** A raw material made from the purchase form goes onto the purchase at once; the product row arrives with the sync. */
  const onMaterialCreated = (m: NewRawMaterial) => {
    pushLine({ id: m.id, name: m.name, price: 0, is_service: !m.tracked, is_sellable: false, variants: [] }, null);
  };
  const renderPicker = (list: Product[], label: string, searchLabel: string) => (
                    <Popover modal>
                      <PopoverTrigger asChild>
                        <Button type="button" variant="outline" size="sm" className="flex-1 sm:w-60 justify-start">
                          <Plus className="size-4 mr-2" /> {label}
                        </Button>
                      </PopoverTrigger>
                      {/* Wide, and long names wrap: pack size and grade come last in the name, so a cut-off one can't be told apart. */}
                      <PopoverContent className="w-[min(36rem,calc(100vw-2rem))] p-0" align="end">
                        <Command>
                          <CommandInput placeholder={searchLabel} autoFocus />
                          <CommandList>
                            <CommandEmpty>
                              {t("purchases.noProducts")}
                              {catalogFilter.filtered && list === pickerProducts && (
                                <span className="block text-xs mt-1">Showing only {catalogFilter.label}.</span>
                              )}
                            </CommandEmpty>
                            <CommandGroup>
                              {list.map((p) => {
                                const hasVariants = (p.variants?.length ?? 0) > 0;
                                const added = hasVariants
                                  ? lines.some((l) => l.product_id === p.id)
                                  : lines.some((l) => l.product_id === p.id);
                                return (
                                  <CommandItem
                                    key={p.id}
                                    value={`${p.name}`}
                                    onSelect={() => addLine(p.id)}
                                    disabled={!hasVariants && added && !trackLots}
                                  >
                                    {added ? (
                                      <Check className="size-4 shrink-0 mr-2 text-primary" />
                                    ) : (
                                      <Plus className="size-4 shrink-0 mr-2 text-muted-foreground" />
                                    )}
                                    <span className="min-w-0 break-words">{p.name}</span>
                                    {hasVariants && (
                                      <span className="ml-auto shrink-0 pl-2 text-xs text-muted-foreground">({p.variants!.length})</span>
                                    )}
                                  </CommandItem>
                                );
                              })}
                            </CommandGroup>
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
  );

  /**
   * Create a product without leaving the purchase form, then drop it straight
   * onto the purchase as a line item. Written to the local store (and queued
   * for sync) so it works offline and shows in the picker immediately.
   */
  const saveNewProduct = async () => {
    if (!currentShop) return;
    const name = (newProduct.name ?? "").trim();
    if (!name) return toast.error(t("products.nameRequired", { defaultValue: "Product name is required" }));
    const wantsVariants = !!newProduct.hasVariants;
    const draftVariants = (newProduct.variants ?? []).map((v) => ({ ...v, name: (v.name ?? "").trim() }));
    if (wantsVariants) {
      if (draftVariants.length === 0) return toast.error(t("products.variantsRequired", { defaultValue: "Add at least one variant" }));
      if (draftVariants.some((v) => !v.name)) return toast.error(t("products.variantNameRequired", { defaultValue: "Every variant needs a name" }));
    }
    const price = Number(newProduct.price) || 0;
    const lowStock = Number(newProduct.low_stock_threshold) || 5;
    setSavingProduct(true);
    try {
      const now = new Date().toISOString();
      const id = uuid();
      const sku = (newProduct.sku ?? "").trim() || generateSku(name);
      await upsertLocal("products", {
        id,
        shop_id: currentShop.id,
        name,
        sku,
        barcode: (newProduct.barcode ?? "").trim() || generateBarcode(),
        category: null,
        category_id: newProduct.category_id ?? null,
        brand: null,
        brand_id: newProduct.brand_id ?? null,
        price,
        ...clothPricesToSave(currentShop, newProduct),
        stock: 0,
        low_stock_threshold: lowStock,
        unit: (newProduct.unit ?? "").trim() || (isCloth(currentShop) ? "meter" : "pcs"),
        imei1: wantsVariants ? null : ((newProduct.imei1 ?? "") || null),
        tracks_imei: newProduct.tracks_imei !== false,
        imei2: wantsVariants ? null : ((newProduct.imei2 ?? "") || null),
        is_active: true,
        updated_at: now,
        created_at: now,
      }, true);

      const createdVariants: Variant[] = [];
      for (let i = 0; i < draftVariants.length; i++) {
        const v = draftVariants[i];
        const vid = uuid();
        const row = {
          id: vid,
          product_id: id,
          shop_id: currentShop.id,
          name: v.name,
          sku: (v.sku ?? "").trim() || generateSku(`${name} ${v.name}`),
          barcode: (v.barcode ?? "").trim() || generateBarcode(),
          price_override: v.price_override == null || (v.price_override as unknown as string) === "" ? null : Number(v.price_override),
          low_stock_threshold: lowStock,
          sort_order: i,
          imei1: v.imei1?.toString().trim() || null,
          imei2: v.imei2?.toString().trim() || null,
          stock: 0,
          is_active: true,
          updated_at: now,
        };
        await upsertLocal("product_variants", row, true);
        createdVariants.push({
          id: vid, product_id: id, name: row.name, sku: row.sku,
          barcode: row.barcode, price_override: row.price_override, stock: 0,
        } as Variant);
      }
      notifyChange("products");

      const created = { id, name, price, variants: createdVariants } as Product;
      setNewProduct({ ...blankProduct });
      setProductOpen(false);
      toast.success(t("products.saved", { defaultValue: "Product added" }));
      // With variants, let the user pick which one they actually bought —
      // same flow as adding an existing variant product to a purchase.
      if (createdVariants.length > 0) setVariantPicker(created);
      else pushLine(created, null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to add product");
    } finally {
      setSavingProduct(false);
    }
  };

  const addLine = (productId: string) => {
    const p = products.find((x) => x.id === productId);
    if (!p) return;
    if ((p.variants?.length ?? 0) > 0) {
      setVariantPicker(p);
    } else {
      pushLine(p, null);
    }
  };

  /** Create a batch on the fly and drop it straight onto the purchase. */
  const saveNewBatch = async () => {
    if (!batchFor) return;
    const batch_no = newBatch.batch_no.trim();
    if (!batch_no) return toast.error("Enter a batch number");
    setSavingBatch(true);
    try {
      const res = await rpc<{ ok: boolean; variant?: any; error?: string }>("createBatchAction", batchFor.id, {
        batch_no,
        expiry_date: newBatch.expiry_date || null,
        price: newBatch.price === "" ? null : Number(newBatch.price),
      });
      if (!res.ok || !res.variant) return toast.error(res.error ?? "Failed to add batch");
      const created = { ...res.variant, product_id: batchFor.id } as Variant;
      pushLine(batchFor, created);
      setNewBatch({ batch_no: "", expiry_date: "", price: "" });
      setBatchFor(null);
      setVariantPicker(null);
      toast.success(`Batch ${batch_no} added`);
      load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to add batch");
    } finally {
      setSavingBatch(false);
    }
  };

  const updateLine = (key: string, patch: Partial<Line>) => {
    // Typing the cost or quantity by hand means the arithmetic decides again.
    // Metres typed by hand are no longer what the detail came to.
    const metersTyped = "quantity" in patch && !("piece" in patch);
    const typedByHand = ("unit_cost" in patch || "quantity" in patch) && !("goods_total" in patch);
    setLines((prev) => prev.map((l) => l.key === key ? { ...l, ...patch, ...(typedByHand ? { goods_total: null } : {}), ...(metersTyped && l.piece ? { piece: { ...l.piece, meters: String(patch.quantity ?? ""), meters_auto: false } } : {}) } : l));
  };

  const removeLine = (key: string) => setLines((prev) => prev.filter((l) => l.key !== key));

  const reset = () => {
    setEditingId(null);
    setSupplierId(""); setInvestorId(""); setReference(generateReference()); setPaymentMethod("cash"); setNotes(""); setLines([]);
    setAmountPaid(""); setPaidInFull(false); setPaidMissing(false);
    // The next purchase starts on the drawer, not on the edited one's account.
    if (editingId) setPurchaseAccountId(null);
    setPaidApart(false); setSavedApart(false); setExpensesAccountId(null);
    setDueDate("");
    setSharedExpense("");
    setHadExpenses(false);
    setBillTaxLabel("Income tax"); setBillTaxRate("");
    setSavedAt(null);
    setPurchaseDay(localDay(new Date()));
    setInvoiceImageUrl(null);
    setSourceType("supplier");
    setSellerName(""); setSellerPhone(""); setSellerCnic("");
    setCnicFrontUrl(null); setCnicBackUrl(null);
  };

  const handleInvoiceUpload = async (file: File) => {
    if (!currentShop) return;
    if (file.size > 5 * 1024 * 1024) return toast.error(t("purchases.imageTooLarge"));
    setUploadingImage(true);
    try {
      const url = await uploadInvoiceImage(file);
      setInvoiceImageUrl(url);
      toast.success(t("purchases.imageUploaded"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("purchases.failed"));
    } finally {
      setUploadingImage(false);
    }
  };

  /** Upload a CNIC photo (front or back) for a walk-in seller. */
  const handleCnicUpload = async (file: File, side: "front" | "back") => {
    if (!currentShop) return;
    if (file.size > 5 * 1024 * 1024) return toast.error(t("purchases.imageTooLarge"));
    setUploadingCnic(side);
    try {
      const url = await uploadCnicImage(file);
      if (side === "front") setCnicFrontUrl(url); else setCnicBackUrl(url);
      toast.success(t("purchases.imageUploaded"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("purchases.failed"));
    } finally {
      setUploadingCnic(null);
    }
  };

  const save = async () => {
    if (!user || !currentShop) return;
    if (sourceType === "walkin" && !sellerName.trim()) return toast.error("Seller name is required for walk-in purchases");
    if (lines.length === 0) return toast.error(t("purchases.addAtLeastOne"));
    if (!purchaseDay) return toast.error("Enter the purchase date");
    if (lines.some((l) => l.quantity == null || l.quantity <= 0 || l.unit_cost == null || l.unit_cost < 0)) return toast.error(t("purchases.invalidLine"));
    if (paidUnanswered) {
      setPaidMissing(true);
      paidChoiceRef.current?.scrollIntoView({ block: "center" });
      paidChoiceRef.current?.querySelector("button")?.focus({ preventScroll: true });
      return toast.error("Was this bill paid in full, or is it on credit?");
    }
    /** The new purchase's id, for linking a Roznamcha line to it. */
    let createdId: string | undefined;
    setBusy(true);

    const walkin = sourceType === "walkin";
    const billShares = spreadBillTax(billTaxParts, billTax);
    const input = {
      supplier_id: walkin ? null : supplierId || null,
      investor_id: investorsEnabled ? investorId || null : null,
      reference_number: reference || null,
      payment_method: paymentMethod,
      amount_paid: amountPaid.trim() === "" ? null : Math.round(((parseFloat(amountPaid) || 0) + apartExpenses) * 100) / 100,
      expenses_paid_apart: apartExpenses > 0,
      expenses_account_id: apartExpenses > 0 ? expensesAccountId : null,
      due_date: purchaseOwed > 0 && dueDate ? dueDate : null,
      account_id: purchaseAccountId,
      purchased_at: purchaseInstant(purchaseDay, savedAt),
      notes: notes || null,
      bill_tax_label: billTax > 0 ? billTaxLabel.trim() || "Tax" : null,
      bill_tax_rate: billTax > 0 ? billTaxRateNum : null,
      bill_tax_amount: billTax,
      invoice_image_url: invoiceImageUrl,
      seller_name: walkin ? sellerName.trim() : null,
      seller_phone: walkin ? sellerPhone.trim() || null : null,
      seller_cnic: walkin ? sellerCnic.trim() || null : null,
      seller_cnic_front_url: walkin ? cnicFrontUrl : null,
      seller_cnic_back_url: walkin ? cnicBackUrl : null,
      // The bill's tax is spread over the lines, inside their tax and expenses,
      // so landed cost counts it (lib/purchase-tax).
      items: lines.map((l, i) => ({
        product_id: l.product_id || null,
        variant_id: l.variant_id || null,
        product_name: l.product_name,
        unit_cost: l.unit_cost ?? 0,
        quantity: l.quantity as number,
        // Tax rides inside the expenses, where every cost figure reads it.
        expense_amount: Math.round(((l.expense_amount ?? 0) + taxOfLine(l) + billShares[i]) * 100) / 100,
        tax_rate: l.tax_rate ?? 0,
        tax_amount: Math.round((taxOfLine(l) + billShares[i]) * 100) / 100,
        line_total: l.goods_total ?? null,
        // Sent only while the shop tracks lots, as on the web.
        ...(trackLots
          ? {
              expiry_date: l.expiry_date || null,
              batch_no: l.batch_no?.trim() || null,
              selling_price: l.selling_price ?? null,
            }
          : {}),
        ...(l.piece ? { pieces: null, detail: null, ...pieceColumns({ cloth: "wholesale", piece: l.piece }) } : {}),
      })),
    };
    // Editing rebuilds stock, the supplier's khata and any investor holding
    // server-side, so it needs a connection — the same rule as editing a bill.
    if (editingId && !isOnline()) {
      setBusy(false);
      return toast.error(
        navigator.onLine
          ? "The connection is too slow to edit a purchase right now — the stock and balances are rebuilt on the server. Try again in a moment."
          : "Editing a purchase needs a connection — the stock and balances are rebuilt on the server.",
      );
    }

    try {
      if (editingId) {
        // The server must hold anything this purchase points at that was made
        // on this till (a new product) — upload first, but never wait forever.
        await withinDeadline(pushNow().catch(() => {}), 15_000);
        const why = purchaseOwed > 0 || editedOwed.owed > 0.004
          ? await askReason("change", { party_id: editedOwed.supplier, created_at: savedAt, person: suppliers.find((s) => s.id === editedOwed.supplier)?.name ?? "The supplier" }) : "";
        if (why === null) return;
        const res = await rpc<{ ok: boolean; error?: string; waiting?: boolean }>("updatePurchaseAction", editingId, input, why);
        if (sentToThem(res)) { setOpen(false); reset(); return; }
        if (!res.ok) return toast.error(res.error ?? t("purchases.failed"));
      } else {
        // ⚠️ A NEW purchase is always saved on this terminal first and uploaded
        // in the background — online or not. It used to go to the server and
        // wait, so a weak line held the form for minutes (NIAZ OIL SWAT). The
        // push route finishes everything createPurchaseAction would have: the
        // stock (purchase_items), the supplier's khata, the cash out of the
        // account and investor funding.
        if (!currentShop || !user) return;
        const purchaseId = uuid();
        createdId = purchaseId;
        const now = new Date().toISOString();
        // Same rule as the server: a typed line total is kept while it fits.
        const goodsOf = (l: (typeof input.items)[number]) => lineGoodsTotal(l.unit_cost, l.quantity ?? 0, l.line_total);
        const { subtotal: goods, tax, expenses, total: grand } = purchaseTotals(
          input.items.map((l) => ({ goods: goodsOf(l), expense_amount: l.expense_amount, tax_amount: l.tax_amount })),
        );
        const paidNow = storedPaid(grand, input.amount_paid, input.expenses_paid_apart ? expenses : 0);

        await upsertLocal("purchases", {
          id: purchaseId,
          shop_id: currentShop.id,
          created_by: user.id,
          supplier_id: input.supplier_id,
          investor_id: input.investor_id ?? null,
          reference_number: input.reference_number,
          subtotal: goods,
          tax,
          expenses_total: expenses,
          total: grand,
          paid_amount: paidNow,
          // The push route puts it on the supplier's khata row it raises.
          due_date: input.due_date,
          payment_method: input.payment_method,
          account_id: input.account_id,
          expenses_paid_apart: input.expenses_paid_apart,
          expenses_account_id: input.expenses_account_id,
          notes: input.notes,
          bill_tax_label: input.bill_tax_label,
          bill_tax_rate: input.bill_tax_rate,
          bill_tax_amount: input.bill_tax_amount,
          invoice_image_url: input.invoice_image_url,
          seller_name: input.seller_name,
          seller_phone: input.seller_phone,
          seller_cnic: input.seller_cnic,
          seller_cnic_front_url: input.seller_cnic_front_url,
          seller_cnic_back_url: input.seller_cnic_back_url,
          // The purchase date; the push route keeps it (purchases sync on updated_at).
          created_at: input.purchased_at,
        }, true);
        for (const l of input.items) {
          await upsertLocal("purchase_items", {
            id: uuid(),
            purchase_id: purchaseId,
            product_id: l.product_id,
            variant_id: l.variant_id,
            product_name: l.product_name,
            unit_cost: l.unit_cost,
            quantity: l.quantity,
            expense_amount: l.expense_amount ?? 0,
            tax_rate: l.tax_rate,
            tax_amount: l.tax_amount,
            line_total: goodsOf(l),
            // Plain columns; the push route raises the lot from the line.
            ...(trackLots
              ? { expiry_date: l.expiry_date ?? null, batch_no: l.batch_no ?? null, selling_price: l.selling_price ?? null }
              : {}),
            ...("pieces" in l ? { pieces: l.pieces ?? null, detail: l.detail ?? null } : {}),
            created_at: now,
          }, true);
        }
        notifyChange("purchases");
        notifyChange("purchase_items");
        if (!isOnline()) toast.info("Saved on this terminal — stock and balances update when it syncs.");
      }
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : t("purchases.failed"));
    } finally {
      setBusy(false);
    }
    toast.success(editingId ? t("purchases.purchaseUpdated") : t("purchases.saved"));
    // Neither of these may hold the form: they run after it has closed.
    if (createdId && daybook.entry) void daybook.link(createdId, `Purchase ${reference || ""}`.trim());
    // Made from a purchase order: that order has now been received. The order
    // lives on the server, and so must the purchase before it can be pointed
    // at — so this waits for the upload, in the background.
    if (createdId && fromPo) {
      const po = fromPo;
      const purchaseId = createdId;
      void (async () => {
        try {
          await pushNow();
          const marked = await rpc<{ ok: boolean; error?: string }>("markPurchaseOrderReceivedAction", po.id, purchaseId);
          if (marked.ok) toast.success(`${po.number} marked received`);
          else toast.error(marked.error ?? `${po.number} couldn't be marked received`);
        } catch {
          toast.error(`Saved, but ${po.number} couldn't be marked received — do it from Purchase orders when you're online`);
        }
      })();
      setFromPo(null);
    }
    // Upload now rather than on the next background tick.
    if (!editingId) void pushNow().catch(() => {});
    setOpen(false);
    reset();
    load();
  };

  const saveNewInvestor = async () => {
    if (!newInvestor.name.trim()) return toast.error(t("purchases.nameRequired"));
    try {
      const res = await rpc<{ ok: boolean; id?: string; error?: string }>("saveInvestorAction", {
        name: newInvestor.name.trim(),
        phone: newInvestor.phone.trim() || null,
        initial_amount: parseFloat(newInvestor.amount) || 0,
      });
      if (!res.ok || !res.id) return toast.error(res.error ?? t("purchases.failed"));
      toast.success(t("investors.added", { defaultValue: "Investor added" }));
      setInvestorOpen(false);
      setNewInvestor({ name: "", phone: "", amount: "" });
      const list = await rpc<Investor[]>("listInvestorsAction");
      setInvestors(list ?? []);
      setInvestorId(res.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("purchases.failed"));
    }
  };

  const saveSupplier = async () => {
    if (!currentShop || !newSupplier.name.trim()) return toast.error(t("purchases.nameRequired"));
    const name = newSupplier.name.trim();

    // Same name or phone as anyone on this till — customer or supplier? A
    // supplier already there can simply be picked; a customer-only match is
    // only a warning. Checked locally, so it works offline.
    const matches = findDuplicateParties(allParties, { name, phone: newSupplier.phone || null });
    const decision = await confirmDuplicates(matches, { canUse: (m) => m.is_seller, noun: "supplier" });
    if (decision === "cancel") return;
    if (decision !== "create") {
      setSupplierId(decision.use.id);
      setNewSupplier({ name: "", phone: "", email: "", notes: "" });
      setSupplierOpen(false);
      return;
    }

    // ⚠️ Saved on this terminal and uploaded in the background. It used to be
    // created on the server first, so a weak or dead line stopped the purchase
    // right here. The supplier is in the dropdown and selected at once.
    let supplier: Supplier;
    try {
      supplier = await createLocalParty(currentShop.id, {
        name,
        phone: newSupplier.phone || null,
        email: newSupplier.email || null,
        notes: newSupplier.notes || null,
        roles: { is_supplier: true },
      });
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : t("purchases.failed"));
    }
    toast.success(t("purchases.supplierAdded"));
    setNewSupplier({ name: "", phone: "", email: "", notes: "" });
    setSupplierOpen(false);
    setSupplierId(supplier.id);
  };

  const onPurchaseDialogChange = (o: boolean) => {
    setOpen(o);
    if (!o) { reset(); daybook.abandon(); setFromPo(null); }
    else if (!editingId) {
      if (!reference) setReference(generateReference());
      // Today, read when the form opens — a till left open overnight would
      // otherwise date the purchase yesterday.
      setPurchaseDay(localDay(new Date()));
      // Pool mode: new purchases draw from the shared pool by default.
      if (investorsEnabled && pool && pool.cash > 0) setInvestorId(pool.id);
    }
  };

  useAddNew({ purchase: () => { reset(); onPurchaseDialogChange(true); } });

  // "Convert to purchase" on a purchase order lands here as ?from_po=<id>: open
  // the form filled from the order. The order is marked received on save.
  const [fromPo, setFromPo] = useState<{ id: string; number: string } | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const fromPoId = searchParams.get("from_po");
  useEffect(() => {
    if (!fromPoId) return;
    // ⚠️ HashRouter: the query lives in the fragment, so clear it through the
    // router — history.replaceState would drop the hash and leave the page.
    setSearchParams((prev) => { const next = new URLSearchParams(prev); next.delete("from_po"); return next; }, { replace: true });
    void (async () => {
      let po: PurchaseOrderDto | null = null;
      try { po = await rpc<PurchaseOrderDto | null>("getPurchaseOrderAction", fromPoId); } catch { /* handled below */ }
      if (!po) return toast.error("Purchase order not found — are you online?");
      if (po.status !== "open") return toast.error(`${po.number} is already ${po.status}`);
      reset();
      onPurchaseDialogChange(true);
      setFromPo({ id: po.id, number: po.number });
      if (po.supplier_id) setPendingSupplier(po.supplier_id);
      else {
        // A supplier typed on the order but not on the register: a walk-in seller.
        setSourceType("walkin");
        setSellerName(po.supplier_name);
        setSellerPhone(po.supplier_phone ?? "");
      }
      setReference(po.number);
      setNotes(po.notes ? `From ${po.number} — ${po.notes}` : `From ${po.number}`);
      const known = po.items.filter((i) => i.product_id);
      setLines(known.map((i) => ({
        key: i.variant_id ?? i.product_id!,
        product_id: i.product_id!,
        variant_id: i.variant_id,
        product_name: i.product_name,
        unit_cost: i.unit_cost || null,
        quantity: i.quantity,
        expense_amount: null,
        tax_rate: Number(currentShop?.purchase_tax_rate ?? 0) || null,
        ...(hasPieces(i.product_id) ? { piece: draftOf({ quantity: i.quantity }) } : {}),
      })));
      const typed = po.items.length - known.length;
      if (typed > 0) toast.warning(`${typed} item${typed === 1 ? " isn't" : "s aren't"} in your products yet — add ${typed === 1 ? "it" : "them"} to the purchase by hand`);
    })();
    // Runs when an order arrives in the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromPoId]);

  // A Roznamcha line raised as a purchase: open the form with the supplier
  // (when they are on the register) and the line's wording in the notes; the
  // goods themselves are picked as usual, since a daybook line names no product.
  const [pendingSupplier, setPendingSupplier] = useState<string | null>(null);
  useEffect(() => {
    if (!pendingSupplier || suppliers.length === 0) return;
    if (suppliers.some((x) => x.id === pendingSupplier)) setSupplierId(pendingSupplier);
    setPendingSupplier(null);
  }, [pendingSupplier, suppliers]);
  const daybook = useDaybookHandoff({
    purchase: (e) => {
      reset();
      onPurchaseDialogChange(true);
      if (e.party_id) setPendingSupplier(e.party_id);
      const what = [
        e.kind === "material" ? `${e.quantity ? `${Number(Number(e.quantity).toFixed(3))}${e.unit ? ` ${e.unit}` : ""} ` : ""}${e.description ?? ""}`.trim() : null,
        e.kind === "money" && e.amount ? `Paid ${e.amount}` : null,
        e.notes,
      ].filter(Boolean).join(" — ");
      setNotes(`Roznamcha #${e.number} · ${e.party_name}${what ? ` — ${what}` : ""}`);
    },
  });

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <PackageOpen className="size-6 text-primary" /> {t("purchases.title")}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">{t("purchases.subtitle")}</p>
        </div>
        <div className="flex gap-2">
          <Dialog open={supplierOpen} onOpenChange={setSupplierOpen}>
            <DialogTrigger asChild>
              <Button variant="outline"><Truck className="size-4 mr-2" /> {t("purchases.addSupplier")}</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>{t("purchases.newSupplier")}</DialogTitle></DialogHeader>
              <div className="space-y-3 py-2">
                <div className="space-y-1.5"><Label>{t("common.name")}</Label>
                  <Input value={newSupplier.name} onChange={(e) => setNewSupplier({ ...newSupplier, name: e.target.value })} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5"><Label>{t("common.phone")}</Label>
                    <PhoneInput value={newSupplier.phone} onChange={(e) => setNewSupplier({ ...newSupplier, phone: e.target.value })} /></div>
                  <div className="space-y-1.5"><Label>{t("common.email")}</Label>
                    <Input type="email" value={newSupplier.email} onChange={(e) => setNewSupplier({ ...newSupplier, email: e.target.value })} /></div>
                </div>
                <div className="space-y-1.5"><Label>{t("common.notes")}</Label>
                  <Textarea rows={2} value={newSupplier.notes} onChange={(e) => setNewSupplier({ ...newSupplier, notes: e.target.value })} /></div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSupplierOpen(false)}>{t("common.cancel")}</Button>
                <Button onClick={saveSupplier}>{t("common.save")}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          {/* Stock a brand-new batch of an existing medicine without leaving the form. */}
          {materialOpen && (
            <NewRawMaterialDialog
              create={(input) => rpc("createRawMaterialAction", input)}
              onClose={() => setMaterialOpen(false)}
              onCreated={onMaterialCreated}
            />
          )}
          <Dialog open={!!batchFor} onOpenChange={(o) => !o && setBatchFor(null)}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader><DialogTitle>New batch — {batchFor?.name}</DialogTitle></DialogHeader>
              <div className="space-y-3 py-2">
                <div className="space-y-1.5">
                  <Label>Batch no. *</Label>
                  <Input
                    autoFocus
                    value={newBatch.batch_no}
                    onChange={(e) => setNewBatch({ ...newBatch, batch_no: e.target.value })}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void saveNewBatch(); } }}
                    placeholder="e.g. A-123"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Expiry</Label>
                    <DateInput value={newBatch.expiry_date} onChange={(e) => setNewBatch({ ...newBatch, expiry_date: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Sale price</Label>
                    <Input
                      type="number" step="0.01" min="0" inputMode="decimal"
                      value={newBatch.price}
                      onChange={(e) => setNewBatch({ ...newBatch, price: e.target.value })}
                      placeholder={String(batchFor?.price ?? 0)}
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Leave the price blank to sell this batch at the product&apos;s normal price. Enter your
                  cost and quantity on the purchase line after adding it.
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setBatchFor(null)} disabled={savingBatch}>{t("common.cancel")}</Button>
                <Button onClick={saveNewBatch} disabled={savingBatch}>
                  {savingBatch ? t("common.saving") : "Add to purchase"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Full product form, same fields as the Products page. */}
          <Dialog open={productOpen} onOpenChange={setProductOpen}>
            <DialogContent className="sm:max-w-5xl max-h-[92vh] overflow-y-auto">
              <DialogHeader><DialogTitle>{t("products.newProduct")}</DialogTitle></DialogHeader>
              <ProductFormFields value={newProduct} onChange={setNewProduct} />
              <p className="text-xs text-muted-foreground">
                Stock comes from this purchase. The product is added to your catalog and dropped onto this purchase.
              </p>
              <DialogFooter>
                <Button variant="outline" onClick={() => setProductOpen(false)} disabled={savingProduct}>{t("common.cancel")}</Button>
                <Button onClick={saveNewProduct} disabled={savingProduct}>
                  {savingProduct ? t("common.saving") : "Add to purchase"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Dialog open={investorOpen} onOpenChange={setInvestorOpen}>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader><DialogTitle>{t("investors.add", { defaultValue: "Add investor" })}</DialogTitle></DialogHeader>
              <div className="space-y-3 py-2">
                <div className="space-y-1.5"><Label>{t("common.name")} *</Label>
                  <Input value={newInvestor.name} onChange={(e) => setNewInvestor({ ...newInvestor, name: e.target.value })} /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5"><Label>{t("common.phone")}</Label>
                    <PhoneInput value={newInvestor.phone} onChange={(e) => setNewInvestor({ ...newInvestor, phone: e.target.value })} /></div>
                  <div className="space-y-1.5"><Label>{t("investors.openingInvestment", { defaultValue: "Opening investment" })}</Label>
                    <Input type="number" min="0" step="0.01" placeholder="0.00" value={newInvestor.amount}
                      onChange={(e) => setNewInvestor({ ...newInvestor, amount: e.target.value })} /></div>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setInvestorOpen(false)}>{t("common.cancel")}</Button>
                <Button onClick={saveNewInvestor}>{t("common.save")}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Dialog open={open} onOpenChange={onPurchaseDialogChange}>
            <DialogTrigger asChild>
              <Button><Plus className="size-4 mr-2" /> {t("purchases.newPurchase")}</Button>
            </DialogTrigger>
            <DialogContent data-add-new="purchase" className="sm:max-w-6xl max-h-[calc(100dvh-1rem)] flex flex-col">
              <DialogHeader>
                <DialogTitle>{editingId ? t("purchases.editPurchase") : t("purchases.recordPurchase")}</DialogTitle>
                {fromPo && !editingId && (
                  <p className="text-xs text-muted-foreground">
                    From purchase order <span className="font-mono font-semibold">{fromPo.number}</span> — change anything that arrived differently, then save.
                  </p>
                )}
              </DialogHeader>
              <div className="space-y-4 py-2 overflow-y-auto flex-1 -mx-4 sm:-mx-6 px-4 sm:px-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label>Purchase from</Label>
                    <Select value={sourceType} onValueChange={(v) => setSourceType(v as "supplier" | "walkin")}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="supplier">Supplier</SelectItem>
                        <SelectItem value="walkin">Walk-in seller (person)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("purchases.reference")}</Label>
                    <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder={t("purchases.referencePlaceholder")} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("purchases.date", { defaultValue: "Purchase date" })}</Label>
                    <DateInput value={purchaseDay} onChange={(e) => setPurchaseDay(e.target.value)} />
                  </div>
                </div>

                {sourceType === "supplier" ? (
                  <div className="space-y-1.5">
                    <Label>{t("purchases.supplier")}</Label>
                    <div className="flex gap-2">
                      <PartySelect
                        value={supplierId}
                        onChange={setSupplierId}
                        options={suppliers}
                        placeholder={t("purchases.supplierNone")}
                        emptyLabel={t("purchases.supplierNone")}
                        className="flex-1 min-w-0"
                      />
                      <Button type="button" variant="outline" size="icon" onClick={() => setSupplierOpen(true)} title={t("purchases.addSupplier")}>
                        <Plus className="size-4" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border bg-muted/20 p-3 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1.5">
                        <Label>Seller name *</Label>
                        <Input value={sellerName} onChange={(e) => setSellerName(e.target.value)} placeholder="Full name" />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Phone</Label>
                        <PhoneInput value={sellerPhone} onChange={(e) => setSellerPhone(e.target.value)} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>CNIC (optional)</Label>
                        <Input value={sellerCnic} onChange={(e) => setSellerCnic(e.target.value)} placeholder="XXXXX-XXXXXXX-X" inputMode="numeric" />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <Label>CNIC front photo (optional)</Label>
                        {cnicFrontUrl ? (
                          <div className="flex items-center gap-3">
                            <img src={cnicFrontUrl} alt="CNIC front" className="h-16 rounded border object-contain" />
                            <Button type="button" variant="outline" size="sm" onClick={() => setCnicFrontUrl(null)}>
                              <X className="size-4 mr-1" /> {t("common.remove")}
                            </Button>
                          </div>
                        ) : (
                          <Input type="file" accept="image/*" capture="environment" disabled={uploadingCnic === "front"}
                            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleCnicUpload(f, "front"); e.target.value = ""; }} />
                        )}
                        {uploadingCnic === "front" && <p className="text-xs text-muted-foreground">{t("common.uploading")}…</p>}
                      </div>
                      <div className="space-y-1.5">
                        <Label>CNIC back photo (optional)</Label>
                        {cnicBackUrl ? (
                          <div className="flex items-center gap-3">
                            <img src={cnicBackUrl} alt="CNIC back" className="h-16 rounded border object-contain" />
                            <Button type="button" variant="outline" size="sm" onClick={() => setCnicBackUrl(null)}>
                              <X className="size-4 mr-1" /> {t("common.remove")}
                            </Button>
                          </div>
                        ) : (
                          <Input type="file" accept="image/*" capture="environment" disabled={uploadingCnic === "back"}
                            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleCnicUpload(f, "back"); e.target.value = ""; }} />
                        )}
                        {uploadingCnic === "back" && <p className="text-xs text-muted-foreground">{t("common.uploading")}…</p>}
                      </div>
                    </div>
                  </div>
                )}

                {investorsEnabled && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>{t("investors.fundedBy", { defaultValue: "Funded by investor" })}</Label>
                      <div className="flex gap-2">
                        <Select value={investorId || "__none__"} onValueChange={(v) => setInvestorId(v === "__none__" ? "" : v)}>
                          <SelectTrigger className="flex-1"><SelectValue placeholder={t("investors.shopMoney", { defaultValue: "Shop money (no investor)" })} /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">{t("investors.shopMoney", { defaultValue: "Shop money (no investor)" })}</SelectItem>
                            {pool && (
                              <SelectItem value={pool.id}>
                                {t("investors.sharedPool", { defaultValue: "Shared pool" })} · {formatMoney(pool.cash, cur)}
                              </SelectItem>
                            )}
                            {investors.map((inv) => (
                              <SelectItem key={inv.id} value={inv.id}>
                                {inv.name} · {formatMoney(inv.balance, cur)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Button type="button" variant="outline" size="icon" onClick={() => setInvestorOpen(true)} title={t("investors.add", { defaultValue: "Add investor" })}>
                          <Plus className="size-4" />
                        </Button>
                      </div>
                      {investorId && (
                        <p className="text-[11px] text-muted-foreground">
                          {t("investors.purchaseHint", { defaultValue: "The purchase total is deducted from this investor's balance; sales of this stock pay them back." })}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  {showCatalogFilter && (
                    <div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed p-2">
                      <span className="text-xs text-muted-foreground self-center me-1">Add products from</span>
                      <CatalogFilterBar state={catalogFilter} />
                      {catalogFilter.filtered && (
                        <span className="text-xs text-muted-foreground self-center">
                          {pickerProducts.length} product{pickerProducts.length === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <Label>{t("purchases.items")}</Label>
                    <div className="flex gap-2 w-full sm:w-auto">
                    {renderPicker(pickerProducts, t("purchases.addProductPlaceholder"), t("purchases.searchProducts"))}
                    {rawOn && renderPicker(pickerMaterials, "Add material", "Search materials…")}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0"
                      title="Create a new product"
                      onClick={() => setProductOpen(true)}
                    >
                      <PackageOpen className="size-4 sm:mr-1.5" />
                      <span className="hidden sm:inline">New product</span>
                    </Button>
                    {rawOn && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="shrink-0"
                        title="Add a new raw material"
                        onClick={() => setMaterialOpen(true)}
                      >
                        <Wheat className="size-4 sm:mr-1.5" />
                        <span className="hidden sm:inline">New material</span>
                      </Button>
                    )}
                    </div>
                  </div>
                  {/* Desktop table */}
                  <div className="hidden sm:block border rounded-lg overflow-auto max-h-80">
                    <Table className="min-w-[600px]">
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("purchases.productCol")}</TableHead>
                          <TableHead className="w-32">{t("purchases.unitCost")}</TableHead>
                          <TableHead className="w-24">{t("purchases.qty")}</TableHead>
                          {showTax && <TableHead className="w-20">{t("common.tax")} %</TableHead>}
                          {showExpenses && <TableHead className="w-32">{t("purchases.expenses", { defaultValue: "Expenses" })}</TableHead>}
                          <TableHead className="w-32 text-end">{t("purchases.lineTotal")}</TableHead>
                          <TableHead className="w-10"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {lines.length === 0 ? (
                          <TableRow><TableCell colSpan={5 + (showTax ? 1 : 0) + (showExpenses ? 1 : 0)} className="text-center text-muted-foreground py-6 text-sm">{t("purchases.addProductFirst")}</TableCell></TableRow>
                        ) : lines.flatMap((l) => [
                          <TableRow key={l.key}>
                            <TableCell className="font-medium">{l.product_name}</TableCell>
                            <TableCell className="p-2">
                              <Input type="number" inputMode="decimal" step="0.01" placeholder="0.00" value={l.unit_cost ?? ""}
                                className="h-9 px-2 text-sm tabular-nums"
                                onChange={(e) => {
                                  const v = e.target.value;
                                  updateLine(l.key, { unit_cost: v === "" ? null : (parseFloat(v) || 0) });
                                }} />
                            </TableCell>
                            <TableCell className="p-2">
                              {l.is_service ? (
                                <span className="text-xs text-muted-foreground">—</span>
                              ) : (
                                <Input type="number" inputMode="decimal" step="any" placeholder="Qty" value={l.quantity ?? ""}
                                  className="h-9 px-2 text-sm tabular-nums"
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    updateLine(l.key, { quantity: v === "" ? null : (parseFloat(v) || 0) });
                                  }} />
                              )}
                            </TableCell>
                            {showTax && (
                              <TableCell className="p-2">
                                <Input type="number" inputMode="decimal" step="0.01" min="0" max="100" placeholder="0" value={l.tax_rate ?? ""}
                                  className="h-9 px-2 text-sm tabular-nums"
                                  aria-label={`Purchase tax % on ${l.product_name}`}
                                  title={`Tax ${formatMoney(taxOfLine(l), cur)}`}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    updateLine(l.key, { tax_rate: v === "" ? null : Math.min(100, Math.max(0, parseFloat(v) || 0)) });
                                  }} />
                              </TableCell>
                            )}
                            {showExpenses && (
                              <TableCell className="p-2">
                                <Input type="number" inputMode="decimal" step="0.01" placeholder="0.00" value={l.expense_amount ?? ""}
                                  className="h-9 px-2 text-sm tabular-nums"
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    updateLine(l.key, { expense_amount: v === "" ? null : (parseFloat(v) || 0) });
                                  }} />
                              </TableCell>
                            )}
                            <TableCell className="p-2 text-end tabular-nums">
                              {l.is_service ? formatMoney(totalOfLine(l), cur) : (
                                <LineTotalInput line={l} className="h-9 px-2 text-sm tabular-nums text-end"
                                  onTotal={(patch) => updateLine(l.key, patch)} />
                              )}
                            </TableCell>
                            <TableCell>
                              <Button aria-label="Remove item" variant="ghost" size="icon" onClick={() => removeLine(l.key)}><X className="size-4" /></Button>
                            </TableCell>
                          </TableRow>,
                          l.piece ? (
                            <TableRow key={`${l.key}-taan`} className="bg-muted/20">
                              <TableCell colSpan={5 + (showTax ? 1 : 0) + (showExpenses ? 1 : 0)} className="p-2">
                                <PieceFields value={l.piece} settings={clothSettings} name={l.product_name} className="max-w-md"
                                  onChange={(piece) => updateLine(l.key, pieceLinePatch(l, piece))} />
                              </TableCell>
                            </TableRow>
                          ) : null,
                          // The lot sits on its own row rather than three more
                          // columns: the table is already six wide, and these
                          // are filled once a delivery, not on every line.
                          trackLots && !l.is_service ? (
                            <TableRow key={`${l.key}-lot`} className="bg-muted/20">
                              <TableCell colSpan={5 + (showTax ? 1 : 0) + (showExpenses ? 1 : 0)} className="p-2">
                                <div className="grid grid-cols-3 gap-2">
                                  <div className="space-y-1">
                                    <Label className="text-xs text-muted-foreground">Expires</Label>
                                    <DateInput value={l.expiry_date ?? ""} className="h-9 px-2 text-sm"
                                      onChange={(e) => updateLine(l.key, { expiry_date: e.target.value || null })} />
                                  </div>
                                  <div className="space-y-1">
                                    <Label className="text-xs text-muted-foreground">Batch</Label>
                                    <Input value={l.batch_no ?? ""} placeholder="Batch no." className="h-9 px-2 text-sm"
                                      onChange={(e) => updateLine(l.key, { batch_no: e.target.value || null })} />
                                  </div>
                                  <div className="space-y-1">
                                    <Label className="text-xs text-muted-foreground">Sells at</Label>
                                    <Input type="number" inputMode="decimal" step="0.01" placeholder="Product's price"
                                      className="h-9 px-2 text-sm tabular-nums" value={l.selling_price ?? ""}
                                      onChange={(e) => {
                                        const v = e.target.value;
                                        updateLine(l.key, { selling_price: v === "" ? null : (parseFloat(v) || 0) });
                                      }} />
                                  </div>
                                </div>
                              </TableCell>
                            </TableRow>
                          ) : null,
                        ])}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Mobile cards — large tap targets, easy to type into */}
                  <div className="sm:hidden space-y-3">
                    {lines.length === 0 ? (
                      <div className="border rounded-lg text-center text-muted-foreground py-6 text-sm">
                        {t("purchases.addProductFirst")}
                      </div>
                    ) : lines.map((l) => (
                      <div key={l.key} className="border rounded-lg p-3 space-y-3 bg-card">
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-medium text-sm flex-1 min-w-0 break-words">{l.product_name}</div>
                          <Button aria-label="Remove item" variant="ghost" size="icon" className="shrink-0 -mt-1 -me-1" onClick={() => removeLine(l.key)}>
                            <X className="size-4" />
                          </Button>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <div className="space-y-1">
                            <Label className="text-xs">{t("purchases.unitCost")}</Label>
                            <Input type="number" inputMode="decimal" step="0.01" placeholder="0.00"
                              className="h-11 text-base"
                              value={l.unit_cost ?? ""}
                              onChange={(e) => {
                                const v = e.target.value;
                                updateLine(l.key, { unit_cost: v === "" ? null : (parseFloat(v) || 0) });
                              }} />
                          </div>
                          {!l.is_service && (
                            <div className="space-y-1">
                              <Label className="text-xs">{t("purchases.qty")}</Label>
                              <Input type="number" inputMode="numeric" step="1" placeholder="Qty"
                                className="h-11 text-base"
                                value={l.quantity ?? ""}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  updateLine(l.key, { quantity: v === "" ? null : (parseFloat(v) || 0) });
                                }} />
                            </div>
                          )}
                          {showTax && (
                            <div className="space-y-1">
                              <Label className="text-xs">{t("common.tax")} %</Label>
                              <Input type="number" inputMode="decimal" step="0.01" min="0" max="100" placeholder="0"
                                className="h-11 text-base"
                                value={l.tax_rate ?? ""}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  updateLine(l.key, { tax_rate: v === "" ? null : Math.min(100, Math.max(0, parseFloat(v) || 0)) });
                                }} />
                            </div>
                          )}
                          {showExpenses && (
                            <div className="space-y-1">
                              <Label className="text-xs">{t("purchases.expenses", { defaultValue: "Expenses" })}</Label>
                              <Input type="number" inputMode="decimal" step="0.01" placeholder="0.00"
                                className="h-11 text-base"
                                value={l.expense_amount ?? ""}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  updateLine(l.key, { expense_amount: v === "" ? null : (parseFloat(v) || 0) });
                                }} />
                            </div>
                          )}
                        </div>
                        {l.piece && (
                          <PieceFields value={l.piece} settings={clothSettings} name={l.product_name}
                            onChange={(piece) => updateLine(l.key, pieceLinePatch(l, piece))} />
                        )}
                        {trackLots && !l.is_service && (
                          <div className="grid grid-cols-2 gap-2 pt-1 border-t">
                            <div className="space-y-1">
                              <Label className="text-xs text-muted-foreground">Expires</Label>
                              <DateInput value={l.expiry_date ?? ""} className="h-11 text-base"
                                onChange={(e) => updateLine(l.key, { expiry_date: e.target.value || null })} />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-xs text-muted-foreground">Batch</Label>
                              <Input value={l.batch_no ?? ""} placeholder="Batch no." className="h-11 text-base"
                                onChange={(e) => updateLine(l.key, { batch_no: e.target.value || null })} />
                            </div>
                            <div className="space-y-1 col-span-2">
                              <Label className="text-xs text-muted-foreground">Sells at</Label>
                              <Input type="number" inputMode="decimal" step="0.01" placeholder="Product's price"
                                className="h-11 text-base tabular-nums" value={l.selling_price ?? ""}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  updateLine(l.key, { selling_price: v === "" ? null : (parseFloat(v) || 0) });
                                }} />
                            </div>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-3 text-sm pt-1 border-t">
                          <span className="text-muted-foreground">{t("purchases.lineTotal")}</span>
                          {l.is_service ? (
                            <span className="font-semibold tabular-nums">{formatMoney(totalOfLine(l), cur)}</span>
                          ) : (
                            <LineTotalInput line={l} className="h-11 text-base tabular-nums text-end max-w-[10rem]"
                              onTotal={(patch) => updateLine(l.key, patch)} />
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {showExpenses && <div className="flex flex-col sm:flex-row gap-2 sm:items-end rounded-lg border bg-muted/30 p-3">
                  <div className="space-y-1.5 flex-1">
                    <Label>{t("purchases.sharedExpenses", { defaultValue: "Shared expenses (transport, loading…)" })}</Label>
                    <Input type="number" inputMode="decimal" step="0.01" placeholder="0.00"
                      value={sharedExpense}
                      onChange={(e) => setSharedExpense(e.target.value)} />
                  </div>
                  <Button type="button" variant="outline" onClick={distributeShared}
                    disabled={!(parseFloat(sharedExpense) > 0) || lines.length === 0}>
                    {t("purchases.splitAcrossItems", { defaultValue: "Split across items" })}
                  </Button>
                </div>}

                {/* Payment: the total and how it was paid sit in ONE card, so the
                    account and the amount are read together with the figure
                    they settle — set apart from the lines above, they were
                    easy to scroll past and the purchase saved as paid in full
                    from the drawer by default.
                    The account already says how it was paid — cash drawer,
                    bank, wallet — so there is no separate method box; the
                    stored paymentMethod stays on its default. */}
                <div className="rounded-xl border-2 border-primary/30 bg-primary/[0.03] p-3 sm:p-4 space-y-3">
                  <div className="space-y-0.5 text-sm">
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">{t("purchases.goodsSubtotal", { defaultValue: "Goods subtotal" })}</span>
                      <span className="tabular-nums">{formatMoney(subtotal, cur)}</span>
                    </div>
                    {showTax && (
                      <div className="flex justify-between gap-4">
                        <span className="text-muted-foreground">Purchase tax</span>
                        <span className="tabular-nums">{formatMoney(taxTotal, cur)}</span>
                      </div>
                    )}
                    {showExpenses && <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">{t("purchases.expenses", { defaultValue: "Expenses" })}</span>
                      <span className="tabular-nums">{formatMoney(expensesTotal, cur)}</span>
                    </div>}
                    {/* Tax on the whole bill, as the supplier's invoice adds it under
                        the line totals ("Income tax 0.10%"). */}
                    <div className="flex items-center justify-between gap-2 py-0.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Input
                          className="h-7 w-32 text-xs"
                          value={billTaxLabel}
                          maxLength={40}
                          onChange={(e) => setBillTaxLabel(e.target.value)}
                          aria-label="Name of the tax on the whole bill"
                          placeholder="Tax on the bill"
                        />
                        <Input
                          className="h-7 w-20 text-xs"
                          type="number" inputMode="decimal" step="0.01" min="0" max="100" placeholder="0"
                          value={billTaxRate}
                          onChange={(e) => setBillTaxRate(e.target.value)}
                          aria-label="Tax on the whole bill, %"
                        />
                        <span className="text-xs text-muted-foreground">% of the bill</span>
                      </div>
                      <span className="tabular-nums">{formatMoney(billTax, cur)}</span>
                    </div>
                    <div className="flex justify-between gap-4 text-lg font-bold text-primary pt-1 border-t">
                      <span>{t("common.total")}</span>
                      <span className="tabular-nums">{formatMoney(purchaseTotal, cur)}</span>
                    </div>
                  </div>

                  {showExpenses && expensesTotal > 0 && (
                    <ExpensesPaidTo
                      apart={paidApart} onApart={setPaidApart}
                      accountId={expensesAccountId} onAccount={setExpensesAccountId}
                      autoDefault={!savedApart}
                      expenses={formatMoney(expensesTotal, cur)} supplierBill={formatMoney(supplierBill, cur)}
                    />
                  )}

                  <div className="border-t pt-3 space-y-3">
                    <div
                      ref={paidChoiceRef}
                      role="group"
                      aria-label="How this bill was paid"
                      className={`flex flex-wrap items-center gap-2 rounded-lg ${paidMissing && paidUnanswered ? "bg-destructive/10 p-2 ring-1 ring-destructive" : ""}`}
                    >
                      <span className="text-sm font-semibold me-1">{t("purchases.payment", { defaultValue: "Payment" })}</span>
                      {/* One tap for the two common cases; Part paid is just typing an amount. */}
                      {([
                        { key: "full", label: "Paid in full", active: !paidUnanswered && !onCredit && purchaseOwed === 0, set: "" },
                        { key: "credit", label: "On credit", active: onCredit, set: "0" },
                      ] as const).map((o) => (
                        <Button
                          key={o.key}
                          type="button"
                          size="sm"
                          variant={o.active ? "default" : "outline"}
                          className="h-7 px-3 text-xs"
                          data-enter-skip
                          aria-pressed={o.active}
                          onClick={() => { setAmountPaid(o.set); setPaidInFull(o.key === "full"); }}
                        >
                          {o.label}
                        </Button>
                      ))}
                      {purchaseOwed > 0 && (parseFloat(amountPaid) || 0) > 0 && (
                        <span className="text-xs font-medium text-warning">Part paid</span>
                      )}
                      {paidUnanswered && (
                        <span className={`text-xs font-medium ${paidMissing ? "text-destructive" : "text-muted-foreground"}`}>
                          Choose one, or type what you paid
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <AccountPicker value={purchaseAccountId} onChange={setPurchaseAccountId} label="Paid from" autoDefault={!editingId} warnNone={!paidUnanswered && !onCredit} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>{t("purchases.amountPaid", { defaultValue: "Amount paid" })}</Label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          inputMode="decimal"
                          placeholder={paidInFull ? `${formatMoney(supplierBill, cur)} (in full)` : "0.00"}
                          value={amountPaid}
                          onChange={(e) => { setAmountPaid(e.target.value); setPaidInFull(false); }}
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Paid part of it? Type the amount. Whatever isn&apos;t paid goes on the
                      supplier&apos;s khata as money you owe.
                    </p>
                    {purchaseOwed > 0 && (
                      <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs">
                        <div className="flex justify-between gap-4 text-sm font-semibold text-warning">
                          <span>{t("purchases.balanceOwed", { defaultValue: "Balance owed" })}</span>
                          <span className="tabular-nums">{formatMoney(purchaseOwed, cur)}</span>
                        </div>
                        <p className="text-muted-foreground mt-0.5">
                          {sourceType === "walkin"
                            ? "Recorded against the seller's name."
                            : "Added to this supplier's khata, where you can settle it later."}
                        </p>
                        <div className="flex items-center justify-between gap-2 mt-2">
                          <span className="text-muted-foreground">Due date (optional)</span>
                          <DateInput className="h-8 w-36" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>{t("common.notes")}</Label>
                  <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>{t("purchases.invoiceImage")} <span className="text-xs text-muted-foreground">({t("common.optional")})</span></Label>
                  {invoiceImageUrl ? (
                    <div className="flex items-center gap-3">
                      <div className="h-20 w-20"><InvoiceImage value={invoiceImageUrl} /></div>
                      <Button type="button" variant="outline" size="sm" onClick={() => setInvoiceImageUrl(null)}>
                        <X className="size-4 mr-1" /> {t("common.remove")}
                      </Button>
                    </div>
                  ) : (
                    <Input type="file" accept="image/*" disabled={uploadingImage}
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) handleInvoiceUpload(f); e.target.value = ""; }} />
                  )}
                  {uploadingImage && <p className="text-xs text-muted-foreground">{t("common.uploading")}…</p>}
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => { setOpen(false); daybook.abandon(); }}>{t("common.cancel")}</Button>
                <Button onClick={save} disabled={busy || lines.length === 0}>{busy ? t("common.saving") : t("common.save")}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <PageTip id="purchases.intro" title="Purchases automatically increase stock">
        Record a purchase every time new stock arrives. Each line adds to the product's stock count immediately —
        no need to edit Products afterward. Deleting a purchase reverses the stock change.
      </PageTip>

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">

        <Card className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Total purchases</div>
          <div className="text-lg sm:text-2xl font-bold tabular-nums mt-1 break-words leading-tight">{totalCount}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Total cost</div>
          <div className="text-lg sm:text-2xl font-bold tabular-nums mt-1 break-words leading-tight">{formatMoney(grandTotal, cur)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Outstanding</div>
          <div className="text-lg sm:text-2xl font-bold tabular-nums mt-1 break-words leading-tight">{formatMoney(Math.max(grandTotal - grandPaid, 0), cur)}</div>
          <div className="text-[10px] text-muted-foreground mt-0.5">paid: {formatMoney(grandPaid, cur)}</div>
        </Card>
      </div>

      <Card className="p-4">
        <div className="relative">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("purchases.searchPlaceholder")}
            aria-label={t("purchases.searchPlaceholder")}
            className="pl-9"
          />
          {search && (
            <Button aria-label="Clear search" variant="ghost" size="icon" className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7" onClick={() => setSearch("")}>
              <X className="size-3.5" />
            </Button>
          )}
        </div>

        {debouncedSearch && (
          <div className="mt-4 space-y-3">
            {searching ? (
              <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
            ) : !searchResults.length ? (
              <p className="text-sm text-muted-foreground">{t("purchases.noMatches")}</p>
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
                  <div className="rounded-md border p-2.5">
                    <div className="text-xs text-muted-foreground">{t("purchases.totalPurchased")}</div>
                    <div className="font-bold tabular-nums">{searchSummary?.totalQty}</div>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <div className="text-xs text-muted-foreground">{t("purchases.totalCost")}</div>
                    <div className="font-bold tabular-nums">{formatMoney(searchSummary?.totalCost ?? 0, cur)}</div>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <div className="text-xs text-muted-foreground">{t("purchases.avgCostPerItem")}</div>
                    <div className="font-bold tabular-nums">{formatMoney(searchSummary?.avgCost ?? 0, cur)}</div>
                  </div>
                  <div className="rounded-md border p-2.5">
                    <div className="text-xs text-muted-foreground">{t("purchases.purchaseCount")}</div>
                    <div className="font-bold tabular-nums">{searchSummary?.purchaseCount}</div>
                  </div>
                </div>

                {searchSummary && searchSummary.suppliers.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold text-muted-foreground mb-1.5">{t("purchases.bySupplier")}</div>
                    <div className="border rounded-md divide-y">
                      {searchSummary.suppliers.map((s) => (
                        <div key={s.name} className="flex justify-between items-center p-2 text-sm">
                          <div>
                            <div className="font-medium">{s.name}</div>
                            {s.phone && <div className="text-xs text-muted-foreground">{s.phone}</div>}
                          </div>
                          <div className="text-end">
                            <div className="tabular-nums">{s.qty} × — {formatMoney(s.cost, cur)}</div>
                            <div className="text-xs text-muted-foreground">{t("purchases.avg")}: {formatMoney(s.qty > 0 ? s.cost / s.qty : 0, cur)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <div className="text-xs font-semibold text-muted-foreground mb-1.5">{t("purchases.matchingLines")}</div>
                  <div className="border rounded-md overflow-auto max-h-80">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{t("common.date")}</TableHead>
                          <TableHead>{t("purchases.referenceShort")}</TableHead>
                          <TableHead>{t("purchases.productCol")}</TableHead>
                          <TableHead>{t("purchases.supplier")}</TableHead>
                          <TableHead className="text-end">{t("purchases.unitCost")}</TableHead>
                          <TableHead className="text-end">{t("purchases.qty")}</TableHead>
                          <TableHead className="text-end">{t("purchases.lineTotal")}</TableHead>
                          <TableHead className="w-10"></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {searchResults.map((r) => (
                          <TableRow key={r.id}>
                            <TableCell className="tabular-nums whitespace-nowrap">{fmtDate(r.purchases.created_at)}</TableCell>
                            <TableCell>{r.purchases.reference_number ?? "—"}</TableCell>
                            <TableCell className="font-medium">{r.product_name}</TableCell>
                            <TableCell>{r.purchases.suppliers?.name ?? "—"}</TableCell>
                            <TableCell className="text-end tabular-nums">{formatMoney(Number(r.unit_cost), cur)}</TableCell>
                            <TableCell className="text-end tabular-nums">{Number(r.quantity)}</TableCell>
                            <TableCell className="text-end tabular-nums font-medium">{formatMoney(Number(r.line_total), cur)}</TableCell>
                            <TableCell>
                              <Button aria-label="View purchase" variant="ghost" size="icon" onClick={() => openDetails(r.purchases.id)}><Eye className="size-4" /></Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </Card>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("common.date")}</TableHead>
              <TableHead>{t("purchases.referenceShort")}</TableHead>
              <TableHead>{t("purchases.supplier")}</TableHead>
              <TableHead>{t("purchases.payment")}</TableHead>
              <TableHead className="text-end">{t("common.total")}</TableHead>
              <TableHead className="w-12"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">{t("common.loading")}</TableCell></TableRow>
            ) : purchases.length === 0 ? (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">{t("purchases.empty")}</TableCell></TableRow>
            ) : purchases.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="tabular-nums">{fmtDateTime(p.created_at)}</TableCell>
                <TableCell>{p.reference_number ?? "—"}</TableCell>
                <TableCell>
                  {p.seller_name
                    ? <span>{p.seller_name} <Badge variant="outline" className="ms-1 text-[10px]">Walk-in</Badge></span>
                    : (suppliers.find((s) => s.id === p.supplier_id)?.name ?? "—")}
                </TableCell>
                <TableCell className="capitalize">{p.payment_method}</TableCell>
                <TableCell className="text-end tabular-nums font-medium">{formatMoney(Number(p.total), cur)}</TableCell>
                <TableCell className="text-end whitespace-nowrap">
                  <RowActions
                    actions={[
                      { label: t("common.details"), icon: Eye, onClick: () => openDetails(p.id) },
                      { label: t("common.edit"), icon: Edit2, onClick: () => startEdit(p.id) },
                      { label: "Return to supplier", icon: Undo2, onClick: () => setSupplierReturnFor(p.id) },
                      { label: t("purchases.deletePurchase"), icon: Trash2, onClick: () => deletePurchase(p.id), destructive: true, hidden: !canDelete },
                    ]}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={totalCount}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </Card>

      {details && (
        <DetailsDialog
          open={!!details}
          onClose={() => setDetails(null)}
          title={details.reference_number || t("purchases.purchaseTitle")}
          subtitle={fmtDateTime(details.created_at)}
          rows={[
            ...(details.seller_name
              ? [
                  { label: "Purchased from", value: <span>{details.seller_name} <Badge variant="outline" className="ms-1 text-[10px]">Walk-in</Badge></span> },
                  { label: "Seller phone", value: details.seller_phone ?? "—" },
                  { label: "Seller CNIC", value: details.seller_cnic ?? "—" },
                  ...(details.seller_cnic_front_url || details.seller_cnic_back_url
                    ? [{
                        label: "CNIC photos",
                        full: true,
                        value: (
                          <div className="flex flex-wrap gap-3 mt-1">
                            {details.seller_cnic_front_url && (
                              <a href={details.seller_cnic_front_url} target="_blank" rel="noopener noreferrer">
                                <img src={details.seller_cnic_front_url} alt="CNIC front" className="h-24 rounded border object-contain" />
                              </a>
                            )}
                            {details.seller_cnic_back_url && (
                              <a href={details.seller_cnic_back_url} target="_blank" rel="noopener noreferrer">
                                <img src={details.seller_cnic_back_url} alt="CNIC back" className="h-24 rounded border object-contain" />
                              </a>
                            )}
                          </div>
                        ),
                      }]
                    : []),
                ]
              : [
                  { label: t("purchases.supplier"), value: details.suppliers?.name ?? "—" },
                  { label: t("purchases.supplierPhone"), value: details.suppliers?.phone ?? "—" },
                ]),
            { label: t("purchases.paymentMethod"), value: <span className="capitalize">{details.payment_method}</span> },
            { label: t("common.items"), value: details.purchase_items?.length ?? 0 },
            { label: t("common.subtotal"), value: formatMoney(Number(details.subtotal), cur) },
            { label: t("purchases.expenses", { defaultValue: "Expenses" }), value: formatMoney(Number(details.expenses_total ?? 0), cur) },
            ...(purchaseTaxRows({ ...details, tax: Number(details.tax) }).length
              ? purchaseTaxRows({ ...details, tax: Number(details.tax) }).map((r) => ({ label: r.label === "Tax" ? t("common.tax") : r.label, value: formatMoney(r.amount, cur) }))
              : [{ label: t("common.tax"), value: formatMoney(0, cur) }]),
            { label: t("common.total"), value: <span className="font-bold">{formatMoney(Number(details.total), cur)}</span> },
            ...(expensesApart(details) > 0
              ? [
                  { label: "Paid to supplier", value: formatMoney(supplierSide(details).paid, cur) },
                  { label: "Expenses paid to others", value: formatMoney(expensesApart(details), cur) },
                ]
              : [{ label: t("common.paid"), value: formatMoney(Number(details.paid_amount), cur) }]),
            {
              label: t("purchases.lineItems"),
              full: true,
              value: (() => {
                const items = (details.purchase_items ?? []) as any[];
                const q = detailsItemSearch.trim().toLowerCase();
                const filtered = q
                  ? items.filter((it) => (it.product_name ?? "").toLowerCase().includes(q))
                  : items;
                return (
                  <div className="space-y-2 mt-1">
                    {items.length > 3 && (
                      <div className="relative">
                        <Search className="absolute left-2 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                        <Input
                          value={detailsItemSearch}
                          onChange={(e) => setDetailsItemSearch(e.target.value)}
                          placeholder={t("purchases.searchProducts")}
                          className="h-8 pl-8 text-xs"
                        />
                      </div>
                    )}
                    <div className="border rounded-md divide-y max-h-72 overflow-y-auto">
                      {filtered.length === 0 ? (
                        <div className="p-3 text-xs text-center text-muted-foreground">
                          {t("purchases.noProducts")}
                        </div>
                      ) : filtered.map((it: any) => (
                        <div key={it.id} className="flex justify-between gap-2 p-2 text-xs">
                          <div className="min-w-0 flex-1">
                            <div className="font-medium truncate">{it.product_name}</div>
                            <div className="text-muted-foreground">
                              {pieceNote(it, clothSettings, { always: true }) && <>{pieceNote(it, clothSettings, { always: true })} · </>}
                              {Number(it.quantity)} × {formatMoney(Number(it.unit_cost), cur)} {t("purchases.perItem")}
                              {splitCharges(it).tax > 0 && <> + {formatMoney(splitCharges(it).tax, cur)} tax{Number(it.tax_rate) > 0 ? ` (${Number(it.tax_rate)}%)` : ""}</>}
                              {splitCharges(it).expenses > 0 && (
                                <> + {formatMoney(splitCharges(it).expenses, cur)} {t("purchases.expensesShort", { defaultValue: "expenses" })}</>
                              )}
                            </div>
                          </div>
                          <span className="tabular-nums font-medium whitespace-nowrap">{formatMoney(Number(it.line_total) + Number(it.expense_amount ?? 0), cur)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })(),
            },
            ...(details.notes ? [{ label: t("common.notes"), value: details.notes, full: true }] : []),
            ...(details.invoice_image_url ? [{
              label: t("purchases.invoiceImage"),
              full: true,
              value: (
                <InvoiceImage value={details.invoice_image_url} />
              ),
            }] : []),
          ]}
          footer={
            <>
              <Button variant="outline" onClick={() => void openVoucher(details.id)}>
                <Printer className="size-4 mr-1" /> {t("common.print", "Print")}
              </Button>
              <Button variant="outline" onClick={() => startEdit(details.id)}>
                <Edit2 className="size-4 mr-1" /> {t("common.edit")}
              </Button>
            </>
          }
        />
      )}

      <PurchaseReceiptDialog slip={printPurchase} onClose={() => setPrintPurchase(null)} />

      {variantPicker && (
        <VariantPickerDialog
          open={!!variantPicker}
          onClose={() => setVariantPicker(null)}
          productName={variantPicker.name}
          basePrice={Number(variantPicker.price)}
          allowOutOfStock
          onAddBatch={isPharmacy ? () => setBatchFor(variantPicker) : undefined}
          variants={(variantPicker.variants ?? []).map((v) => ({
            id: v.id, name: v.name, sku: v.sku, barcode: v.barcode,
            price_override: v.price_override, stock: Number(v.stock),
            expiry_date: (v as { expiry_date?: string | null }).expiry_date ?? null,
            batch_no: (v as { batch_no?: string | null }).batch_no ?? null,
          }))}
          // A delivery usually covers several variants of the same model, so
          // they can all be ticked and added as lines in one pass.
          multiSelect
          onPick={(v) => {
            const variant = variantPicker.variants?.find((x) => x.id === v.id) ?? null;
            if (variant) pushLine(variantPicker, variant);
          }}
          onPickMany={(picks) => {
            // Skip any already on the purchase rather than firing one
            // "already added" toast per tick.
            const fresh = picks.filter((p) => !lines.some((l) => l.variant_id === p.id));
            for (const p of fresh) {
              const variant = variantPicker.variants?.find((x) => x.id === p.id) ?? null;
              if (variant) pushLine(variantPicker, variant);
            }
            const skipped = picks.length - fresh.length;
            if (fresh.length) toast.success(`${fresh.length} ${fresh.length === 1 ? "variant" : "variants"} added`);
            if (skipped) toast.info(`${skipped} already on this purchase`);
          }}
        />
      )}
      <SupplierReturnDialog
        open={!!supplierReturnFor}
        onClose={() => setSupplierReturnFor(null)}
        purchaseId={supplierReturnFor}
        onDone={load}
      />
      {confirmDialog}
      {reasonDialog}
      {duplicateDialog}
    </div>
  );
}
