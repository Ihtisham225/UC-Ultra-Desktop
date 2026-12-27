import { clothPricesToSave, clothSettingsOf, isCloth, listedSuitPrice, suitsOnly } from "@/lib/cloth";
import { businessWords } from "@/lib/business-word";
import { offLabel, offPercent, productSellingPrice, validDiscounted } from "@/lib/discount";
import { printLabelHtml } from "@/lib/printThermal";
import { BulkPriceDialog } from "@/components/BulkPriceDialog";
import { productMatchesSearch } from "@/lib/product-search";
import { applyBulkPrice, bulkPriceLabel, changesVariantPrices, type BulkPriceOp } from "@/lib/bulk-price";
import { purchaseCosts, costBaseFor } from "@/lib/purchase-costs";
import { useCallback, useEffect, useMemo, useState } from "react";
import { formatQty } from "@/lib/format";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useShop } from "@/contexts/ShopContext";
import { hasFeature } from "@/lib/shop-features";
import { validWholesale } from "@/lib/price-levels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { RowActions } from "@/components/RowActions";
import { Plus, Search, Edit2, Trash2, ScanBarcode, Package as PackageIcon, Printer, RefreshCw, Eye, Layers, Upload, ArrowUpDown, MapPin, Archive, ArchiveRestore, BadgeDollarSign, Globe, ShoppingCart } from "lucide-react";
import { ImportProductsDialog } from "@/components/ImportProductsDialog";
import { Checkbox } from "@/components/ui/checkbox";
import { BarcodeScanner } from "@/components/BarcodeScanner";
import { ProductFormFields } from "@/components/ProductFormFields";
import { PageTip } from "@/components/PageTip";
import { BarcodeStickerDialog } from "@/components/BarcodeStickerDialog";
import { DetailsDialog } from "@/components/DetailsDialog";
import { useConfirm } from "@/components/ConfirmDialog";
import { usePagination } from "@/hooks/usePagination";
import { Pagination } from "@/components/Pagination";
import { useRowSelection } from "@/hooks/useRowSelection";
import { BulkActionBar } from "@/components/BulkActionBar";
import { downloadCsv } from "@/lib/csv";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { generateSku, generateBarcode } from "@/lib/sku";
import { VariantsBuilder, type BuilderVariant } from "@/components/VariantsBuilder";
import type { SaleUnitDraft } from "@/components/SaleUnitsBuilder";
import { toast } from "sonner";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useProductsWithVariants } from "@/hooks/useProductsWithVariants";
import { upsertLocal, deleteLocal, notifyChange, getAll } from "@/lib/localDb";
import { syncNow } from "@/lib/syncEngine";
import { isHospital } from "@/lib/hospital";
import { draftToFees, feesToDraft, type ProductFees, type ProductFeesDraft } from "@/lib/product-fees";
import { CategorySelect, flattenCategories, type CategoryDto, type CategoryOption } from "@/components/CategorySelect";
import { BrandSelect, type BrandDto } from "@/components/BrandSelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { rpc, uploadProductImage } from "@/lib/apiClient";
import { ProductThumb } from "@/components/ProductLook";
import { isOil } from "@/lib/oil";
import { hospitalHasTill, offTillReason } from "@/lib/hospital-services";
import { cafeKindOf, isCafe, usesRecipes } from "@/lib/cafe";
import { averageCostsWithRecipes } from "@/lib/pnl";
import { productionCostLinesOf, typedCostLinesOf } from "@/lib/production";
import { bookFromRows, recipeModeOf } from "@/lib/recipe";
import { emptyRecipe, recipeForSave, type RecipeDraft, type RecipeIngredient } from "@/components/RecipeBuilder";
import { v4 as uuid } from "uuid";
import { useAddNew } from "@/hooks/useAddNew";
import { useLocalStore } from "@/hooks/useLocalStore";
import { flattenLocations, locationAndDescendants, whereKept, type LocationRow } from "@/lib/storage-locations";

interface Variant {
  id?: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  price_override: number | null;
  stock: number;
  imei1?: string | null;
  imei2?: string | null;
  /** Its own shelf; null = kept with the product. */
  location_id?: string | null;
  /** Its own low-stock alert. */
  low_stock_threshold?: number | null;
  // local-only flag for new rows that aren't persisted yet
  _new?: boolean;
}

interface Product {
  id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  category: string | null;
  category_id: string | null;
  brand: string | null;
  brand_id: string | null;
  price: number;
  /** Price-by-markup shops: the % the price was set with. */
  markup_percent?: number | null;
  /** Price-by-markup shops: the cost the % was put on. */
  current_cost?: number | null;
  stock: number;
  low_stock_threshold: number;
  unit: string | null;
  is_active: boolean;
  imei1?: string | null;
  imei2?: string | null;
  /** Phone shops: false for accessories, so POS skips the IMEI prompt. */
  tracks_imei?: boolean;
  /** Where it's kept (lib/storage-locations). */
  location_id?: string | null;
  shelf_location?: string | null;
  created_at?: string;
  is_service?: boolean;
  is_lab_test?: boolean;
  /** "Sold at the till" (cafe shops). Missing on rows synced before it existed = on. */
  is_sellable?: boolean;
  /** "Show online" (the shop's Zapzetta store). Missing on older rows = off. */
  show_online?: boolean;
  /** Recipe mode and yield, straight off the synced row (yield is Decimal text). */
  recipe_mode?: string | null;
  recipe_yield?: number | string | null;
  /** Photo / colour (Settings → Shop → "Product photo or colour"). */
  image_url?: string | null;
  color?: string | null;
  product_variants?: Variant[];
}

/** A synced product_recipe_lines row. */
interface LocalRecipeLine {
  id: string;
  product_id: string;
  ingredient_id: string;
  quantity: number | string;
  unit: string;
  sort_order?: number;
}

interface EditingProduct extends Partial<Product> {
  /** Test fees as typed text (hospital shops); null while they haven't loaded. */
  fees?: ProductFeesDraft | null;
  /** The recipe, held as typed strings while the form is open (cafe shops). */
  recipe?: RecipeDraft;
  variants?: Variant[];
  hasVariants?: boolean;
  /** Alternate sale units, held as typed strings while the form is open. */
  sale_units?: SaleUnitDraft[];
}

/** A synced `product_units` row as it sits in the local store. */
interface LocalUnitRow {
  id: string;
  product_id: string;
  name: string;
  factor: number | string;
  sort_order?: number;
}

const blank: EditingProduct = { name: "", sku: "", barcode: "", unit: "pcs", tracks_imei: true, hasVariants: false, variants: [], sale_units: [] };

const SORT_KEY = "pos.sort.products";
type SortKey = "newest" | "oldest" | "name_asc" | "name_desc" | "price_desc" | "price_asc" | "stock_asc" | "stock_desc";
const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "newest", label: "Newest first" },
  { key: "oldest", label: "Oldest first" },
  { key: "name_asc", label: "Name A–Z" },
  { key: "name_desc", label: "Name Z–A" },
  { key: "price_desc", label: "Price high–low" },
  { key: "price_asc", label: "Price low–high" },
  { key: "stock_asc", label: "Stock low–high" },
  { key: "stock_desc", label: "Stock high–low" },
];

/** Total stock across a product's variants, or its own stock when simple. */
const productStock = (p: Product) =>
  (p.product_variants?.length ?? 0) > 0
    ? p.product_variants!.reduce((a, v) => a + Number(v.stock), 0)
    : Number(p.stock);

