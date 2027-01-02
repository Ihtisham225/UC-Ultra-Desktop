import { businessWords } from "@/lib/business-word";
import { STORE_TYPES, STORE_TYPE_LABELS } from "@/lib/store-types";
import { normalizeTables } from "@/lib/cafe-order";
import { orderTypeSettings, serializeOrderTypes, type OrderTypeSetting } from "@/lib/order-types";
import { OrderTypesSettings } from "@/components/settings/OrderTypesSettings";
import { useEffect, useMemo, useRef, useState } from "react";
import { WhatsAppTargetSetting } from "@/components/WhatsAppChooser";
import {
  DATE_FORMATS, TIME_FORMATS, DEFAULT_DATE_FORMAT, DEFAULT_TIME_FORMAT, fmtDate, fmtDateTime, getDatePrefs, isDateFormat,
  type DateFormatId, type TimeFormatId,
} from "@/lib/date-format";
import { DEFAULT_RANGE_OPTIONS, defaultRangeOf, type DefaultRange } from "@/lib/default-range";
import { branchColorOf, type BranchColorKey } from "@/lib/branch-label";
import { BranchNameSettings } from "@/components/settings/BranchNameSettings";
import { useNavigate } from "react-router-dom";
import { leaveDeletedShop, refreshShops } from "@/lib/deviceSession";
import { useTranslation } from "react-i18next";
import { API_BASE, rpc, uploadShopLogo } from "@/lib/apiClient";
import { NavOrderEditor } from "@/components/settings/NavOrderEditor";
import { BranchesCard, ClearStoreDataCard, ImportFromBranchCard, type BranchToolsApi } from "@/components/settings/BranchTools";
import { syncNow } from "@/lib/syncEngine";
import { useAppNav } from "@/hooks/useAppNav";
import type { NavOrder } from "@/lib/nav-order";
import { useShop } from "@/contexts/ShopContext";
import { RaastQrCard } from "@/components/RaastQrCard";
import { ReminderSettings } from "@/components/ReminderSettings";
import { SHOP_FEATURES, featuresOf, type ShopFeatures } from "@/lib/shop-features";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { isStaffAddress, signInName } from "@/lib/sign-in-name";
import { toast } from "sonner";
import { Upload, Download, Trash2, User as UserIcon, Store, Hospital, Receipt, Bell, Shield, TrendingUp, Layers, Keyboard, Palette, ShieldCheck } from "lucide-react";
import { SecuritySettings } from "@/components/security/SecuritySettings";
import { StoreLocksSettings } from "@/components/security/StoreLocksSettings";
import { AppearanceSettings } from "@/components/appearance/AppearanceSettings";
import { JobProcessesSection } from "@/components/JobProcessesSection";
import { isHandicraft } from "@/lib/handicraft";
import { isHospital } from "@/lib/hospital";
import { DEFAULT_HOSPITAL_SERVICES, hospitalServicesOf, type HospitalServices } from "@/lib/hospital-services";
import { ClothSettingsCard } from "@/components/settings/ClothSettingsCard";
import { clothSettingsOf, DEFAULT_CLOTH_SETTINGS, type ClothSettings } from "@/lib/cloth";
import { ClinicSettingsCard } from "@/components/settings/ClinicSettingsCard";
import { clinicSettingsOf, DEFAULT_CLINIC_SETTINGS, type ClinicSettings } from "@/lib/clinic-settings";
import { HospitalServicesSettings } from "@/components/settings/HospitalServicesSettings";
import { featureFor, receiptSectionFor, settingsTabFor, shopSectionFor, firstVisible } from "@/lib/settings-sections";
import { numberFormats, type NumberFormat, type RegisterSequence } from "@/lib/number-format";
import { printNotesOf, type PrintNotes } from "@/lib/print-notes";
import { RegisterNumbersSettings, PrintNotesSettings } from "@/components/settings/HospitalSettings";
import { usePageMeta } from "@/hooks/usePageMeta";
import { ReceiptPreview } from "@/components/ReceiptPreview";
import { PosShortcutsGuide } from "@/components/PosShortcutsGuide";
import { AppShortcutsGuide } from "@/components/shortcuts/AppShortcutsGuide";
import { AppUpdateCard } from "@/components/AppUpdateCard";
import { RichTextEditor } from "@/components/RichTextEditor";
import { AppVersionBadge } from "@/components/AppVersionBadge";
import { SignInMethodsCard } from "@/components/SignInMethodsCard";
import { PartyFieldsEditor, PartyFieldsReceiptSwitches } from "@/components/PartyFieldsSettings";
import { ReturnReceiptSettings } from "@/components/ReturnReceiptSettings";
import { ReceiptSlipSettings } from "@/components/ReceiptSlipSettings";
import { normalizeReceiptSlips, type ReceiptSlipOptions } from "@/lib/receipt-slips";
import { ReceiptPrinterSettings } from "@/components/settings/ReceiptPrinterSettings";
import { NumberingSettings, type NumberingApi } from "@/components/settings/NumberingSettings";
import type { SequenceState } from "@/lib/numbering-locks";
import { PrintHeaderSettings } from "@/components/PrintHeaderSettings";
import { printHeaderIsSet } from "@/lib/print-header";
import { POS_COST_OPTIONS, posCostBasis, type PosCostBasis } from "@/lib/pos-cost";
import { normalizeReturnReceiptOptions, type ReturnReceiptOptions } from "@/lib/return-receipt";
import type { PartyField } from "@/lib/party-fields";

const CURRENCIES = ["USD", "EUR", "GBP", "AED", "SAR", "KWD", "BHD", "OMR", "QAR", "JOD", "EGP", "INR", "PKR", "NGN", "KES", "ZAR", "BRL", "MXN"];

/** The example date in the Date & time picker — an afternoon, so the time shows PM. */
const SAMPLE_DATE = new Date(2026, 8, 30, 14, 30);

// rpc() is variadic: each argument is passed as itself, never as an array.
const branchApi: BranchToolsApi = {
  listBranches: () => rpc("listMyBranchesAction"),
  clearData: (confirmName) => rpc("clearShopDataAction", confirmName),
  // Drop the deleted store from the shop switcher straight away.
  deleteBranch: async (shopId, confirmName) => {
    const res = await rpc<Awaited<ReturnType<BranchToolsApi["deleteBranch"]>>>("deleteBranchAction", shopId, confirmName);
    if (res.ok) await refreshShops().catch(() => {});
    return res;
  },
  importFromBranch: (input) => rpc("importFromBranchAction", input),
};

/** Settings → Numbering, over the server (sequences are counted there, never on a till). */
const numberingApi: NumberingApi = {
  load: () => rpc<SequenceState[]>("getNumberingStateAction"),
  lock: (seq, input) => rpc<{ ok: boolean; error?: string }>("lockNumberingAction", seq, input),
};

type RemindersApi = Parameters<typeof ReminderSettings>[0]["api"];
const remindersApi: RemindersApi = {
  load: (...a) => rpc("loadReminderSettingsAction", ...a),
  save: (...a) => rpc("saveReminderSettingsAction", ...a),
};