const sortProducts = (rows: Product[], key: SortKey): Product[] => {
  const out = [...rows];
  const at = (p: Product) => p.created_at ?? "";
  switch (key) {
    case "oldest": return out.sort((a, b) => at(a).localeCompare(at(b)));
    case "name_asc": return out.sort((a, b) => a.name.localeCompare(b.name));
    case "name_desc": return out.sort((a, b) => b.name.localeCompare(a.name));
    case "price_desc": return out.sort((a, b) => Number(b.price) - Number(a.price));
    case "price_asc": return out.sort((a, b) => Number(a.price) - Number(b.price));
    case "stock_asc": return out.sort((a, b) => productStock(a) - productStock(b));
    case "stock_desc": return out.sort((a, b) => productStock(b) - productStock(a));
    case "newest":
    default: return out.sort((a, b) => at(b).localeCompare(at(a)));
  }
};

export default function Products() {
  usePageMeta({ title: "Products & Inventory — UCU", description: "Manage your product catalog, track stock levels, set prices and import in bulk.", path: "/products" });
  const { t } = useTranslation();
  const { currentShop, role, hasPerm } = useShop();
  const formatMoney = useFormatMoney();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("q") ?? "");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(params.get("category"));
  const [brandFilter, setBrandFilter] = useState<string | null>(params.get("brand"));
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [brands, setBrands] = useState<BrandDto[]>([]);
  const [editing, setEditing] = useState<EditingProduct | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  // Where a scan / barcode-Enter should land: find-or-add a product, or fill
  // the barcode field of the product currently being edited.
  const [scanTarget, setScanTarget] = useState<"lookup" | "field">("lookup");
  const [stickerProduct, setStickerProduct] = useState<Product | null>(null);
  const [details, setDetails] = useState<Product | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  // Table order. Newest-first by default so a just-added product is on top.
  const [sortBy, setSortBy] = useState<SortKey>("newest");
  useEffect(() => {
    const saved = localStorage.getItem(SORT_KEY) as SortKey | null;
    if (saved && SORT_OPTIONS.some((o) => o.key === saved)) setSortBy(saved);
  }, []);
  const changeSort = (k: SortKey) => {
    setSortBy(k);
    try { localStorage.setItem(SORT_KEY, k); } catch {}
  };
  const { confirm, dialog: confirmDialog } = useConfirm();
  const sel = useRowSelection();

  const canEdit = hasPerm("products", "edit");
  useAddNew({ product: canEdit && (() => setEditing(newBlank())) });

  useEffect(() => { document.title = "UCU"; }, []);

  useEffect(() => {
    const q = params.get("q") ?? "";
    if (q !== search) setSearch(q);
    const cat = params.get("category");
    if (cat !== categoryFilter) setCategoryFilter(cat);
    const brand = params.get("brand");
    if (brand !== brandFilter) setBrandFilter(brand);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const updateParams = (q: string, category: string | null, brand: string | null) => {
    const next: Record<string, string> = {};
    if (q) next.q = q;
    if (category) next.category = category;
    if (brand) next.brand = brand;
    setParams(next, { replace: true });
  };

  // Joined read: synced product rows are flat, variants live in their own
  // local table — this hook attaches `product_variants` to every product.
  const { data: items, loading, refresh: load } = useProductsWithVariants<Product>(
    currentShop?.id,
  );
  // Shelves come from the synced store, so the picker and the 📍 labels work offline.
  const { data: locations } = useLocalStore<LocationRow>("storage_locations", currentShop?.id);
  // Price-by-markup: the product's last two purchase prices, worked out from
  // the local store (lib/purchase-costs), so the form shows them offline too.
  const { data: costLines } = useLocalStore<{ id: string; product_id: string | null; purchase_id: string; quantity: number | string; unit_cost: number | string; expense_amount?: number | string | null }>("purchase_items", currentShop?.id);
  const { data: costPurchases } = useLocalStore<{ id: string; created_at: string }>("purchases", currentShop?.id);
  /** A shelf id, "__none__" for products on no shelf yet, or null for all. */
  const [shelfFilter, setShelfFilter] = useState<string | null>(null);
  /** The list shows active products, or — switched — only the archived ones. */
  const [showArchived, setShowArchived] = useState(false);
  /** Bulk "Change price" dialog for the selected products. */
  const [priceOpen, setPriceOpen] = useState(false);

  /**
   * Bulk price change, written to the offline store and queued like any product
   * edit (so it works with no connection). Relative changes carry to variants'
   * own prices — lib/bulk-price, the same rule as the web's bulkSetPricesAction.
   */
  const applyBulkPriceLocal = async (op: BulkPriceOp): Promise<boolean> => {
    if (!currentShop) return false;
    const now = new Date().toISOString();
    const ids = new Set(sel.ids);
    for (const p of items) {
      if (!ids.has(p.id)) continue;
      const { product_variants: _variants, ...row } = p as Product & { product_variants?: unknown };
      await upsertLocal("products", { ...row, price: applyBulkPrice(Number(p.price), op), updated_at: now }, true);
    }
    if (changesVariantPrices(op)) {
      const variants = await getAll<Record<string, unknown> & { id: string; product_id: string; price_override?: number | string | null }>("product_variants", currentShop.id);
      for (const v of variants) {
        if (!ids.has(v.product_id) || v.price_override == null || v.price_override === "") continue;
        await upsertLocal("product_variants", { ...v, price_override: applyBulkPrice(Number(v.price_override), op), updated_at: now }, true);
      }
    }
    notifyChange("products");
    notifyChange("product_variants");
    toast.success(`Changed the price of ${ids.size} product${ids.size === 1 ? "" : "s"} (${bulkPriceLabel(op, (n) => formatMoney(n, currentShop.currency ?? "PKR"))})`);
    sel.clear();
    load();
    return true;
  };

  // Categories & brands feed the filter dropdowns (online-only; the products
  // themselves keep working offline).
  useEffect(() => {
    if (!currentShop) return;
    rpc<CategoryDto[]>("listCategoriesAction").then((rows) => setCategories(flattenCategories(rows))).catch(() => {});
    rpc<BrandDto[]>("listBrandsAction").then(setBrands).catch(() => {});
  }, [currentShop]);

  const editingId = editing?.id ?? null;
  const editingCosts = useMemo(() => {
    if (!editingId || !currentShop?.price_by_markup) return null;
    const when = new Map(costPurchases.map((p) => [p.id, p.created_at]));
    return purchaseCosts(
      costLines
        .filter((l) => l.product_id === editingId && when.has(l.purchase_id))
        .map((l) => ({ quantity: l.quantity, unit_cost: l.unit_cost, expense_amount: l.expense_amount, at: when.get(l.purchase_id)! })),
    );
  }, [editingId, costLines, costPurchases, currentShop?.price_by_markup]);

  /** The cost saved on the product being edited — "Previously purchased at". */
  const savedCost = useMemo(() => {
    const raw = editingId ? items.find((i) => i.id === editingId)?.current_cost : null;
    // The synced row carries the Decimal as text.
    return raw == null || Number.isNaN(Number(raw)) ? null : Number(raw);
  }, [editingId, items]);

  // Cafe shops: what a recipe can be made from, costed from the local purchase
  // lines — the same average landed cost the P&L uses, so it works offline.
  const cafe = isCafe(currentShop);
  // Settings → Shop → "Product photo or colour". Off: no field, no thumbnails.
  const lookOn = !!currentShop?.product_look_enabled;
  // The shop has an online store (opened on the web, Sell online).
  const onlineOn = !!currentShop?.online_store;
  const { data: productionRuns } = useLocalStore<{ id: string; product_id: string; quantity: number | string; total_cost: number | string }>("production_runs", currentShop?.id);
  const { data: recipeLineRows } = useLocalStore<LocalRecipeLine>("product_recipe_lines", currentShop?.id);
  /** Products with at least one recipe line — a batch without any is "Prepared ahead". */
  const productsWithRecipe = useMemo(() => new Set(recipeLineRows.map((l) => l.product_id)), [recipeLineRows]);
  const recipeIngredients = useMemo<RecipeIngredient[] | undefined>(() => {
    if (!cafe) return undefined;
    // Purchases, batches and recipes — the P&L's own cost basis (lib/pnl).
    const avg = averageCostsWithRecipes(
      [...costLines.map((l) => ({ ...l, variant_id: null })), ...productionCostLinesOf(productionRuns), ...typedCostLinesOf(items)],
      bookFromRows(items, recipeLineRows),
    );
    return items
      .filter((p) => !p.is_service)
      .map((p) => ({ id: p.id, name: p.name, unit: p.unit, cost: avg.get(p.id) ?? null, is_active: p.is_active !== false }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [cafe, items, costLines, productionRuns, recipeLineRows]);

  // A cloth shop's goods are metres unless it says otherwise.
  const newBlank = (): EditingProduct => ({ ...blank, variants: [], ...(isCloth(currentShop) ? { unit: "meter" } : {}) });

  const startEdit = (p: Product) => {
    const variants = (p.product_variants ?? []).map((v) => ({ ...v }));
    setEditing({
      ...p,
      // The synced row carries the Decimal as text.
      markup_percent: p.markup_percent == null ? null : Number(p.markup_percent),
      // The Current cost box starts untouched and shows the saved cost
      // (savedCost below) — see costBaseFor. A no-recipe cafe's typed cost
      // is shown in its own box, so that one starts from the saved figure.
      current_cost: isCafe(currentShop) && !usesRecipes(currentShop)
        ? (p.current_cost == null ? null : Number(p.current_cost))
        : undefined,
      hasVariants: variants.length > 0,
      variants,
    });
    // Sale units ARE synced (the till needs them offline), so they come
    // straight off the local store — no round trip, and it works with no
    // connection.
    getAll<LocalUnitRow>("product_units", currentShop.id)
      .then((rows) => {
        const mine = rows
          .filter((u) => u.product_id === p.id)
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
          .map((u) => ({ id: u.id, name: u.name, factor: String(u.factor) }));
        setEditing((e) => (e && e.id === p.id ? { ...e, sale_units: mine } : e));
      })
      .catch(() => { /* nothing synced yet — the builder opens empty */ });
    // Recipes are synced too, so the form fills offline.
    const mode = recipeModeOf(p.recipe_mode);
    if (cafe && mode) {
      getAll<LocalRecipeLine>("product_recipe_lines", currentShop.id)
        .then((rows) => {
          const recipe: RecipeDraft = {
            mode,
            yield: String(Number(p.recipe_yield ?? 1) || 1),
            lines: rows
              .filter((l) => l.product_id === p.id)
              .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
              .map((l) => ({ ingredient_id: l.ingredient_id, quantity: String(Number(l.quantity)), unit: l.unit })),
          };
          setEditing((e) => (e && e.id === p.id ? { ...e, recipe } : e));
        })
        .catch(() => { /* nothing synced yet */ });
    }
    // Nor are a test's fees: null until they arrive, so nothing is saved over them.
    if (isHospital(currentShop) && (p as { is_lab_test?: boolean }).is_lab_test) {
      setEditing((e) => (e && e.id === p.id ? { ...e, fees: null } : e));
      rpc<{ fees: ProductFees | null } | null>("getProductAction", p.id)
        .then((row) => { if (row) setEditing((e) => (e && e.id === p.id ? { ...e, fees: feesToDraft(row.fees) } : e)); })
        .catch(() => { /* offline — the form says so */ });
    }
    // Factors aren't part of the offline catalog, so fetch them for the form.
    // (Without this the builder would open empty and wipe them on save.)
    if ((p as { is_lab_test?: boolean }).is_lab_test) {
      rpc<{ name: string; unit: string | null; normal_range: string | null }[]>("listLabParametersAction", p.id)
        .then((rows) => setEditing((e) => (e && e.id === p.id ? { ...e, lab_parameters: rows } : e)))
        .catch(() => { /* offline — leave the builder empty and don't save over them */ });
    }
  };

  const setVariants = (variants: BuilderVariant[]) => {
    setEditing((e) => (e ? { ...e, variants } : e));
  };

  const save = async () => {
    if (!editing || !currentShop) return;
    const name = editing.name?.trim() || "";
    if (!name) return toast.error(t("products.nameRequired"));

    const wantsVariants = !!editing.hasVariants;
    const variants = (editing.variants ?? []).map((v) => ({ ...v, name: v.name?.trim() || "" }));

    if (wantsVariants) {
      if (variants.length === 0) return toast.error(t("products.variantsRequired"));
      if (variants.some((v) => !v.name)) return toast.error(t("products.variantNameRequired"));
    }

    // Duplicate name detection (only on insert)
    if (!editing.id) {
      const existing = items.find((p) => p.name.trim().toLowerCase() === name.toLowerCase());
      if (existing) {
        const ok = await confirm({
          title: t("common.duplicateFound"),
          description: t("common.duplicateMessage", { name: existing.name }),
          confirmLabel: t("common.addAnyway"),
          variant: "default",
        });
        if (!ok) return;
      }
    }

    // Cafe shops save the recipe after the product; check it first so a bad
    // recipe doesn't leave a half-saved product behind.
    // A service never has a recipe — a product switched to "made on the spot"
    // drops the batch it may have been.
    const recipe = cafe
      ? ((editing as { is_service?: boolean }).is_service
        ? { mode: null, yield: 1, lines: [] }
        : recipeForSave(editing.recipe ?? emptyRecipe()))
      : undefined;
    // No-recipe cafes type what a made item costs; it's saved as current_cost.
    const typedCost = cafe && !usesRecipes(currentShop)
      && ["on_spot", "prepared"].includes(cafeKindOf({ is_service: (editing as { is_service?: boolean }).is_service, recipe_mode: editing.recipe?.mode ?? null, is_sellable: editing.is_sellable }));
    if (recipe && "error" in recipe) return toast.error(recipe.error);
    const typedDiscount = (editing as { discounted_price?: number | null }).discounted_price;
    if (currentShop.discount_prices_enabled && typedDiscount != null && Number.isFinite(Number(typedDiscount))
        && Number(typedDiscount) >= (Number(editing.price) || 0)) {
      return toast.error("The discounted price has to be below the selling price.");
    }

    const sku = (editing.sku?.trim()) || generateSku(name);
    const barcode = editing.barcode?.trim() || generateBarcode();
    const now = new Date().toISOString();

    const low_stock_threshold =
      editing.low_stock_threshold === undefined ||
      editing.low_stock_threshold === null ||
      (editing.low_stock_threshold as unknown as string) === ""
        ? 5
        : Number(editing.low_stock_threshold) || 0;

    const unit = editing.unit?.trim() || (isCloth(currentShop) ? "meter" : "pcs");
    const productId = editing.id ?? uuid();
    const productPayload: Record<string, unknown> = {
      id: productId,
      shop_id: currentShop.id,
      name,
      sku,
      barcode,
      category: editing.category ?? null,
      category_id: editing.category_id ?? null,
      brand: editing.brand ?? null,
      brand_id: editing.brand_id ?? null,
      price: Number(editing.price) || 0,
      // The suit price and its metres; empty for every other shop.
      ...clothPricesToSave(currentShop, { ...editing, unit }),
      // A plain column, so it rides the product row offline. Carried through
      // while the shop's switch is off, so turning it off never wipes it.
      discounted_price: validDiscounted(Number(editing.price) || 0, typedDiscount),
      // Plain columns too; only shops that use them write them (lib/shop-features).
      ...(hasFeature(currentShop, "wholesale") ? { wholesale_price: validWholesale(Number(editing.price) || 0, (editing as { wholesale_price?: number | null }).wholesale_price) } : {}),
      ...(hasFeature(currentShop, "repairs") ? { warranty_days: (editing as { warranty_days?: number | null }).warranty_days || null } : {}),
      // "Sold at the till" — a plain column, so it rides the product row offline.
      ...(cafe || hospitalHasTill(currentShop) ? { is_sellable: editing.is_sellable !== false } : {}),
      ...(typedCost && !currentShop.price_by_markup
        ? { current_cost: editing.current_cost == null || Number.isNaN(Number(editing.current_cost)) ? null : Number(editing.current_cost) }
        : {}),
      // Only markup shops write it, so nobody else's saved % is touched.
      ...(currentShop.price_by_markup
        ? {
            markup_percent: editing.markup_percent == null || Number.isNaN(Number(editing.markup_percent)) ? null : Number(editing.markup_percent),
            current_cost: costBaseFor(editing.current_cost, savedCost, editingCosts),
          }
        : {}),
      stock: editing.id
        ? (items.find((p) => p.id === editing.id)?.stock ?? 0)
        : 0,
      low_stock_threshold,
      unit,
      imei1: !wantsVariants ? ((editing as any).imei1?.trim() || null) : null,
      tracks_imei: (editing as { tracks_imei?: boolean }).tracks_imei !== false,
      imei2: !wantsVariants ? ((editing as any).imei2?.trim() || null) : null,
      expiry_date: !wantsVariants ? ((editing as any).expiry_date || null) : null,
      batch_no: !wantsVariants ? ((editing as any).batch_no?.trim() || null) : null,
      generic_name: (editing as any).generic_name?.trim() || null,
      shelf_location: (editing as any).shelf_location?.trim() || null,
      location_id: editing.location_id ?? null,
      is_service: (editing as any).is_service ?? false,
      is_lab_test: (editing as any).is_lab_test ?? false,
      is_active: editing.is_active !== false,
      // Photo / colour ride the product row like any column. Carried through
      // even while the switch is off, so turning it off hides them, never wipes them.
      image_url: editing.image_url ?? null,
      color: editing.color ?? null,
      // A plain column, so it rides the product row offline; the server sends
      // the product to the online store when the row arrives.
      show_online: editing.show_online === true,
      updated_at: now,
      created_at: editing.id
        ? ((items.find((p) => p.id === editing.id) as any)?.created_at ?? now)
        : now,
    };

    await upsertLocal("products", productPayload, true);

    // Manage variants
    const existingVariants = items.find((p) => p.id === editing.id)?.product_variants ?? [];
    const keptIds = new Set(variants.filter((v) => v.id && !v._new).map((v) => v.id!));

    if (wantsVariants) {
      // Delete removed variants
      const toDelete = existingVariants.filter((v) => v.id && !keptIds.has(v.id)).map((v) => v.id!);
      for (const vid of toDelete) await deleteLocal("product_variants", vid, true);

      const variantSlug = (s: string) =>
        s
          .toUpperCase()
          .replace(/[^A-Z0-9\s/-]/g, "")
          .trim()
          .split(/[\s/]+/)
          .filter(Boolean)
          .join("-")
          .slice(0, 20) || "VAR";

      for (let i = 0; i < variants.length; i++) {
        const v = variants[i];
        const autoSku = `${sku}-${variantSlug(v.name)}`;
        await upsertLocal("product_variants", {
          id: v.id && !v._new ? v.id : uuid(),
          product_id: productId,
          shop_id: currentShop.id,
          name: v.name,
          sku: v.sku?.trim() || autoSku,
          barcode: v.barcode?.trim() || generateBarcode(),
          price_override:
            v.price_override === null || v.price_override === undefined || (v.price_override as unknown as string) === ""
              ? null
              : Number(v.price_override),
          // The variant's own alert; blank falls back to the product's.
          // ⚠️ It used to be overwritten with the product's on every save.
          low_stock_threshold:
            v.low_stock_threshold === null || v.low_stock_threshold === undefined || (v.low_stock_threshold as unknown as string) === ""
              ? low_stock_threshold
              : Number(v.low_stock_threshold),
          sort_order: i,
          imei1: (v as { imei1?: string | null }).imei1?.toString().trim() || null,
          imei2: (v as { imei2?: string | null }).imei2?.toString().trim() || null,
          expiry_date: (v as { expiry_date?: string | null }).expiry_date || null,
          batch_no: (v as { batch_no?: string | null }).batch_no?.toString().trim() || null,
          location_id: v.location_id ?? null,
          updated_at: now,
        }, true);
      }
    } else {
      const toDelete = existingVariants.filter((v) => v.id).map((v) => v.id!);
      for (const vid of toDelete) await deleteLocal("product_variants", vid, true);
    }

    notifyChange("products");

    // Lab factors live server-side (they're catalog config, not POS data), so
    // they need the product pushed first. Everything else is already saved —
    // only the factors are at risk when the terminal is offline.
    // Sale units are catalogue config: they live server-side and the pull
    // brings them back. Pushed after the product so a brand-new product exists
    // by the time the units point at it.
    const units = (editing.sale_units ?? [])
      .map((u) => ({ name: u.name.trim(), factor: parseFloat(u.factor) }))
      .filter((u) => u.name !== "" && Number.isFinite(u.factor) && u.factor > 0);
    if (isOil(currentShop) && !(editing as { is_service?: boolean }).is_service) {
      try {
        await syncNow();
        const res = await rpc<{ ok: boolean; error?: string }>("saveProductUnitsAction", productId, units);
        if (!res.ok) toast.warning(res.error ?? "Sale units could not be saved");
      } catch {
        toast.warning("Saved, but the sale units need a connection — reopen this product once online.");
      }
    }

    // The recipe is checked and saved by the server (ingredients, units, cycles);
    // the product has to reach it first, hence syncNow.
    if (recipe && !("error" in recipe)) {
      const hadRecipe = !!recipeModeOf(editing.recipe_mode);
      if (recipe.mode || hadRecipe) {
        try {
          await syncNow();
          const res = await rpc<{ ok: boolean; error?: string }>("saveProductRecipeAction", {
            product_id: productId, mode: recipe.mode, yield: recipe.yield, lines: recipe.lines,
          });
          if (!res.ok) toast.warning(res.error ?? "The recipe could not be saved");
        } catch {
          toast.warning("Saved, but the recipe needs a connection — reopen this product once online.");
        }
      }
    }

    const labParams = (editing as { lab_parameters?: { name: string; unit?: string | null; normal_range?: string | null }[] }).lab_parameters;
    if ((editing as { is_lab_test?: boolean }).is_lab_test && labParams) {
      try {
        await syncNow();
        const res = await rpc<{ ok: boolean; error?: string }>("saveLabParametersAction", productId, labParams);
        if (!res.ok) toast.warning(res.error ?? "Test factors could not be saved");
      } catch {
        toast.warning("Saved, but the test's factors need a connection — reopen this test once online.");
      }
    }

    // A test's fees live on the server too. Untouched (null) when they never loaded.
    const isTest = !!(editing as { is_lab_test?: boolean }).is_lab_test;
    const wasTest = !!(items.find((p) => p.id === editing.id) as { is_lab_test?: boolean } | undefined)?.is_lab_test;
    if (isHospital(currentShop) && (isTest ? !!editing.fees : wasTest)) {
      try {
        await syncNow();
        const res = await rpc<{ ok: boolean; error?: string }>(
          "saveProductFeesAction", productId, isTest ? draftToFees(editing.fees!) : null,
        );
        if (!res.ok) toast.warning(res.error ?? "Test fees could not be saved");
      } catch {
        toast.warning("Saved, but the test's fees need a connection — reopen this test once online.");
      }
    }

    toast.success(editing.id ? t("products.productUpdated") : t("products.productAdded"));
    setEditing(null);
    load();
  };

  /**
   * Archive (or restore) products. Archived = `is_active: false`, which the
   * till, purchase picker, alerts and reports already skip. Written to the
   * local row and queued, so it works offline like any other product edit.
   */
  const setArchived = async (ids: string[], archived: boolean) => {
    const now = new Date().toISOString();
    for (const id of ids) {
      const prod = items.find((p) => p.id === id);
      if (!prod) continue;
      const { product_variants: _variants, ...row } = prod as Product & { product_variants?: unknown };
      await upsertLocal("products", { ...row, is_active: !archived, updated_at: now }, true);
    }
    notifyChange("products");
    toast.success(`${archived ? "Archived" : "Restored"} ${ids.length} product${ids.length === 1 ? "" : "s"}`);
    sel.clear();
    load();
  };

  /** Show (or hide) products on the online store — a local edit, so it works offline. */
  /** A plain column on the product row, so it works offline like any other edit. */
  const setAtTill = async (ids: string[], sellable: boolean) => {
    const now = new Date().toISOString();
    for (const id of ids) {
      const prod = items.find((p) => p.id === id);
      if (!prod) continue;
      const { product_variants: _variants, ...row } = prod as Product & { product_variants?: unknown };
      await upsertLocal("products", { ...row, is_sellable: sellable, updated_at: now }, true);
    }
    notifyChange("products");
    toast.success(`${ids.length} product${ids.length === 1 ? "" : "s"} ${sellable ? "now sold at the till" : "taken off the till"}`);
    sel.clear();
    load();
  };

  const setOnline = async (ids: string[], online: boolean) => {
    const now = new Date().toISOString();
    for (const id of ids) {
      const prod = items.find((p) => p.id === id);
      if (!prod) continue;
      const { product_variants: _variants, ...row } = prod as Product & { product_variants?: unknown };
      await upsertLocal("products", { ...row, show_online: online, updated_at: now }, true);
    }
    notifyChange("products");
    toast.success(`${online ? "Showing" : "Hid"} ${ids.length} product${ids.length === 1 ? "" : "s"} ${online ? "online" : "from the online store"}`);
    sel.clear();
    load();
  };

  /**
   * Products already sold, bought or returned can't be deleted — their bills
   * would lose the line's product. Mirrors the server's rule (lib/archive on
   * the web), which also archives instead if a delete reaches it anyway.
   */
  const withHistory = async (ids: string[]): Promise<string[]> => {
    if (!currentShop) return [];
    const wanted = new Set(ids);
    const used = new Set<string>();
    for (const table of ["sale_items", "purchase_items", "sale_return_items"]) {
      const rows = await getAll<{ product_id?: string | null }>(table, currentShop.id);
      for (const r of rows) if (r.product_id && wanted.has(r.product_id)) used.add(r.product_id);
    }
    return [...used];
  };

  /**
   * Delete refused — offer Archive instead. Returns true when it handled the ids.
   * An ARCHIVED product is let through: deleting it from the archive is the
   * deliberate second step, and the server deletes it too (bills keep the name).
   */
  const refuseIfUsed = async (ids: string[]): Promise<boolean> => {
    const used = await withHistory(ids.filter((id) => items.find((p) => p.id === id)?.is_active !== false));
    if (!used.length) return false;
    const names = used.map((id) => items.find((p) => p.id === id)?.name ?? "").filter(Boolean);
    const shown = names.slice(0, 3).join(", ") + (names.length > 3 ? ` and ${names.length - 3} more` : "");
    const ok = await confirm({
      title: "Archive instead?",
      description: `Can't delete ${shown}: ${names.length === 1 ? "it is" : "they are"} on past records. Archive instead — hidden, but history stays intact. To remove ${names.length === 1 ? "it" : "them"} for good, delete ${names.length === 1 ? "it" : "them"} again from the archive.`,
      confirmLabel: "Archive",
    });
    if (ok) await setArchived(used, true);
    return true;
  };

  /** Deleting from the archive is for good — say so, since it can't be restored. */
  const ARCHIVED_DELETE = "It will be removed for good and can't be restored. Past bills, purchases and returns keep its name.";
  const remove = async (id: string) => {
    const archived = items.find((p) => p.id === id)?.is_active === false;
    const ok = await confirm({
      title: archived ? "Delete permanently?" : t("products.title"),
      description: archived ? ARCHIVED_DELETE : t("products.deleteConfirm"),
      variant: "destructive",
    });
    if (!ok) return;
    if (await refuseIfUsed([id])) return;
    const prod = items.find((p) => p.id === id);
    const variantIds = (prod?.product_variants ?? []).map((v) => v.id).filter(Boolean) as string[];
    for (const vid of variantIds) await deleteLocal("product_variants", vid, true);
    await deleteLocal("products", id, true);
    notifyChange("products");
    toast.success(t("common.deleted"));
    load();
  };

  // Category filter includes the whole subtree so picking a parent shows the
  // products of its sub-categories too.
  const categoryIds = (() => {
    if (!categoryFilter) return null;
    const ids = new Set<string>([categoryFilter]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const c of categories) {
        if (c.parent_id && ids.has(c.parent_id) && !ids.has(c.id)) {
          ids.add(c.id);
          grew = true;
        }
      }
    }
    return ids;
  })();

  // Filtering by a rack includes every shelf on it.
  const shelfIds = shelfFilter && shelfFilter !== "__none__" ? locationAndDescendants(shelfFilter, locations) : null;

  const archivedCount = items.filter((p) => p.is_active === false).length;
  const filtered = items.filter((p) => {
    if (showArchived !== (p.is_active === false)) return false;
    if (categoryIds && (!p.category_id || !categoryIds.has(p.category_id))) return false;
    if (brandFilter && p.brand_id !== brandFilter) return false;
    if (shelfFilter) {
      // A product is "on" a shelf when it, or any of its variants, is kept there.
      const places = [p.location_id, ...(p.product_variants ?? []).map((v) => v.location_id)].filter(Boolean);
      if (shelfFilter === "__none__" ? places.length > 0 : !places.some((id) => shelfIds?.has(id as string))) return false;
    }
    // Names match by words; barcodes and SKUs only from their start (lib/product-search).
    return productMatchesSearch({ ...p, variants: p.product_variants }, search);
  });

  /**
   * A barcode came in (scanner or Enter in search). If it matches a product,
   * show it; otherwise open the Add form with the barcode pre-filled so the
   * shop can register the item on the spot — the mart stock-in flow.
   */
  const handleBarcode = (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    const match = items.find(
      (p) => p.barcode === code || (p.product_variants ?? []).some((v) => v.barcode === code),
    );
    if (match) {
      setSearch(code);
      toast.success(`Found: ${match.name}`);
    } else {
      setEditing({ ...newBlank(), barcode: code });
      toast.info("New barcode — fill in the details to add this product");
    }
  };

  const sorted = useMemo(() => sortProducts(filtered, sortBy), [filtered, sortBy]);

  const { page, pageSize, setPage, setPageSize, visible, totalItems } = usePagination(
    sorted,
    { key: "products", defaultSize: 20, resetDeps: [search, categoryFilter, brandFilter, shelfFilter, sortBy, items.length] },
  );

  const cur = currentShop?.currency ?? "USD";
  const imeiOnProduct = currentShop?.store_type === "phone" && currentShop?.imei_capture_mode === "product";

  const visibleIds = visible.map((p) => p.id);

  /** A product with variants is low when ANY variant is at or under its own alert. */
  const isLowStock = (p: Product) => {
    if (p.is_service) return false;
    const vs = p.product_variants ?? [];
    if (vs.length > 0) {
      return vs.some((v) => Number(v.stock) <= Number(v.low_stock_threshold ?? p.low_stock_threshold ?? 0));
    }
    return Number(p.stock) <= Number(p.low_stock_threshold ?? 0);
  };

  const totalStock = (p: Product) => {
    const variants = p.product_variants ?? [];
    if (variants.length > 0) return variants.reduce((a, v) => a + Number(v.stock), 0);
    return Number(p.stock);
  };

  const bulkDelete = async () => {
    if (sel.count === 0) return;
    const allArchived = sel.ids.every((id) => items.find((p) => p.id === id)?.is_active === false);
    const ok = await confirm({
      title: allArchived ? "Delete permanently?" : t("bulk.deleteTitle"),
      description: allArchived
        ? `${sel.count} archived product${sel.count === 1 ? "" : "s"}: ${ARCHIVED_DELETE.replace("It", sel.count === 1 ? "It" : "They").replace("its name", sel.count === 1 ? "its name" : "their names")}`
        : t("bulk.deleteConfirm", { count: sel.count }),
      variant: "destructive",
    });
    if (!ok) return;
    const ids = sel.ids;
    if (await refuseIfUsed(ids)) return;
    for (const id of ids) {
      const prod = items.find((p) => p.id === id);
      const variantIds = (prod?.product_variants ?? []).map((v) => v.id).filter(Boolean) as string[];
      for (const vid of variantIds) await deleteLocal("product_variants", vid, true);
      await deleteLocal("products", id, true);
    }
    notifyChange("products");
    toast.success(t("bulk.deleted", { count: ids.length }));
    sel.clear();
    load();
  };

  const bulkExport = () => {
    const rows = items.filter((p) => sel.has(p.id));
    if (rows.length === 0) return toast.error(t("bulk.nothingExported"));
    downloadCsv(`products-${new Date().toISOString().slice(0, 10)}`, rows, [
      { header: "Name", value: (r) => r.name },
      { header: "SKU", value: (r) => r.sku ?? "" },
      { header: "Barcode", value: (r) => r.barcode ?? "" },
      { header: "Category", value: (r) => r.category ?? "" },
      { header: "Brand", value: (r) => r.brand ?? "" },
      { header: "Selling Price", value: (r) => r.price },
      { header: "Stock", value: (r) => totalStock(r) },
      { header: "Variants", value: (r) => (r.product_variants ?? []).length },
      { header: "Unit", value: (r) => r.unit ?? "" },
      { header: "Low Stock At", value: (r) => r.low_stock_threshold },
      { header: "Active", value: (r) => (r.is_active ? "yes" : "no") },
    ]);
    toast.success(t("bulk.exported", { count: rows.length }));
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{t("products.title")}</h1>
          <p className="text-muted-foreground mt-1">{t("products.itemsInCatalog", { count: items.length })}</p>
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <Button size="lg" variant="outline" onClick={() => setImportOpen(true)}>
              <Upload className="size-4 mr-2" /> Import
            </Button>
            <Button size="lg" onClick={() => setEditing(newBlank())} className="bg-gradient-primary hover:opacity-90 text-primary-foreground">
              <Plus className="size-4 mr-2" /> {t("products.addNew")}
            </Button>
          </div>
        )}
      </header>

      <PageTip id="products.intro" title={`Products are the heart of your ${businessWords().one}`}>
        Every line here can be sold at POS. Set a <b>low-stock threshold</b> to get warned before you run out, add a <b>barcode</b> to scan
        at checkout, and use <b>variants</b> (size / color / flavor) when one product has several options. Tap <b>Import</b> to load a CSV.
      </PageTip>

      <div className="flex flex-wrap gap-2">

        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input placeholder={t("products.searchPlaceholder")} aria-label={t("products.searchPlaceholder")} value={search} onChange={(e) => { setSearch(e.target.value); updateParams(e.target.value, categoryFilter, brandFilter); }} onKeyDown={(e) => { if (e.key === "Enter" && search.trim() && filtered.length === 0) { handleBarcode(search); } }} className="ps-9" />
        </div>
        <Select
          value={categoryFilter ?? "__all__"}
          onValueChange={(v) => {
            const next = v === "__all__" ? null : v;
            setCategoryFilter(next);
            updateParams(search, next, brandFilter);
          }}
        >
          <SelectTrigger className="w-full sm:w-44" aria-label="Filter by category">
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All categories</SelectItem>
            {categories.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {`${"   ".repeat(c.depth)}${c.depth > 0 ? "↳ " : ""}${c.name}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={brandFilter ?? "__all__"}
          onValueChange={(v) => {
            const next = v === "__all__" ? null : v;
            setBrandFilter(next);
            updateParams(search, categoryFilter, next);
          }}
        >
          <SelectTrigger className="w-full sm:w-40" aria-label="Filter by brand">
            <SelectValue placeholder="All brands" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All brands</SelectItem>
            {brands.map((b) => (
              <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {locations.length > 0 && (
          <Select value={shelfFilter ?? "__all__"} onValueChange={(v) => setShelfFilter(v === "__all__" ? null : v)}>
            <SelectTrigger className="w-full sm:w-44" aria-label="Filter by shelf">
              <MapPin className="size-4 me-1 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="All shelves" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All shelves</SelectItem>
              <SelectItem value="__none__">Not on a shelf</SelectItem>
              {flattenLocations(locations).map(({ row, depth }) => (
                <SelectItem key={row.id} value={row.id}>
                  {`${"   ".repeat(depth)}${depth > 0 ? "↳ " : ""}${row.name}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select value={sortBy} onValueChange={(v) => changeSort(v as SortKey)}>
          <SelectTrigger className="w-full sm:w-44" aria-label="Sort products">
            <ArrowUpDown className="size-4 me-1 shrink-0 text-muted-foreground" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SORT_OPTIONS.map((o) => <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={() => { setScanTarget("lookup"); setScannerOpen(true); }} aria-label="Scan barcode"><ScanBarcode className="size-4" /></Button>
        {(archivedCount > 0 || showArchived) && (
          <Button variant={showArchived ? "secondary" : "ghost"} onClick={() => { setShowArchived((v) => !v); sel.clear(); }}>
            <Archive className="size-4 me-1.5" />
            {showArchived ? "Back to active" : `Archived (${archivedCount})`}
          </Button>
        )}
      </div>

      <BulkActionBar
        selectedCount={sel.count}
        onClear={sel.clear}
        onExport={bulkExport}
        onDelete={canEdit ? bulkDelete : undefined}
        canDelete={canEdit}
        onArchive={canEdit ? () => void setArchived(sel.ids, !showArchived) : undefined}
        restoring={showArchived}
        extra={canEdit && !showArchived ? (
          <>
            <Button size="sm" variant="outline" onClick={() => setPriceOpen(true)}>
              <BadgeDollarSign className="size-4 me-1.5" /> Change price
            </Button>
            {hospitalHasTill(currentShop) && (() => {
              const picked = items.filter((p) => sel.has(p.id));
              const allSold = picked.length > 0 && picked.every((p) => p.is_sellable !== false);
              return (
                <Button size="sm" variant="outline" onClick={() => void setAtTill(sel.ids, !allSold)}>
                  <ShoppingCart className="size-4 me-1.5" /> {allSold ? "Take off the till" : "Sell at the till"}
                </Button>
              );
            })()}
            {onlineOn && (() => {
              // One button that flips the selection: show it all, unless all of it is already online.
              const picked = items.filter((p) => sel.has(p.id));
              const allOnline = picked.length > 0 && picked.every((p) => p.show_online);
              return (
                <Button size="sm" variant="outline" onClick={() => void setOnline(sel.ids, !allOnline)}>
                  <Globe className="size-4 me-1.5" /> {allOnline ? "Hide online" : "Show online"}
                </Button>
              );
            })()}
          </>
        ) : undefined}
      />
      <BulkPriceDialog
        open={priceOpen}
        products={items.filter((p) => sel.has(p.id)).map((p) => ({
          id: p.id, name: p.name, price: Number(p.price),
          has_variant_prices: (p.product_variants ?? []).some((v) => v.price_override != null),
        }))}
        onClose={() => setPriceOpen(false)}
        formatMoney={(n) => formatMoney(n, currentShop?.currency ?? "PKR")}
        onApply={applyBulkPriceLocal}
      />

      {(() => {
        // The tiles describe what the table is showing: a category, brand or
        // search narrows both, so "Inventory value" on an iPhone filter is the
        // iPhones' value, not the whole shop's. Services hold no stock, so
        // they never count toward stock, value or low stock (as on the web).
        const narrowed = filtered.length !== items.length;
        const totalProducts = filtered.length;
        const stocked = filtered.filter((p) => !p.is_service);
        const totalUnits = stocked.reduce((a, p) => a + totalStock(p), 0);
        const totalInventoryValue = stocked.reduce((a, p) => a + (Number(p.price) || 0) * totalStock(p), 0);
        const lowStockCount = stocked.filter(isLowStock).length;
        return (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Card className="p-4">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">{t("products.title")}</div>
              <div className="text-lg sm:text-2xl font-bold tabular-nums mt-1 break-words leading-tight">{totalProducts}</div>
              {narrowed && <div className="text-[10px] text-muted-foreground mt-0.5">matching · of {items.length} in catalog</div>}
            </Card>
            <Card className="p-4">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Total stock</div>
              <div className="text-lg sm:text-2xl font-bold tabular-nums mt-1 break-words leading-tight">{formatQty(totalUnits)}</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Inventory value</div>
              <div className="text-lg sm:text-2xl font-bold tabular-nums mt-1 break-words leading-tight">{formatMoney(totalInventoryValue, cur)}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5">if all sold at list price</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Low stock</div>
              <div className={`text-lg sm:text-2xl font-bold tabular-nums mt-1 break-words leading-tight ${lowStockCount > 0 ? "text-warning" : ""}`}>{lowStockCount}</div>
            </Card>
          </div>
        );
      })()}

      <Card className="shadow-card overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-muted-foreground">{t("common.loading")}</div>
        ) : filtered.length === 0 ? (
          <div className="p-16 text-center">
            <PackageIcon className="size-12 mx-auto text-muted-foreground/40 mb-3" />
            <p className="text-muted-foreground">{showArchived ? "No archived products." : t("products.empty")}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm table-cards">
              <thead className="bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2.5 w-10">
                    <Checkbox
                      checked={sel.allChecked(visibleIds) ? true : sel.someChecked(visibleIds) ? "indeterminate" : false}
                      onCheckedChange={(v) => sel.setAll(visibleIds, !!v)}
                      aria-label="select all"
                    />
                  </th>
                  <th className="text-start px-3 py-2.5 font-semibold">{t("common.name")}</th>
                  <th className="text-start px-3 py-2.5 font-semibold hidden md:table-cell">{t("products.sku")} / {t("products.barcode")}</th>
                  <th className="text-end px-3 py-2.5 font-semibold">{t("common.price")}</th>
                  <th className="text-end px-3 py-2.5 font-semibold">{t("common.stock")}</th>
                  <th className="px-3 py-2.5"></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((p) => {
                  const variantsCount = (p.product_variants ?? []).length;
                  const stock = totalStock(p);
                  // Services (lab tests, labour) hold no stock — a 0 here reads
                  // as "out of stock", which is wrong and alarming.
                  const low = isLowStock(p);
                  return (
                    <tr key={p.id} className={`border-t border-border/60 even:bg-muted/25 hover:bg-muted/50 ${sel.has(p.id) ? "!bg-primary/5" : ""}`}>
                      <td className="px-3 py-2.5">
                        <Checkbox
                          checked={sel.has(p.id)}
                          onCheckedChange={(v) => sel.toggle(p.id, !!v)}
                          aria-label={`select ${p.name}`}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        {(() => {
                          // One quiet grey line of facts under the name instead
                          // of a row of bordered tags. Only what makes a product
                          // behave differently at the till keeps a colour.
                          const kindLabel = cafe && (recipeModeOf(p.recipe_mode) || (p.is_service && !usesRecipes(currentShop)))
                            ? (p.is_service ? (p.is_sellable === false ? "Not tracked" : "Made on the spot")
                              : p.recipe_mode === "batch" ? (productsWithRecipe.has(p.id) ? "Batch recipe" : "Prepared ahead")
                              : p.recipe_mode === "deal" ? "Deal" : "Made to order")
                            : null;
                          const special = kindLabel && kindLabel !== "Not tracked" ? kindLabel : null;
                          const facts = [
                            p.is_active === false ? "Archived" : null,
                            cafe && p.is_sellable === false ? "Not sold at the till" : null,
                            offTillReason(currentShop, p),
                            kindLabel === "Not tracked" ? "Stock not tracked" : null,
                            variantsCount > 0 ? t("products.variantsCount", { count: variantsCount }) : null,
                            p.category,
                            p.brand,
                          ].filter(Boolean);
                          return (
                            <div className="flex items-start gap-2.5">
                              {lookOn && <ProductThumb name={p.name} imageUrl={p.image_url} color={p.color} placeholder className="size-9 mt-0.5" />}
                              <div className="min-w-0">
                              <div className="font-medium flex items-center gap-2">
                                {p.name}
                                {onlineOn && p.show_online && (
                                  <Globe className="size-3.5 text-primary shrink-0" aria-label="Shown online" />
                                )}
                                {special && (
                                  <span className="text-[10px] uppercase tracking-wide bg-primary/10 text-primary rounded px-1.5 py-0.5 font-semibold">
                                    {special}
                                  </span>
                                )}
                              </div>
                              {facts.length > 0 && (
                                <div className="text-xs text-muted-foreground flex items-center gap-1">
                                  {variantsCount > 0 && <Layers className="size-3" />}
                                  {facts.join(" · ")}
                                </div>
                              )}
                              {(() => {
                                const place = whereKept(p, null, locations);
                                return place ? (
                                  <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                                    <MapPin className="size-3" /> {place}
                                  </div>
                                ) : null;
                              })()}
                              </div>
                            </div>
                          );
                        })()}
                      </td>
                      <td data-label={`${t("products.sku")} / ${t("products.barcode")}`} className="px-3 py-2.5 hidden md:table-cell font-mono text-xs text-muted-foreground">
                        {p.sku || "—"} {p.barcode && <span className="ms-2">· {p.barcode}</span>}
                      </td>
                      <td data-label={t("common.price")} className="px-3 py-2.5 text-end font-semibold tabular-nums">
                        {/* An unpriced raw material reads as blank, not "PKR 0.00". */}
                        {(() => {
                          const suit = listedSuitPrice(currentShop, p);
                          if (suit != null) {
                            const word = clothSettingsOf(currentShop?.cloth_settings).suit_label;
                            return (
                              <span className="inline-flex flex-col items-end leading-tight">
                                {!suitsOnly(currentShop) && <span>{formatMoney(p.price, cur)} <span className="text-xs font-normal text-muted-foreground">/ metre</span></span>}
                                <span className={suitsOnly(currentShop) ? "" : "text-xs font-normal text-muted-foreground"}>{formatMoney(suit, cur)} / {word}</span>
                              </span>
                            );
                          }
                          if (!(Number(p.price) > 0)) return <span className="text-muted-foreground font-normal">—</span>;
                          const sp = productSellingPrice(!!currentShop?.discount_prices_enabled, p.price, (p as { discounted_price?: number | null }).discounted_price);
                          if (sp.list_price == null) return formatMoney(p.price, cur);
                          return (
                            <span className="inline-flex flex-col items-end leading-tight">
                              <span>{formatMoney(sp.price, cur)}</span>
                              <span className="text-[11px] font-normal text-muted-foreground">
                                <s>{formatMoney(sp.list_price, cur)}</s>{" "}
                                <span className="text-success font-semibold">{offLabel(offPercent(sp.list_price, sp.price), false)}</span>
                              </span>
                            </span>
                          );
                        })()}
                      </td>
                      <td data-label={t("common.stock")} className={`px-3 py-2.5 text-end font-semibold tabular-nums ${low ? "text-warning" : ""}`}>
                        {p.is_service ? null : <>{formatQty(stock)} <span className="text-xs font-normal text-muted-foreground">{p.unit}</span></>}
                      </td>
                      <td className="px-2 py-1.5 text-end whitespace-nowrap">
                        <RowActions
                          actions={[
                            { label: t("common.details"), icon: Eye, onClick: () => setDetails(p) },
                            { label: t("common.edit"), icon: Edit2, onClick: () => startEdit(p), hidden: !canEdit },
                            { label: t("products.printSticker"), icon: Printer, onClick: () => setStickerProduct(p), disabled: !p.barcode && !(p.product_variants ?? []).some((v) => v.barcode && (v as { is_active?: boolean }).is_active !== false) },
                            {
                              label: p.is_active === false ? "Restore" : "Archive",
                              icon: p.is_active === false ? ArchiveRestore : Archive,
                              onClick: () => setArchived([p.id], p.is_active !== false),
                              hidden: !canEdit,
                            },
                            { label: t("common.delete"), icon: Trash2, onClick: () => remove(p.id), destructive: true, hidden: !canEdit },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pagination
              page={page}
              pageSize={pageSize}
              totalItems={totalItems}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          </div>
        )}
      </Card>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent data-add-new="product" className="sm:max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing?.id ? t("products.edit") : t("products.newProduct")}</DialogTitle></DialogHeader>
          {editing && (
            <ProductFormFields
              value={editing}
              onChange={setEditing}
              onScanBarcode={() => { setScanTarget("field"); setScannerOpen(true); }}
              locations={locations}
              purchaseCosts={editingCosts}
              savedCost={savedCost}
              recipeIngredients={recipeIngredients}
              productId={editing.id ?? null}
              onUploadImage={lookOn ? uploadProductImage : undefined}
              offerOnline={onlineOn}
            />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>{t("common.cancel")}</Button>
            <Button onClick={save} className="bg-gradient-primary hover:opacity-90 text-primary-foreground">
              {editing?.id ? t("common.saveChanges") : t("products.addNew")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BarcodeScanner
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => {
          setScannerOpen(false);
          if (scanTarget === "field" && editing) {
            setEditing({ ...editing, barcode: code });
            toast.success(t("products.scanned", { code }));
          } else {
            handleBarcode(code);
          }
        }}
      />

      {stickerProduct && (
        <BarcodeStickerDialog
          open={!!stickerProduct}
          onClose={() => setStickerProduct(null)}
          product={{
            ...stickerProduct,
            // Archived variants stay off the sticker list, as they do off the till.
            variants: (stickerProduct.product_variants ?? []).filter((v) => (v as { is_active?: boolean }).is_active !== false)
              .map((v, i) => ({ id: v.id ?? `v${i}`, name: v.name, barcode: v.barcode ?? null, price_override: v.price_override ?? null })),
          }}
          currency={cur}
          discounts={!!currentShop?.discount_prices_enabled}
          print={printLabelHtml}
        />
      )}

      {details && (
        <DetailsDialog
          open={!!details}
          onClose={() => setDetails(null)}
          title={details.name}
          subtitle={[details.category, details.brand].filter(Boolean).join(" · ") || undefined}
          media={lookOn && (details.image_url || details.color) ? (
            <ProductThumb
              name={details.name}
              imageUrl={details.image_url}
              color={details.color}
              className={details.image_url ? "w-full max-w-xs aspect-square" : "w-full h-20"}
              rounded="rounded-xl"
              textClassName="text-2xl"
            />
          ) : undefined}
          rows={[
            { label: "Brand", value: details.brand ?? "—" },
            { label: t("products.sku"), value: details.sku ?? "—" },
            { label: t("products.barcode"), value: details.barcode ?? "—" },
            { label: t("products.sellingPrice"), value: formatMoney(details.price, cur) },
            { label: t("common.stock"), value: `${formatQty(totalStock(details))} ${details.unit ?? ""}` },
            { label: t("products.lowStockAt"), value: `${formatQty(details.low_stock_threshold)} ${details.unit ?? ""}` },
            { label: t("common.status"), value: details.is_active ? t("common.active") : t("common.inactive") },
            ...((details.product_variants ?? []).length > 0
              ? [{
                  label: t("products.variants"),
                  full: true,
                  value: (
                    <div className="border rounded-md divide-y mt-1">
                      {(details.product_variants ?? []).map((v) => (
                        <div key={v.id} className="flex justify-between p-2 text-xs gap-2">
                          <span className="min-w-0 flex-1 truncate">
                            {v.name}
                            {v.sku && <span className="ms-2 font-mono text-muted-foreground">{v.sku}</span>}
                          </span>
                          <span className="tabular-nums shrink-0">
                            {formatMoney(v.price_override ?? details.price, cur)} · {formatQty(v.stock)} {details.unit ?? ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  ),
                }]
              : []),
          ]}
          footer={canEdit ? (
            <Button variant="outline" onClick={() => { startEdit(details); setDetails(null); }}>{t("common.edit")}</Button>
          ) : null}
        />
      )}
      {currentShop && (
        <ImportProductsDialog
          open={importOpen}
          onClose={() => setImportOpen(false)}
          shopId={currentShop.id}
          onImported={load}
        />
      )}
      {confirmDialog}
    </div>
  );
}