export default function Settings() {
  usePageMeta({ title: "Settings — UCU", description: "Configure your business name, logo, currency, tax and receipt details.", path: "/settings" });
  const { t } = useTranslation();
  const { currentShop, role, refresh, shops, hasPerm } = useShop();
  const { groups: navGroups } = useAppNav();
  const { user } = useAuth();

  const [displayName, setDisplayName] = useState("");

  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [tax, setTax] = useState("0");
  const [purchaseTax, setPurchaseTax] = useState("0");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  const [header, setHeader] = useState("");
  const [footer, setFooter] = useState("");
  const [terms, setTerms] = useState("");
  const [printTerms, setPrintTerms] = useState(true);
  const [showTax, setShowTax] = useState(true);
  const [storeType, setStoreType] = useState("other");
  const [allowNegative, setAllowNegative] = useState(false);
  /** Cafe shops: the tables offered for dine-in, one per line while typed. */
  const [cafeTables, setCafeTables] = useState("");
  // Saved as the shop's own list; null until the shop has loaded.
  const [orderTypes, setOrderTypes] = useState<OrderTypeSetting[] | null>(null);
  const [cafeRecipes, setCafeRecipes] = useState(true);
  const [rawMaterials, setRawMaterials] = useState(true);
  const [chequesOn, setChequesOn] = useState(false);
  const [chequeDays, setChequeDays] = useState("10");
  const [daybookOn, setDaybookOn] = useState(false);
  const [extra, setExtra] = useState<ShopFeatures>(featuresOf(null));
  const [cloth, setCloth] = useState<ClothSettings>(DEFAULT_CLOTH_SETTINGS);
  const [purchaseExpenses, setPurchaseExpenses] = useState(true);
  const [priceByMarkup, setPriceByMarkup] = useState(false);
  const [salesmenOn, setSalesmenOn] = useState(false);
  const [discountPrices, setDiscountPrices] = useState(false);
  const [productLook, setProductLook] = useState(false);
  const [dateFormat, setDateFormat] = useState<string>(DEFAULT_DATE_FORMAT);
  const [timeFormat, setTimeFormat] = useState<string>(DEFAULT_TIME_FORMAT);
  /** What From / To open on everywhere; null = each page's own. */
  const [dateRangeStart, setDateRangeStart] = useState<DefaultRange | null>(null);
  const [branchName, setBranchName] = useState("");
  const [branchColor, setBranchColor] = useState<BranchColorKey | null>(null);
  const [showCostInPos, setShowCostInPos] = useState(false);
  const [costBasis, setCostBasis] = useState<PosCostBasis>("average");
  const [labTests, setLabTests] = useState(false);
  const [clinic, setClinic] = useState<ClinicSettings>(DEFAULT_CLINIC_SETTINGS);
  const [hospitalServices, setHospitalServices] = useState<HospitalServices>(DEFAULT_HOSPITAL_SERVICES);
  const [imeiMode, setImeiMode] = useState<"sale" | "product">("sale");
  const [showCustomer, setShowCustomer] = useState(false);
  const [showImei, setShowImei] = useState(false);
  const [showPrevBalance, setShowPrevBalance] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [showLogo, setShowLogo] = useState(false);
  const [showShelf, setShowShelf] = useState(false);
  const [returnReceipt, setReturnReceipt] = useState<ReturnReceiptOptions>(() => normalizeReturnReceiptOptions(null));
  const [receiptSlips, setReceiptSlips] = useState<ReceiptSlipOptions>(() => normalizeReceiptSlips(null));
  /** The shop's own customer / supplier fields — Shop tab edits them, Receipt tab picks the printed ones. */
  const [partyFields, setPartyFields] = useState<PartyField[]>([]);

  const [notifyLow, setNotifyLow] = useState(true);
  const [notifyDaily, setNotifyDaily] = useState(false);
  const [investorsOn, setInvestorsOn] = useState(false);
  const [investorMode, setInvestorMode] = useState<"individual" | "shared" | "both">("individual");
  const [investorCommission, setInvestorCommission] = useState("0");
  const [investorDeductExpenses, setInvestorDeductExpenses] = useState(true);

  const [busy, setBusy] = useState(false);

  useEffect(() => { document.title = "UCU"; }, []);

  useEffect(() => {
    if (currentShop) {
      setName(currentShop.name);
      setCurrency(currentShop.currency);
      setTax(String(currentShop.tax_rate));
      setPurchaseTax(String(currentShop.purchase_tax_rate ?? 0));
      setHeader(currentShop.receipt_header ?? "");
      setFooter(currentShop.receipt_footer ?? "");
      setTerms(currentShop.receipt_terms ?? "");
      setPrintTerms(currentShop.print_terms_by_default !== false);
      setAddress(currentShop.address ?? "");
      setPhone(currentShop.phone ?? "");
      setEmail(currentShop.email ?? "");
      setLogoUrl(currentShop.logo_url ?? null);
      setShowTax(currentShop.show_tax_line ?? true);
      setStoreType(currentShop.store_type ?? "other");
      setLabTests(!!currentShop.lab_tests_enabled);
      setHospitalServices(hospitalServicesOf(currentShop.hospital_services));
      setClinic(clinicSettingsOf(currentShop.clinic_settings));
      setAllowNegative(!!currentShop.allow_negative_stock);
      setRegisterFormats(numberFormats(currentShop.number_formats));
      setPrintNotes(printNotesOf(currentShop.print_notes));
      setCafeTables((currentShop.cafe_tables ?? []).join("\n"));
      setOrderTypes(orderTypeSettings(currentShop));
      setCafeRecipes(currentShop.cafe_recipes !== false);
      setRawMaterials(currentShop.raw_materials_enabled !== false);
      setChequesOn(!!currentShop.cheques_enabled);
      setChequeDays(String(currentShop.cheque_reminder_days ?? 10));
      setDaybookOn(!!currentShop.daybook_enabled);
      setExtra(featuresOf(currentShop.extra_features));
      setPriceByMarkup(!!currentShop.price_by_markup);
      setCloth(clothSettingsOf(currentShop.cloth_settings));
      setPurchaseExpenses(currentShop.purchase_expenses_enabled !== false);
      setSalesmenOn(!!currentShop.salesmen_enabled);
      setDiscountPrices(!!currentShop.discount_prices_enabled);
      setProductLook(!!currentShop.product_look_enabled);
      setDateFormat(isDateFormat(currentShop.date_format) ? currentShop.date_format : DEFAULT_DATE_FORMAT);
      setTimeFormat(currentShop.time_format === "24h" ? "24h" : DEFAULT_TIME_FORMAT);
      setDateRangeStart(defaultRangeOf(currentShop.default_date_range));
      setBranchName(currentShop.branch_label ?? "");
      setBranchColor(branchColorOf(currentShop.branch_color));
      setShowCostInPos(!!currentShop.show_cost_in_pos);
      setCostBasis(posCostBasis(currentShop.pos_cost_basis));
      setImeiMode((currentShop.imei_capture_mode as "sale" | "product") ?? "sale");
      setShowCustomer(currentShop.show_customer_on_receipt ?? false);
      setShowImei(currentShop.show_imei_on_receipt ?? false);
      setShowPrevBalance(currentShop.show_previous_balance_on_receipt ?? false);
      setShowNotes(currentShop.show_notes_on_receipt ?? false);
      setShowLogo(currentShop.show_logo_on_receipt ?? false);
      setShowShelf(currentShop.show_shelf_on_receipt ?? false);
      setReturnReceipt(currentShop.return_receipt ?? normalizeReturnReceiptOptions(null, currentShop.show_previous_balance_on_receipt));
      setReceiptSlips(currentShop.receipt_slips ?? normalizeReceiptSlips(null));
      setPartyFields(currentShop.party_fields ?? []);
      setNotifyLow(currentShop.notify_low_stock ?? true);
      setNotifyDaily(currentShop.notify_daily_summary ?? false);
      setInvestorsOn(currentShop.investors_enabled ?? false);
      setInvestorMode(currentShop.investor_mode ?? "individual");
      setInvestorCommission(String(currentShop.investor_default_commission ?? 0));
      setInvestorDeductExpenses(currentShop.investor_deduct_expenses ?? true);
    }
  }, [currentShop]);

  // The display name is in the cached device session, which is refreshed on
  // focus and every minute (refreshShops) — each refresh is a new `user`
  // object. ⚠️ Keyed on the NAME, and only while the box still shows what the
  // session last said, or a refresh wiped whatever was being typed.
  const sessionName = user?.display_name ?? "";
  const syncedName = useRef("");
  useEffect(() => {
    if (!sessionName) return;
    const previous = syncedName.current;
    syncedName.current = sessionName;
    setDisplayName((current) => (current === previous || current === "" ? sessionName : current));
  }, [sessionName]);

  const canEdit = role === "owner";
  const canEditShop = hasPerm("settings", "edit");
  // Re-read against the store type picked in the form, so choosing "Oil" here
  // brings its Oil change row up before saving.
  const typesForForm = orderTypes
    ? orderTypeSettings({ store_type: storeType, order_types: orderTypes }, { keepBlank: true })
    : null;
  const dineInOn = !!typesForForm?.some((t) => t.key === "dine_in" && t.enabled);

  const saveProfile = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const res = await rpc<{ ok: boolean; error?: string }>("updateProfileAction", displayName);
      if (!res.ok) return toast.error(res.error ?? "Failed");
      // Re-read the user so the sidebar shows the new name now, not in a minute.
      await refreshShops();
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
    toast.success(t("settings.profile.profileSaved"));
  };


  const saveShop = async () => {
    if (!currentShop) return;
    setBusy(true);
    try {
      const res = await rpc<{ ok: boolean; error?: string }>("updateShopAction", {
        name, currency, tax_rate: parseFloat(tax) || 0, purchase_tax_rate: parseFloat(purchaseTax) || 0,
        address: address || null, phone: phone || null, email: email || null,
        store_type: storeType,
        lab_tests_enabled: labTests,
        ...(storeType === "hospital" ? { hospital_services: hospitalServices, clinic_settings: { ...clinic } } : {}),
        allow_negative_stock: allowNegative,
        // The hospital's registers and the footer notes on its own papers.
        // Sent by every store type, as the browser does: the server writes a
        // field only when it is sent, so this neither wipes nor invents.
        number_formats: registerFormats,
        print_notes: printNotes,
        ...(storeType === "cafe" ? { cafe_recipes: cafeRecipes, raw_materials_enabled: rawMaterials } : {}),
        ...(storeType === "cafe" || dineInOn ? { cafe_tables: normalizeTables(cafeTables) } : {}),
        ...(typesForForm ? { order_types: serializeOrderTypes(typesForForm) } : {}),
        show_cost_in_pos: showCostInPos,
        pos_cost_basis: costBasis,
        // Numbering is set and locked one sequence at a time (NumberingSettings).
        imei_capture_mode: imeiMode,
        cheques_enabled: chequesOn,
        cheque_reminder_days: Math.min(90, Math.max(0, parseInt(chequeDays, 10) || 0)),
        daybook_enabled: daybookOn,
        extra_features: extra,
        price_by_markup: priceByMarkup,
        purchase_expenses_enabled: purchaseExpenses,
        ...(storeType === "cloth" ? { cloth_settings: { ...cloth } } : {}),
        salesmen_enabled: salesmenOn,
        discount_prices_enabled: discountPrices,
        product_look_enabled: productLook,
        date_format: dateFormat,
        time_format: timeFormat,
        default_date_range: dateRangeStart,
        branch_label: branchName.trim() || null,
        branch_color: branchColor,
      });
      if (!res.ok) return toast.error(res.error ?? "Failed");
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
    toast.success(t("settings.shop.shopSaved", words));
    // Dates are formatted all over the app from module state, so a new format
    // needs a fresh window — pull the shop first so the reload starts with it.
    const prefs = getDatePrefs();
    if (prefs.date !== dateFormat || prefs.time !== timeFormat) {
      await refresh();
      window.location.reload();
      return;
    }
    refresh();
  };

  // The unsaved form values the live preview renders from.
  const previewSettings = useMemo(() => ({
    receipt_header: header,
    receipt_footer: footer,
    receipt_terms: terms,
    print_terms_by_default: printTerms,
    show_tax_line: showTax,
    show_customer_on_receipt: showCustomer,
    show_imei_on_receipt: showImei,
    show_previous_balance_on_receipt: showPrevBalance,
    show_notes_on_receipt: showNotes,
    show_logo_on_receipt: showLogo,
    show_shelf_on_receipt: showShelf,
    party_fields: partyFields,
  }), [header, footer, terms, printTerms, showTax, showCustomer, showImei, showPrevBalance, showNotes, showLogo, showShelf, partyFields]);

  /** Server-side, like every shop setting; the terminal's copy follows on refresh. */
  const savePartyFieldsRemote = async (fields: PartyField[]) =>
    rpc<{ ok: boolean; error?: string; fields?: PartyField[] }>("savePartyFieldsAction", fields)
      .catch((e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : "Couldn't save", fields: undefined as PartyField[] | undefined }));

  const savePartyFields = async () => {
    if (!currentShop) return;
    if (partyFields.some((f) => !f.label.trim())) return toast.error("Every field needs a name");
    setBusy(true);
    const res = await savePartyFieldsRemote(partyFields);
    setBusy(false);
    if (!res.ok) return toast.error(res.error ?? "Couldn't save");
    if (res.fields) setPartyFields(res.fields);
    toast.success("Customer & supplier fields saved");
    refresh();
  };

  /** Server-side like every shop setting; the terminal's copy follows on refresh. */
  const saveReturnReceipt = async () => {
    if (!currentShop) return;
    setBusy(true);
    const res = await rpc<{ ok: boolean; error?: string; options?: ReturnReceiptOptions }>("updateReturnReceiptAction", returnReceipt)
      .catch((e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : "Couldn't save", options: undefined as ReturnReceiptOptions | undefined }));
    setBusy(false);
    if (!res.ok) return toast.error(res.error ?? "Couldn't save");
    if (res.options) setReturnReceipt(res.options);
    toast.success("Return receipt saved");
    refresh();
  };

  const saveReceiptSlips = async () => {
    if (!currentShop) return;
    setBusy(true);
    const res = await rpc<{ ok: boolean; error?: string; options?: ReceiptSlipOptions }>("updateReceiptSlipsAction", receiptSlips)
      .catch((e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : "Couldn't save", options: undefined as ReceiptSlipOptions | undefined }));
    setBusy(false);
    if (!res.ok) return toast.error(res.error ?? "Couldn't save");
    if (res.options) setReceiptSlips(res.options);
    toast.success("Purchase & payment receipts saved");
    refresh();
  };

  const saveReceipt = async () => {
    if (!currentShop) return;
    setBusy(true);
    // The on-receipt switches live on the fields list, saved with the receipt.
    const fieldsSaved = await savePartyFieldsRemote(partyFields.filter((f) => f.label.trim()));
    if (!fieldsSaved.ok) { setBusy(false); return toast.error(fieldsSaved.error ?? "Couldn't save"); }
    try {
      const res = await rpc<{ ok: boolean; error?: string }>("updateReceiptAction", {
        header: header || null, footer: footer || null, show_tax_line: showTax,
        show_customer_on_receipt: showCustomer, show_imei_on_receipt: showImei,
        show_previous_balance_on_receipt: showPrevBalance, show_notes_on_receipt: showNotes, show_logo_on_receipt: showLogo, show_shelf_on_receipt: showShelf,
        receipt_terms: terms || null, print_terms_by_default: printTerms,
      });
      if (!res.ok) return toast.error(res.error ?? "Failed");
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
    toast.success(t("settings.receipt.receiptSaved"));
    refresh();
  };

  const saveNotifications = async () => {
    if (!currentShop) return;
    setBusy(true);
    try {
      const res = await rpc<{ ok: boolean; error?: string }>("updateNotificationsAction", {
        notify_low_stock: notifyLow, notify_daily_summary: notifyDaily,
      });
      if (!res.ok) return toast.error(res.error ?? "Failed");
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
    toast.success(t("settings.notifications.notificationsSaved"));
    refresh();
  };

  const saveInvestorSettings = async () => {
    setBusy(true);
    try {
      const res = await rpc<{ ok: boolean; error?: string }>("saveInvestorSettingsAction", {
        enabled: investorsOn,
        mode: investorMode,
        default_commission: Math.min(Math.max(parseFloat(investorCommission) || 0, 0), 100),
        deduct_expenses: investorDeductExpenses,
      });
      if (!res.ok) return toast.error(res.error ?? "Failed");
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
    toast.success(investorsOn
      ? t("investors.enabledToast", { defaultValue: "Investor settings saved — find Investors under Debts in the menu" })
      : t("investors.disabledToast", { defaultValue: "Investors disabled" }));
    refresh();
  };

  const uploadLogo = async (file: File) => {
    if (!currentShop) return;
    setBusy(true);
    try {
      const url = await uploadShopLogo(file);
      setLogoUrl(url);
      toast.success(t("settings.logoUploaded"));
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async (table: "sales" | "expenses" | "products" | "customers") => {
    if (!currentShop) return;
    setBusy(true);
    let data: any[];
    try {
      data = await rpc<any[]>("exportTableAction", table);
    } catch (e) {
      setBusy(false);
      return toast.error(e instanceof Error ? e.message : t("settings.data.noData"));
    }
    setBusy(false);
    if (!data || data.length === 0) return toast.error(t("settings.data.noData"));
    const headers = Object.keys(data[0]);
    const rows = data.map((r: any) => headers.map((h) => JSON.stringify(r[h] ?? "")).join(","));
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${table}-${currentShop.name}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
    toast.success(t("settings.data.exported", { table }));
  };

  const navigate = useNavigate();
  /** What the owner has typed into the delete confirmation. */
  const [deleteConfirmName, setDeleteConfirmName] = useState("");
  const deleteNameMatches = !!currentShop && deleteConfirmName.trim() === currentShop.name.trim();

  const deleteShop = async () => {
    if (!currentShop) return;
    // The button is disabled until the name matches, but the rule belongs here.
    if (!deleteNameMatches) return toast.error(`Type the ${words.one}'s name exactly to delete it`);
    const deletedId = currentShop.id;
    setBusy(true);
    try {
      const res = await rpc<{ ok: boolean; error?: string }>("deleteShopAction", deleteConfirmName);
      if (!res.ok) { setBusy(false); return toast.error(res.error ?? "Failed"); }
    } catch (e) {
      setBusy(false);
      return toast.error(e instanceof Error ? e.message : "Failed");
    }
    toast.success(t("settings.danger.shopDeleted", words));
    localStorage.removeItem("pos.currentShopId");
    // ⚠️⚠️ Navigate through the ROUTER. The terminal loads index.html from disk
    // under a HashRouter, so `window.location.href = "/onboarding"` pointed the
    // window at file:///onboarding — a file that doesn't exist — and left a
    // blank white screen. That is the crash a shop hit after deleting its store.
    const next = await leaveDeletedShop(deletedId);
    setBusy(false);
    setDeleteConfirmName("");
    navigate(next, { replace: true });
  };

  const [registerFormats, setRegisterFormats] = useState<Record<RegisterSequence, NumberFormat>>(() => numberFormats(null));
  const [printNotes, setPrintNotes] = useState<PrintNotes>({ patient: "", discharge: "" });
  const hospital = isHospital(currentShop);
  const words = businessWords(currentShop?.store_type);
  const BusinessIcon = hospital ? Hospital : Store;
  const tabShown = (tab: Parameters<typeof settingsTabFor>[1]) => settingsTabFor(currentShop, tab);
  const shopShown = (sec: Parameters<typeof shopSectionFor>[1]) => shopSectionFor(currentShop, sec);
  const slipShown = (sec: Parameters<typeof receiptSectionFor>[1]) => receiptSectionFor(currentShop, sec);
  const featureShown = (key: Parameters<typeof featureFor>[1]) => featureFor(currentShop, key);
  const [shopTab, setShopTab] = useState<string>(() =>
    firstVisible(["details", "business", "features", "numbering", "registers", "fields", "menu"] as const, shopShown, "details"),
  );

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">{t("settings.title")}</h1>
          <p className="text-muted-foreground mt-1">{t("settings.subtitle", words)}</p>
        </div>
        <AppVersionBadge />
      </header>

      <Tabs defaultValue="profile" className="space-y-4">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="profile"><UserIcon className="size-3.5 mr-1.5" />{t("settings.tabs.profile")}</TabsTrigger>
          <TabsTrigger value="shop"><BusinessIcon className="size-3.5 mr-1.5" />{hospital ? words.tab : t("settings.tabs.shop")}</TabsTrigger>
          {tabShown("receipt") && (
            <TabsTrigger value="receipt"><Receipt className="size-3.5 mr-1.5" />{hospital ? "Print" : t("settings.tabs.receipt")}</TabsTrigger>
          )}
          <TabsTrigger value="notifications"><Bell className="size-3.5 mr-1.5" />{t("settings.tabs.notifications")}</TabsTrigger>
          {/* Everyone, cashiers most of all. The till's keys are left out for a
              handicraft shop, which has no till; the app-wide keys apply to all. */}
          <TabsTrigger value="appearance"><Palette className="size-3.5 mr-1.5" />Appearance</TabsTrigger>
          <TabsTrigger value="security"><ShieldCheck className="size-3.5 mr-1.5" />Security</TabsTrigger>
          <TabsTrigger value="shortcuts"><Keyboard className="size-3.5 mr-1.5" />Shortcuts</TabsTrigger>
          {canEdit && tabShown("investors") && <TabsTrigger value="investors"><TrendingUp className="size-3.5 mr-1.5" />Investors</TabsTrigger>}
          {isHandicraft(currentShop) && <TabsTrigger value="processes"><Layers className="size-3.5 mr-1.5" />Processing work</TabsTrigger>}
          <TabsTrigger value="data"><Download className="size-3.5 mr-1.5" />{t("settings.tabs.data")}</TabsTrigger>
          {canEdit && <TabsTrigger value="danger"><Shield className="size-3.5 mr-1.5" />{t("settings.tabs.danger")}</TabsTrigger>}
        </TabsList>

        <TabsContent value="profile">
          <Card className="shadow-card p-6 space-y-5">
            <div className="space-y-1.5">
              <Label>{isStaffAddress(user?.email) ? "Username" : t("common.email")}</Label>
              <Input value={signInName(user?.email)} disabled />
            </div>
            <div className="space-y-1.5">
              <Label>{t("settings.profile.displayName")}</Label>
              <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            </div>
            <Button disabled={busy} onClick={saveProfile} className="bg-gradient-primary text-primary-foreground hover:opacity-90">{t("settings.profile.saveProfile")}</Button>
          </Card>
          {/* Replaces the old bare "new password" field, which changed the
              password from a session alone — no current password, so a
              hijacked session could lock the owner out. */}
          <SignInMethodsCard />
        </TabsContent>

        <TabsContent value="shop">
          {/* One long form split into sections. Every section is the same form:
              the Save button below saves all of them, whichever is open. */}
          <Tabs value={shopTab} onValueChange={setShopTab} className="space-y-4">
            <TabsList className="flex-wrap h-auto">
              {shopShown("details") && <TabsTrigger value="details">Details</TabsTrigger>}
              {shopShown("business") && <TabsTrigger value="business">Business type</TabsTrigger>}
              {shopShown("features") && <TabsTrigger value="features">Features</TabsTrigger>}
              {shopShown("numbering") && <TabsTrigger value="numbering">Numbering</TabsTrigger>}
              {shopShown("registers") && <TabsTrigger value="registers">Registers</TabsTrigger>}
              {shopShown("fields") && <TabsTrigger value="fields">Customer &amp; supplier fields</TabsTrigger>}
              {shopShown("menu") && <TabsTrigger value="menu">Menu</TabsTrigger>}
            </TabsList>
            {!canEditShop && <p className="text-xs text-muted-foreground">{t("settings.shop.viewOnly")}</p>}
            <TabsContent value="details" className="mt-0">
              <Card className="shadow-card p-6 space-y-5">
                <div className="flex items-start gap-4">
                  <div className="size-20 rounded-xl border-2 border-dashed border-border bg-muted flex items-center justify-center overflow-hidden shrink-0">
                    {logoUrl ? <img src={logoUrl} alt={`${words.One} logo`} className="size-full object-cover" /> : <BusinessIcon className="size-8 text-muted-foreground/40" />}
                  </div>
                  {canEditShop && (
                    <div className="flex-1">
                      <Label className="block mb-2">{t("settings.shop.logo", words)}</Label>
                      <label className="inline-flex cursor-pointer">
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0])} />
                        <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md border bg-background hover:bg-muted text-sm font-medium">
                          <Upload className="size-3.5" /> {t("settings.shop.uploadLogo")}
                        </span>
                      </label>
                      <p className="text-xs text-muted-foreground mt-1">{t("settings.shop.logoHelp")}</p>
                    </div>
                  )}
                </div>
                <div className="space-y-1.5"><Label>{t("settings.shop.shopName", words)}</Label><Input value={name} onChange={(e) => setName(e.target.value)} disabled={!canEditShop} /></div>
                {/* Only where there is another branch to mix it up with. */}
                {currentShop && (shops.length > 1 || !!currentShop.branch_label) && (
                  <BranchNameSettings
                    shop={{ ...currentShop, name }} shops={shops} label={branchName} color={branchColor}
                    onLabel={setBranchName} onColor={setBranchColor} disabled={!canEditShop}
                  />
                )}
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label>{t("settings.shop.currency")}</Label>
                    <Select value={currency} onValueChange={setCurrency} disabled={!canEditShop}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{CURRENCIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="sales-tax">{t("settings.shop.taxRate")}</Label>
                    <Input id="sales-tax" type="number" min="0" max="100" step="0.01" value={tax} onChange={(e) => setTax(e.target.value)} disabled={!canEditShop} />
                    <p className="text-xs text-muted-foreground">Added on top of every bill at the till. The cashier can change it for one bill. 0 = no tax.</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="purchase-tax">{t("settings.shop.purchaseTaxRate")}</Label>
                    <Input id="purchase-tax" type="number" min="0" max="100" step="0.01" value={purchaseTax} onChange={(e) => setPurchaseTax(e.target.value)} disabled={!canEditShop} />
                    <p className="text-xs text-muted-foreground">Filled in on every product line of a new purchase, where it can be changed. It counts in the product&apos;s cost. 0 = no tax.</p>
                  </div>
                </div>
                <div className="space-y-1.5"><Label>{t("common.address")}</Label><Textarea rows={2} value={address} onChange={(e) => setAddress(e.target.value)} disabled={!canEditShop} placeholder={t("settings.shop.addressPlaceholder")} /></div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1.5"><Label>{t("common.phone")}</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!canEditShop} placeholder={t("settings.shop.phonePlaceholder")} /></div>
                  <div className="space-y-1.5"><Label>{t("common.email")}</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!canEditShop} placeholder={t("settings.shop.emailPlaceholder", words)} /></div>
                </div>
                <div className="space-y-1.5">
                  <Label>Date &amp; time format</Label>
                  <div className="grid grid-cols-2 gap-4">
                    <Select value={dateFormat} onValueChange={setDateFormat} disabled={!canEditShop}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {DATE_FORMATS.map((f) => (
                          <SelectItem key={f.id} value={f.id}>
                            {f.label} <span className="text-muted-foreground">— {fmtDate(SAMPLE_DATE, f.id)}</span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Select value={timeFormat} onValueChange={setTimeFormat} disabled={!canEditShop}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {TIME_FORMATS.map((f) => <SelectItem key={f.id} value={f.id}>{f.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    How dates are shown and typed everywhere — lists, forms, reports and receipts. For example:{" "}
                    <b>{fmtDateTime(SAMPLE_DATE, dateFormat as DateFormatId, timeFormat as TimeFormatId)}</b>.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="date-range-start">Date filters open on</Label>
                  <Select value={dateRangeStart ?? "own"} onValueChange={(v) => setDateRangeStart(defaultRangeOf(v))} disabled={!canEditShop}>
                    <SelectTrigger id="date-range-start"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="own">Each page&apos;s own dates</SelectItem>
                      {DEFAULT_RANGE_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    What From and To show when you open a page with a date filter: sales, reports, ledger, expenses, accounts and the rest.
                    You can still change the dates on the page. &quot;Each page&apos;s own dates&quot; opens Sales on today and Reports on the last 30 days.
                  </p>
                </div>
              </Card>
            </TabsContent>
            <TabsContent value="business" className="mt-0">
              <Card className="shadow-card p-6 space-y-5">
                <div className="space-y-1.5">
                  <Label>Business type</Label>
                  <Select
                    value={storeType}
                    onValueChange={(v) => {
                      setStoreType(v);
                      // Selling ahead of the paperwork is the norm in an oil shop,
                      // so switch it on with the store type. Still a switch — they
                      // can turn it off again before saving.
                      if (v === "oil") setAllowNegative(true);
                    }}
                    disabled={!canEditShop}
                  >
                    <SelectTrigger className="max-w-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {STORE_TYPES.map((v) => <SelectItem key={v} value={v}>{STORE_TYPE_LABELS[v]}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">Tailors the app to your business — e.g. a Phone Shop can capture IMEI numbers.</p>
                </div>
                {storeType === "hospital" && (
                  <HospitalServicesSettings value={hospitalServices} onChange={setHospitalServices} disabled={!canEditShop} />
                )}
                {storeType === "hospital" && hospitalServices.consultations && (
                  <ClinicSettingsCard
                    value={clinic} onChange={setClinic} disabled={!canEditShop} currency={currency}
                    portalUrl={currentShop?.portal_code ? `${API_BASE}/patient/${currentShop.portal_code}` : null}
                  />
                )}
                {storeType === "handicraft" && (
                  <div className="rounded-lg border p-3 text-xs text-muted-foreground space-y-1.5">
                    <p className="font-medium text-foreground">What changes for a handicraft shop</p>
                    <p>
                      This shop keeps a register instead of a till: material purchases with a running
                      balance per party, and job-work challans for goods sent out for bumbul, rangai,
                      dhulai or press. POS, sales, products and stock are hidden, because none of that
                      applies — nothing is deleted, and switching the store type back brings it all
                      straight back.
                    </p>
                    <p>The <b>Processing work</b> tab sets up the work your factories do.</p>
                  </div>
                )}
                {storeType === "oil" && (
                  <div className="rounded-lg border p-3 text-xs text-muted-foreground space-y-1.5">
                    <p className="font-medium text-foreground">What changes for an oil shop</p>
                    <p>
                      Every car that comes in gets written down — plate, make, odometer and the
                      reading the oil is good until — on the <b>Oil Changes</b>{" "}
                      page and, when there&apos;s a bill, straight from the till. Products can also
                      carry sale units, so oil stocked in litres can be sold by the bottle or the
                      drum without anyone doing the arithmetic.
                    </p>
                  </div>
                )}
                {storeType === "cafe" && (
                  <div className="rounded-lg border p-3 text-xs text-muted-foreground space-y-1.5">
                    <p className="font-medium text-foreground">What changes for a cafe</p>
                    <p>
                      Products get a <b>Sold at the till</b> switch — turn it off for raw materials and
                      shop-use items (milk, almonds, cups, shopping bags) so they are bought and stocked
                      but never offered at the POS. You can still sell a raw material by leaving it on.
                    </p>
                    {cafeRecipes ? (
                      <p>
                        A product can also have a <b>recipe</b>: <i>made to order</i> items (fried samosa,
                        chai) use up their ingredients when sold; <i>made in batches</i> items (mix milk,
                        kheer, cake) are made ahead and add to their own stock.
                      </p>
                    ) : (
                      <p>
                        Without recipes, each product is <b>bought and sold</b> (milk, eggs — stock tracked),
                        <b> made on the spot</b> (tea, fries — a cost you set, no stock), or <b>prepared ahead</b>
                        {" "}(cake, kheer — a cost you set; add to stock from Production when you make a batch).
                      </p>
                    )}
                  </div>
                )}
                {storeType === "cafe" && (
                  <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                    <div>
                      <Label htmlFor="cafeRecipes">Use recipes</Label>
                      <p className="text-xs text-muted-foreground mt-1">
                        On: products are made from ingredients, which come off stock as they are used.
                        Off: no ingredients to keep up to date — set what each item costs you instead.
                        Products that already have a recipe keep it either way.
                      </p>
                    </div>
                    <Switch id="cafeRecipes" checked={cafeRecipes} onCheckedChange={setCafeRecipes} disabled={!canEditShop} />
                  </div>
                )}
                {storeType === "cafe" && (
                  <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                    <div>
                      <Label htmlFor="rawMaterials">Raw materials</Label>
                      <p className="text-xs text-muted-foreground mt-1">
                        What you buy and never sell — sugar, spices, cups. Adds the Raw materials page, an
                        &quot;Add material&quot; picker on purchases, and a Raw material kind on products. Each can be
                        counted or not; uncounted ones go into the profit report when bought.
                      </p>
                    </div>
                    <Switch id="rawMaterials" checked={rawMaterials} onCheckedChange={setRawMaterials} disabled={!canEditShop} />
                  </div>
                )}
                {storeType === "cloth" && typesForForm && (
                  <ClothSettingsCard key={currentShop?.id} value={cloth} onChange={setCloth} tills={typesForForm} onTills={setOrderTypes} loadCategories={() => rpc("listCategoriesAction")} disabled={!canEditShop} />
                )}
                {typesForForm && storeType !== "cloth" && (
                  <div className="rounded-lg border p-3">
                    <OrderTypesSettings value={typesForForm} onChange={setOrderTypes} disabled={!canEditShop} />
                  </div>
                )}
                {(storeType === "cafe" || dineInOn) && (
                  <div className="space-y-1.5 rounded-lg border p-3">
                    <Label htmlFor="cafeTables">Tables</Label>
                    <p className="text-xs text-muted-foreground">
                      Offered at checkout for dine-in orders and printed on the bill and the kitchen slip.
                      One per line (or separated by commas) — e.g. 1, 2, 3, Family 1. Leave empty to type a table each time.
                    </p>
                    <Textarea id="cafeTables" rows={3} value={cafeTables} onChange={(e) => setCafeTables(e.target.value)} placeholder={"1\n2\n3\nFamily 1"} />
                  </div>
                )}
                {storeType === "pharmacy" && (
                  <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                    <div>
                      <Label>Lab tests</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Turn on if this pharmacy also runs a lab. Adds the Service toggle on products,
                        a Lab Tests tab in POS, and the Lab queue &amp; Results pages.
                      </p>
                    </div>
                    <Switch checked={labTests} onCheckedChange={setLabTests} disabled={!canEditShop} />
                  </div>
                )}

                {storeType === "phone" && (
                  <div className="space-y-1.5">
                    <Label>Capture IMEI</Label>
                    <Select value={imeiMode} onValueChange={(v) => setImeiMode(v as "sale" | "product")} disabled={!canEditShop}>
                      <SelectTrigger className="max-w-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sale">During sale — type it at checkout</SelectItem>
                        <SelectItem value="product">On the product — each item/variant has its IMEI</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-[11px] text-muted-foreground">
                      "On the product" suits shops that add each handset (or variant) with its own IMEI — POS shows the last digits so you pick the right one.
                    </p>
                  </div>
                )}
              </Card>
            </TabsContent>
            <TabsContent value="features" className="mt-0">
              <Card className="shadow-card p-6 space-y-5">
                {/*
                  Not oil-only: any shop that takes delivery before the paperwork
                  catches up has this problem. It just defaults on for oil shops,
                  where it's the norm rather than the exception.
                */}
                {featureShown("extras") && SHOP_FEATURES.map((f) => (
                  <div key={f.key} className="flex items-center justify-between gap-4 rounded-lg border p-3">
                    <div>
                      <Label htmlFor={`feature-${f.key}`}>{f.label}</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">{f.help}</p>
                    </div>
                    <Switch id={`feature-${f.key}`} checked={extra[f.key]} onCheckedChange={(on) => setExtra((x) => ({ ...x, [f.key]: on }))} disabled={!canEditShop} />
                  </div>
                ))}
                {featureShown("negative_stock") && (
                <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                  <div>
                    <Label>Allow selling below stock</Label>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Lets the till sell an item whose stock has run out, instead of blocking the
                      sale. Use it when goods arrive before the purchase bill is entered — the
                      stock goes negative and rights itself the moment you book the purchase.
                      Negative lines are flagged on Products and Inventory so nothing is missed.
                    </p>
                  </div>
                  <Switch checked={allowNegative} onCheckedChange={setAllowNegative} disabled={!canEditShop} />
                </div>
                )}
                {featureShown("cheques") && (
                <div className="rounded-lg border p-3 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <Label>Cheques</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Take post-dated cheques on the Ledger. The amount comes off the customer&apos;s
                        balance straight away; mark the cheque cleared once the bank pays it, or
                        bounced to put the amount back.
                      </p>
                    </div>
                    <Switch checked={chequesOn} onCheckedChange={setChequesOn} disabled={!canEditShop} />
                  </div>
                  {chequesOn && (
                    <div className="flex items-center gap-2 text-sm">
                      <span>Remind me</span>
                      <Input
                        type="number" min="0" max="90" className="w-20 h-8"
                        value={chequeDays} onChange={(e) => setChequeDays(e.target.value)} disabled={!canEditShop}
                      />
                      <span>days before a cheque&apos;s date</span>
                    </div>
                  )}
                </div>
                )}
                {storeType !== "handicraft" && featureShown("daybook") && (
                  <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                    <div>
                      <Label>Roznamcha (daybook)</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        A rough register for the day: jot down money and goods coming in and going out as
                        they happen, then at the end of the day turn each line into a ledger entry, an
                        expense or a purchase.
                      </p>
                    </div>
                    <Switch checked={daybookOn} onCheckedChange={setDaybookOn} disabled={!canEditShop} />
                  </div>
                )}
                {storeType !== "handicraft" && (
                  <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                    <div>
                      <Label>Expenses on purchases</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Boxes on the purchase form for transport, loading and other charges. They are added to
                        what the goods cost you, so profit counts them. Off: the boxes are hidden; purchases
                        already saved with expenses keep them.
                      </p>
                    </div>
                    <Switch checked={purchaseExpenses} onCheckedChange={setPurchaseExpenses} disabled={!canEditShop} aria-label="Expenses on purchases" />
                  </div>
                )}
                {storeType !== "handicraft" && featureShown("salesmen") && (
                  <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                    <div>
                      <Label>Salesmen</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Credit each bill to a salesman. Tick &quot;Salesman&quot; on an employee in Payroll and
                        choose how they earn: wage only, commission only, or both. Commission is added to
                        their payslip by itself. Off: the till stops asking, and commission already earned
                        is kept.
                      </p>
                    </div>
                    <Switch checked={salesmenOn} onCheckedChange={setSalesmenOn} disabled={!canEditShop} aria-label="Salesmen" />
                  </div>
                )}
                {storeType !== "handicraft" && featureShown("markup") && (
                  <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                    <div>
                      <Label>Price by markup %</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        The product form shows the previous and latest purchase price (expenses included) and
                        sets the selling price as the latest purchase price plus a markup %. Off: a plain
                        selling price.
                      </p>
                    </div>
                    <Switch checked={priceByMarkup} onCheckedChange={setPriceByMarkup} disabled={!canEditShop} />
                  </div>
                )}
                {storeType !== "handicraft" && featureShown("discounts") && (
                  <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                    <div>
                      <Label>Discounted prices</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Each product can carry a discounted price next to its normal price, and the % off is
                        worked out for you (8,000 → 4,000 is 50% off). The till sells at the discounted
                        price, and the bill and barcode stickers can show the normal price cut through with
                        the % off. Off: every product sells at its normal price again — nothing is lost.
                      </p>
                    </div>
                    <Switch checked={discountPrices} onCheckedChange={setDiscountPrices} disabled={!canEditShop} />
                  </div>
                )}
                {storeType !== "handicraft" && featureShown("product_look") && (
                  <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                    <div>
                      <Label>Product photo or colour</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Lets each product carry a photo or a colour, so the counter can spot it at a
                        glance. The product form gets an &quot;Image or colour&quot; box, and the photo or
                        colour shows on the products list and at the till. Photos are shrunk before
                        upload, so they take very little space.
                      </p>
                    </div>
                    <Switch checked={productLook} onCheckedChange={setProductLook} disabled={!canEditShop} />
                  </div>
                )}
                {featureShown("pos_cost") && (
                <div className="rounded-lg border p-3 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <Label>Show cost price at the till</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Puts what each product cost you on its POS card, so whoever is
                        serving can see the margin while agreeing a price. Leave it off if
                        staff shouldn&apos;t see what you paid.
                      </p>
                    </div>
                    <Switch checked={showCostInPos} onCheckedChange={setShowCostInPos} disabled={!canEditShop} />
                  </div>
                  {showCostInPos && (
                    <div className="space-y-1.5 border-t pt-3">
                      <Label>Which cost</Label>
                      <Select value={costBasis} onValueChange={(v) => setCostBasis(posCostBasis(v))} disabled={!canEditShop}>
                        <SelectTrigger className="max-w-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {POS_COST_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">{POS_COST_OPTIONS.find((o) => o.value === costBasis)?.help}</p>
                    </div>
                  )}
                </div>
                )}
              </Card>
            </TabsContent>
            <TabsContent value="numbering" className="mt-0">
              <Card className="shadow-card p-6 space-y-5">
                {currentShop && (
                  <NumberingSettings key={currentShop.id} api={numberingApi} disabled={!canEditShop} />
                )}
              </Card>
            </TabsContent>
            <TabsContent value="fields" className="mt-0">
              <PartyFieldsEditor
                fields={partyFields}
                onChange={setPartyFields}
                onSave={savePartyFields}
                busy={busy}
                disabled={!canEditShop}
              />
            </TabsContent>
            {shopShown("registers") && (
              <TabsContent value="registers" className="mt-0">
                <Card className="shadow-card p-6">
                  <RegisterNumbersSettings value={registerFormats} onChange={setRegisterFormats} disabled={!canEditShop} />
                </Card>
              </TabsContent>
            )}
            <TabsContent value="menu" className="mt-0">
              <NavOrderEditor
                key={JSON.stringify(currentShop?.nav_order ?? null)}
                groups={navGroups}
                customised={!!currentShop?.nav_order}
                disabled={role !== "owner"}
                onSave={async (order: NavOrder | null) => {
                  // ⚠️ rpc() is variadic — the order goes as ONE argument, not spread.
                  const res = await rpc<{ ok: boolean; error?: string }>("saveNavOrderAction", order);
                  if (res.ok) {
                    // Re-pull the shop so the sidebar reorders now, not on the next minute's refresh.
                    await refreshShops();
                    toast.success(order ? "Menu order saved" : "Menu back to the default order");
                  }
                  return res;
                }}
              />
            </TabsContent>
          </Tabs>
          {shopTab !== "fields" && shopTab !== "menu" && canEditShop && (
            <div className="mt-4 flex items-center gap-3">
              <Button disabled={busy} onClick={saveShop} className="bg-gradient-primary text-primary-foreground hover:opacity-90">{t("settings.shop.saveShop", words)}</Button>
              <span className="text-xs text-muted-foreground">Saves every section of this tab.</span>
            </div>
          )}
        </TabsContent>

        <TabsContent value="receipt">
          <Tabs defaultValue={firstVisible(["sale", "return", "other", "notes", "all", "printer"] as const, slipShown, "all")} className="space-y-4">
            <TabsList>
              {slipShown("sale") && <TabsTrigger value="sale">Sale receipt</TabsTrigger>}
              {slipShown("return") && <TabsTrigger value="return">Return receipt</TabsTrigger>}
              {slipShown("other") && <TabsTrigger value="other">Purchase &amp; payment</TabsTrigger>}
              {slipShown("notes") && <TabsTrigger value="notes">Footer notes</TabsTrigger>}
              {slipShown("all") && <TabsTrigger value="all">All prints</TabsTrigger>}
              {slipShown("printer") && <TabsTrigger value="printer">Printer</TabsTrigger>}
            </TabsList>
            {slipShown("notes") && (
              <TabsContent value="notes" className="mt-0">
                <Card className="shadow-card p-6">
                  <PrintNotesSettings value={printNotes} onChange={setPrintNotes} disabled={!canEditShop} />
                  {canEditShop && (
                    <div className="mt-4 flex items-center gap-3">
                      <Button disabled={busy} onClick={saveShop} className="bg-gradient-primary text-primary-foreground hover:opacity-90">
                        {t("settings.shop.saveShop", words)}
                      </Button>
                    </div>
                  )}
                </Card>
              </TabsContent>
            )}
            <TabsContent value="sale" className="mt-0">
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
              <Card className="shadow-card p-6 space-y-5">
                <WhatsAppTargetSetting />
                <div className="flex items-center justify-between gap-4 py-2">
                  <div>
                    <Label>Print {words.one} logo</Label>
                    <p className="text-xs text-muted-foreground">
                      {printHeaderIsSet()
                        ? "Set for every print, under All prints."
                        : currentShop?.logo_url
                        ? `Print your logo above the ${words.one} name.`
                        : `Upload a logo under Settings → ${words.tab} → Details first.`}
                    </p>
                  </div>
                  <Switch checked={showLogo} onCheckedChange={setShowLogo} disabled={!canEditShop || !currentShop?.logo_url || printHeaderIsSet()} />
                </div>
                <div className="space-y-1.5"><Label>{t("settings.receipt.header")}</Label><Input value={header} onChange={(e) => setHeader(e.target.value)} disabled={!canEditShop} placeholder={t("settings.receipt.headerPlaceholder", words)} /></div>
                <div className="space-y-1.5"><Label>{t("settings.receipt.footer")}</Label><Textarea rows={2} value={footer} onChange={(e) => setFooter(e.target.value)} disabled={!canEditShop} placeholder={t("settings.receipt.footerPlaceholder", words)} /></div>
                <div className="flex items-center justify-between gap-4 py-2">
                  <div><Label>{t("settings.receipt.showTax")}</Label><p className="text-xs text-muted-foreground">{t("settings.receipt.showTaxHelp")}</p></div>
                  <Switch checked={showTax} onCheckedChange={setShowTax} disabled={!canEditShop} />
                </div>
                <div className="flex items-center justify-between gap-4 py-2 border-t pt-4">
                  <div><Label>Print customer name &amp; phone</Label><p className="text-xs text-muted-foreground">Show the sale's customer on the receipt.</p></div>
                  <Switch checked={showCustomer} onCheckedChange={setShowCustomer} disabled={!canEditShop} />
                </div>
                {storeType === "phone" && (
                  <div className="flex items-center justify-between gap-4 py-2">
                    <div><Label>Print IMEI</Label><p className="text-xs text-muted-foreground">Show each product's IMEI number(s) on the receipt.</p></div>
                    <Switch checked={showImei} onCheckedChange={setShowImei} disabled={!canEditShop} />
                  </div>
                )}
                <div className="flex items-center justify-between gap-4 py-2">
                  <div>
                    <Label>Print customer's old balance</Label>
                    <p className="text-xs text-muted-foreground">
                      When the customer already owes on their khata, print that balance, this bill, and the new total.
                    </p>
                  </div>
                  <Switch checked={showPrevBalance} onCheckedChange={setShowPrevBalance} disabled={!canEditShop} />
                </div>
                <div className="flex items-center justify-between gap-4 py-2">
                  <div>
                    <Label>Print sale notes</Label>
                    <p className="text-xs text-muted-foreground">
                      Print the note written at checkout. Leave off if your notes are for staff only.
                    </p>
                  </div>
                  <Switch checked={showNotes} onCheckedChange={setShowNotes} disabled={!canEditShop} />
                </div>
                {!isHandicraft(currentShop) && (
                  <div className="flex items-center justify-between gap-4 py-2">
                    <div>
                      <Label>Print shelf &amp; rack</Label>
                      <p className="text-xs text-muted-foreground">
                        Print where each item is kept under its line. Set the places under Shelves &amp; racks.
                      </p>
                    </div>
                    <Switch checked={showShelf} onCheckedChange={setShowShelf} disabled={!canEditShop} />
                  </div>
                )}
                <PartyFieldsReceiptSwitches fields={partyFields} onChange={setPartyFields} disabled={!canEditShop} />
                {/* Terms print at the foot of every receipt. Free text, any
                    language — shops write these in Urdu, Pashto or English. */}
                <div className="space-y-1.5 border-t pt-4">
                  <Label>Terms &amp; conditions</Label>
                  <p className="text-xs text-muted-foreground">
                    Printed at the bottom of the receipt. Write them in any language, and use the
                    buttons for bold, italic or bullet points. Leave empty to print nothing.
                  </p>
                  <RichTextEditor
                    rows={5}
                    value={terms}
                    onChange={setTerms}
                    disabled={!canEditShop}
                    placeholder={"e.g. Goods once sold are not returnable\nWarranty claims need this receipt"}
                  />
                </div>
                <div className="flex items-center justify-between gap-4 py-2">
                  <div>
                    <Label>Print terms by default</Label>
                    <p className="text-xs text-muted-foreground">
                      The cashier can still switch them off for a single receipt before printing.
                    </p>
                  </div>
                  <Switch checked={printTerms} onCheckedChange={setPrintTerms} disabled={!canEditShop || !terms.trim()} />
                </div>
                {canEditShop && <Button disabled={busy} onClick={saveReceipt} className="bg-gradient-primary text-primary-foreground hover:opacity-90">{t("settings.receipt.saveReceipt")}</Button>}
              </Card>

              {/* Live preview: the same paper the till prints, drawn from the form's
                  unsaved values, so a change is visible before it is saved. */}
              {currentShop && (
                <div className="space-y-2 lg:sticky lg:top-4">
                  <div className="flex items-baseline justify-between">
                    <h3 className="text-sm font-medium">Preview</h3>
                    <span className="text-xs text-muted-foreground">Sample bill · updates as you type</span>
                  </div>
                  <ReceiptPreview shop={currentShop} settings={previewSettings} />
                </div>
              )}
              </div>
              {currentShop && (
                <div className="mt-6">
                  <RaastQrCard key={currentShop.id} value={currentShop.raast_qr ?? null} currency={currentShop.currency} disabled={!canEditShop}
                    onSave={async (v) => {
                      const r = await rpc<{ ok: boolean; error?: string }>("saveRaastQrAction", v);
                      if (r.ok) await refreshShops().catch(() => {});
                      return r.ok ? { ok: true as const } : { ok: false as const, error: r.error ?? "Could not save" };
                    }} />
                </div>
              )}
            </TabsContent>
            {currentShop && (
              <TabsContent value="return" className="mt-0">
                <ReturnReceiptSettings
                  shop={currentShop}
                  options={returnReceipt}
                  onChange={setReturnReceipt}
                  partyFields={partyFields}
                  onSave={saveReturnReceipt}
                  busy={busy}
                  disabled={!canEditShop}
                />
              </TabsContent>
            )}
            {currentShop && (
              <TabsContent value="other" className="mt-0">
                <ReceiptSlipSettings
                  shop={currentShop}
                  options={receiptSlips}
                  onChange={setReceiptSlips}
                  onSave={saveReceiptSlips}
                  busy={busy}
                  disabled={!canEditShop}
                />
              </TabsContent>
            )}
            <TabsContent value="printer" className="mt-0">
              <ReceiptPrinterSettings shopName={currentShop?.name ?? ""} />
            </TabsContent>
            {currentShop && (
              <TabsContent value="all" className="mt-0">
                <PrintHeaderSettings
                  key={currentShop.id}
                  shop={currentShop}
                  onSave={async (mode) => {
                    const res = await rpc<{ ok: boolean; error?: string }>("updatePrintHeaderAction", mode);
                    if (res.ok) refresh();
                    return res;
                  }}
                  disabled={!canEditShop}
                />
              </TabsContent>
            )}
          </Tabs>
        </TabsContent>

        <TabsContent value="appearance">
          <AppearanceSettings branch={shops.length > 1 ? currentShop?.name : null} />
        </TabsContent>

        <TabsContent value="security">
          <SecuritySettings />
          <StoreLocksSettings onSaved={refresh} />
        </TabsContent>

        <TabsContent value="shortcuts" className="space-y-8">
          <AppShortcutsGuide />
          {!isHandicraft(currentShop) && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">Point of sale</h2>
              <PosShortcutsGuide platform="desktop" />
            </div>
          )}
        </TabsContent>

        <TabsContent value="notifications">
          <Card className="shadow-card p-6 space-y-5">
            <div className="flex items-center justify-between gap-4 py-2">
              <div><Label>{t("settings.notifications.lowStock")}</Label><p className="text-xs text-muted-foreground">{t("settings.notifications.lowStockHelp")}</p></div>
              <Switch checked={notifyLow} onCheckedChange={setNotifyLow} disabled={!canEditShop} />
            </div>
            <div className="flex items-center justify-between gap-4 py-2">
              <div><Label>{t("settings.notifications.dailySummary")}</Label><p className="text-xs text-muted-foreground">{t("settings.notifications.dailySummaryHelp")}</p></div>
              <Switch checked={notifyDaily} onCheckedChange={setNotifyDaily} disabled={!canEditShop} />
            </div>
            {canEditShop && <Button disabled={busy} onClick={saveNotifications} className="bg-gradient-primary text-primary-foreground hover:opacity-90">{t("settings.notifications.saveNotifications")}</Button>}
          </Card>
          {!isHandicraft(currentShop) && <div className="mt-6"><ReminderSettings key={currentShop?.id} api={remindersApi} currency={currentShop?.currency ?? "PKR"} disabled={!canEditShop} /></div>}
        </TabsContent>

        <TabsContent value="processes">
          <JobProcessesSection canEdit={canEditShop} />
        </TabsContent>

        <TabsContent value="investors">
          <Card className="shadow-card p-6 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <div>
                <Label className="text-base">Enable investors</Label>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Fund purchases with investor capital and pay them back automatically as that stock sells. Adds an <b>Investors</b> page under Debts.
                </p>
              </div>
              <Switch checked={investorsOn} onCheckedChange={setInvestorsOn} disabled={role !== "owner"} />
            </div>

            {investorsOn && (
              <>
                <div className="space-y-2 border-t pt-5">
                  <Label>How investors work in your {words.one}</Label>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {([
                      { v: "individual", title: "Individual", desc: "Each investor funds their own stock and is paid back on its sales." },
                      { v: "shared", title: "Shared pool", desc: "Everyone's money in one pot; profit split by each person's stake." },
                      { v: "both", title: "Both", desc: "Use individual investors and a shared pool side by side." },
                    ] as const).map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() => setInvestorMode(opt.v)}
                        className={`text-left rounded-lg border p-3 transition ${investorMode === opt.v ? "border-primary ring-1 ring-primary bg-primary/5" : "hover:border-muted-foreground/40"}`}
                      >
                        <div className="font-medium text-sm">{opt.title}</div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">{opt.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {(investorMode === "individual" || investorMode === "both") && (
                  <div className="space-y-1.5 border-t pt-5">
                    <Label>Default {words.one} commission %</Label>
                    <Input
                      type="number" min="0" max="100" step="0.5" className="max-w-[160px]"
                      value={investorCommission}
                      onChange={(e) => setInvestorCommission(e.target.value)}
                    />
                    <p className="text-xs text-muted-foreground">
                      Prefilled when you add a new individual investor — the share your {words.one} keeps from their stock's sales. You can still change it per investor.
                    </p>
                  </div>
                )}

                {(investorMode === "shared" || investorMode === "both") && (
                  <div className="flex items-center justify-between gap-4 border-t pt-5">
                    <div>
                      <Label>Deduct {words.one} expenses from pool profit</Label>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        When distributing pool profit, subtract the pool's share of your {words.one} expenses first (by its share of sales). Off = split gross profit.
                      </p>
                    </div>
                    <Switch checked={investorDeductExpenses} onCheckedChange={setInvestorDeductExpenses} />
                  </div>
                )}
              </>
            )}

            <Button disabled={busy || role !== "owner"} onClick={saveInvestorSettings} className="bg-gradient-primary text-primary-foreground hover:opacity-90">
              {busy ? "Saving…" : "Save investor settings"}
            </Button>
          </Card>
        </TabsContent>

        <TabsContent value="data">
          <Card className="shadow-card p-6 space-y-3">
            <h3 className="font-semibold">{t("settings.data.title")}</h3>
            <p className="text-sm text-muted-foreground">{t("settings.data.subtitle", words)}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(["sales", "products", "customers", "expenses"] as const).map((tbl) => (
                <Button key={tbl} variant="outline" disabled={busy} onClick={() => exportCsv(tbl)} className="capitalize">
                  <Download className="size-3.5 mr-1.5" />{t(`settings.data.${tbl}` as any)}
                </Button>
              ))}
            </div>
          </Card>
          {canEdit && <div className="mt-4"><ImportFromBranchCard api={branchApi} onImported={() => { void syncNow(); }} /></div>}
          <AppUpdateCard />
        </TabsContent>

        {canEdit && (
          <TabsContent value="danger" className="space-y-6">
            {currentShop && (
              <ClearStoreDataCard
                shopName={currentShop.name}
                api={branchApi}
                // The pull sees the new reset stamp and wipes this till's
                // offline copy before anything is shown again.
                onCleared={() => { void syncNow().finally(() => navigate("/")); }}
              />
            )}
            <BranchesCard api={branchApi} />
            <Card className="shadow-card p-6 space-y-4 border-destructive/30">
              <div>
                <h3 className="font-semibold text-destructive">{t("settings.danger.deleteShop", words)}</h3>
                <p className="text-sm text-muted-foreground mt-1" dangerouslySetInnerHTML={{ __html: t("settings.danger.deleteShopWarning", { name: currentShop?.name ?? "" }) }} />
              </div>
              <AlertDialog onOpenChange={(o) => { if (!o) setDeleteConfirmName(""); }}>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive"><Trash2 className="size-4 mr-2" />{t("settings.danger.deleteShop", words)}</Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("settings.danger.deleteShopTitle", { name: currentShop?.name ?? "" })}</AlertDialogTitle>
                    <AlertDialogDescription>{t("settings.danger.deleteShopConfirm", words)}</AlertDialogDescription>
                  </AlertDialogHeader>
                  {/* Two clicks deleted a store and everything in it. Typing its
                      name means it can't happen by accident. */}
                  <div className="space-y-1.5">
                    <Label htmlFor="delete-shop-name">
                      Type <span className="font-semibold">{currentShop?.name}</span> to confirm
                    </Label>
                    <Input
                      id="delete-shop-name"
                      autoComplete="off"
                      value={deleteConfirmName}
                      onChange={(e) => setDeleteConfirmName(e.target.value)}
                      placeholder={currentShop?.name}
                    />
                  </div>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={deleteShop}
                      disabled={!deleteNameMatches || busy}
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      {t("settings.danger.yesDelete")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </Card>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
