// Detailed reports hub: Sales / Purchases / Returns / Inventory / P&L / Expenses / Payroll / Assets /
// Cash & bank / Customers & Ledger / Cheques / Tax.
// Each report has a date range, KPI cards, a sortable table, CSV export, and print-to-PDF.
import { loadExpenseCategories } from "@/lib/expenseCategories";
import { splitByProfit } from "@/lib/expense-profit";
import { writeOffTotals } from "@/lib/write-offs";
import { untrackedMaterialsCost } from "@/lib/raw-materials";
import { productionCostLinesOf, typedCostLinesOf } from "@/lib/production";
import { bookFromRows } from "@/lib/recipe";
import { printCurrentPageA4 } from "@/lib/printA4";
import { toast } from "sonner";
import { computePnl, pnlStatement, type Pnl } from "@/lib/pnl";
import { ProfitExplainer } from "@/components/ProfitExplainer";
import { useEffect, useMemo, useState } from "react";
import { getAll } from "@/lib/localDb";
import { rpc } from "@/lib/apiClient";
import { attachPayments } from "@/lib/salePayments";
import { useShop } from "@/contexts/ShopContext";
import { StoreLock, StoreLockIcon, useStoreLocks } from "@/components/security/StoreLock";
import { usePermissions } from "@/hooks/usePermissions";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { usePageMeta } from "@/hooks/usePageMeta";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Trophy, Download, Printer, FileBarChart, ShoppingCart, PackageOpen, Boxes, TrendingUp, Wallet, Users, Percent, Truck, MapPin, ClipboardList, LayoutList, Scale, HandCoins, PackageCheck, Undo2, BadgeDollarSign, Building2, Landmark, ScrollText, Banknote, Route, ArrowLeftRight } from "lucide-react";
import { downloadCsv, CsvColumn } from "@/lib/csv";
import { format, subDays, startOfDay, endOfDay } from "date-fns";
import { isHandicraft } from "@/lib/handicraft";
import CraftReports from "@/components/CraftReports";
import { isHospital } from "@/lib/hospital";
import HospitalReports from "./HospitalReports";
import { groupLedgers } from "@/lib/ledger-groups";
import { derivePaidAmount } from "@/lib/ledger";
import { productMovement, movementTotals, type MovementRow } from "@/lib/product-movement";
import { formatQty } from "@/lib/format";
import { DateInput } from "@/components/DateInput";
import { startRange } from "@/lib/default-range";
import { useProfitBasis } from "@/hooks/useProfitBasis";
import { billProfit, lineUnitCost } from "@/lib/bill-profit";
import { BILL_PROFIT_LOCK } from "@/lib/store-locks";
import { presetRange } from "@/lib/analytics-window";
import { fmtDate, fmtDateTime } from "@/lib/date-format";
import {
  AccountsReportTab,
  AssetsReport,
  ChequesReport,
  CollectionReport,
  PaymentsReport,
  PayrollReportTab,
  ReturnsReport,
  type MoreReportProps,
} from "@/components/reports/MoreReports";
import { moreReportsApi } from "@/lib/moreReportsApi";
import type { PurchaseTaxRow, MoreReportsApi } from "@/lib/more-reports";
import { PersonLedgerDialog } from "@/components/PersonLedgerDialog";
import { AreasReport, RecoveryReport, SuppliersReport, TaxReportView } from "@/components/reports/PartyReports";
import { PrintShopHeading } from "@/components/PrintShopHeading";
import { CustomerTypeBadge, CustomerTypeReports, useCustomerTypeFilter } from "@/components/CustomerType";
import { partyInLedgerKey } from "@/lib/customer-type";
import { ReceiptDialog } from "@/components/ReceiptDialog";
import { PurchaseReceiptDialog } from "@/components/PurchaseReceiptDialog";
import type { PurchaseSlip } from "@/lib/purchase-receipt";
import type { StatementDebt, StatementPayment, StatementSide } from "@/lib/person-ledger";
import { SummaryReport } from "@/components/reports/SummaryReport";
import { BalanceSheetReport } from "@/components/reports/BalanceSheetReport";
import { ProductFlowReport } from "@/components/reports/ProductFlowReport";
import { SalesReportView, Segmented, type SalesReportRow } from "@/components/reports/SalesReportView";
import { CatalogFilterBar, useCatalogFilter } from "@/components/reports/CatalogFilterBar";
import { ProductPerformanceReport } from "@/components/reports/ProductPerformanceReport";
import { averageCostsWithRecipes } from "@/lib/pnl";
import type { CatalogBrand, CatalogCategory } from "@/lib/sales-report";

type Rng = { from: string; to: string };

/** Tabs about customers: the wholesale / retail filter works on these (cloth shops). */
const CUSTOMER_TABS = new Set(["sales", "returns", "customers", "areas", "recovery", "ledger", "collection", "payments", "cheques"]);
const BILL_TABS = new Set(["sales", "returns", "payments"]);

const todayISO = () => format(new Date(), "yyyy-MM-dd");
const daysAgoISO = (n: number) => format(subDays(new Date(), n), "yyyy-MM-dd");

export default function Reports() {
  usePageMeta({ title: "Reports — UCU", description: "Detailed sales, purchases, inventory, profit & loss, expenses, customers and tax reports with CSV and PDF export.", path: "/reports" });
  const { currentShop } = useShop();
  const perms = usePermissions();
  const formatMoney = useFormatMoney();
  const cur = currentShop?.currency ?? "USD";

  const [range, setRange] = useState<Rng>(() => startRange({ from: daysAgoISO(29), to: todayISO() }));
  const [tab, setTab] = useState("sales");

  const setQuick = (days: number) => setRange({ from: daysAgoISO(days - 1), to: todayISO() });
  /** "All": from the shop's oldest record to today (getFirstRecordDayAction on the server). */
  const [allBusy, setAllBusy] = useState(false);
  const setAll = async () => {
    setAllBusy(true);
    try {
      const first = (await rpc("getFirstRecordDayAction")) as string | null;
      const today = todayISO();
      setRange({ from: first && first < today ? first : today, to: today });
    } catch {
      toast.error("Couldn't find the oldest record — check the connection");
    } finally {
      setAllBusy(false);
    }
  };

  if (!perms.can("reports", "view")) {
    return <div className="p-12 text-center text-muted-foreground">You don't have access to Reports.</div>;
  }
  if (!currentShop) return null;
  // Sales, stock and tax reports mean nothing to a handicraft shop; it gets
  // purchases, job work and party balances instead.
  if (isHandicraft(currentShop)) return <CraftReports />;
  // A hospital rings up nothing either: its reports are cases, procedures,
  // consumables and tests, over the same stored case lines the dashboard reads.
  if (isHospital(currentShop)) return <HospitalReports />;

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2"><FileBarChart className="size-7 text-primary" />Reports</h1>
          <p className="text-muted-foreground mt-1">Detailed business reports with CSV & PDF export.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex items-end gap-2">
            <label className="text-xs text-muted-foreground flex flex-col gap-1">From<DateInput value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className="h-9 w-[170px] min-w-[170px] shrink-0" /></label>
            <label className="text-xs text-muted-foreground flex flex-col gap-1">To<DateInput value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className="h-9 w-[170px] min-w-[170px] shrink-0" /></label>
          </div>
          <div className="flex gap-1 p-1 bg-muted rounded-lg">
            <Button size="sm" variant="ghost" onClick={() => setQuick(1)} className="h-7 px-2 text-xs">Today</Button>
            {[7, 30, 90, 365].map((d) => (
              <Button key={d} size="sm" variant="ghost" onClick={() => setQuick(d)} className="h-7 px-2 text-xs">{d}d</Button>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setRange(presetRange("month"))} className="h-7 px-2 text-xs">This month</Button>
            <Button size="sm" variant="ghost" onClick={setAll} disabled={allBusy} className="h-7 px-2 text-xs">All</Button>
          </div>
        </div>
      </header>

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <TabsList className="flex-wrap h-auto print:hidden">
          <TabsTrigger value="summary"><LayoutList className="size-3.5 mr-1.5" />Summary<StoreLockIcon lock="report.summary" /></TabsTrigger>
          <TabsTrigger value="balance-sheet"><Scale className="size-3.5 mr-1.5" />Balance sheet<StoreLockIcon lock="report.balance-sheet" /></TabsTrigger>
          <TabsTrigger value="sales"><ShoppingCart className="size-3.5 mr-1.5" />Sales<StoreLockIcon lock="report.sales" /></TabsTrigger>
          <TabsTrigger value="purchases"><PackageOpen className="size-3.5 mr-1.5" />Purchases<StoreLockIcon lock="report.purchases" /></TabsTrigger>
          <TabsTrigger value="suppliers"><Truck className="size-3.5 mr-1.5" />Suppliers<StoreLockIcon lock="report.suppliers" /></TabsTrigger>
          <TabsTrigger value="returns"><Undo2 className="size-3.5 mr-1.5" />Returns<StoreLockIcon lock="report.returns" /></TabsTrigger>
          <TabsTrigger value="inventory"><Boxes className="size-3.5 mr-1.5" />Inventory<StoreLockIcon lock="report.inventory" /></TabsTrigger>
          <TabsTrigger value="products"><Trophy className="size-3.5 mr-1.5" />Products<StoreLockIcon lock="report.products" /></TabsTrigger>
          <TabsTrigger value="sold-left"><PackageCheck className="size-3.5 mr-1.5" />Sold &amp; left<StoreLockIcon lock="report.sold-left" /></TabsTrigger>
          <TabsTrigger value="flow"><Route className="size-3.5 mr-1.5" />Flow<StoreLockIcon lock="report.flow" /></TabsTrigger>
          <TabsTrigger value="pnl"><TrendingUp className="size-3.5 mr-1.5" />Profit & Loss<StoreLockIcon lock="report.pnl" /></TabsTrigger>
          <TabsTrigger value="expenses"><Wallet className="size-3.5 mr-1.5" />Expenses<StoreLockIcon lock="report.expenses" /></TabsTrigger>
          <TabsTrigger value="payroll"><BadgeDollarSign className="size-3.5 mr-1.5" />Payroll<StoreLockIcon lock="report.payroll" /></TabsTrigger>
          <TabsTrigger value="assets"><Building2 className="size-3.5 mr-1.5" />Assets<StoreLockIcon lock="report.assets" /></TabsTrigger>
          <TabsTrigger value="accounts"><Landmark className="size-3.5 mr-1.5" />Cash &amp; bank<StoreLockIcon lock="report.accounts" /></TabsTrigger>
          <TabsTrigger value="customers"><Users className="size-3.5 mr-1.5" />Customers<StoreLockIcon lock="report.customers" /></TabsTrigger>
          <TabsTrigger value="areas"><MapPin className="size-3.5 mr-1.5" />Areas<StoreLockIcon lock="report.areas" /></TabsTrigger>
          <TabsTrigger value="recovery"><ClipboardList className="size-3.5 mr-1.5" />Recovery<StoreLockIcon lock="report.recovery" /></TabsTrigger>
          <TabsTrigger value="ledger"><HandCoins className="size-3.5 mr-1.5" />Ledger<StoreLockIcon lock="report.ledger" /></TabsTrigger>
          <TabsTrigger value="collection"><Banknote className="size-3.5 mr-1.5" />Collection<StoreLockIcon lock="report.collection" /></TabsTrigger>
          <TabsTrigger value="payments"><ArrowLeftRight className="size-3.5 mr-1.5" />Payments<StoreLockIcon lock="report.payments" /></TabsTrigger>
          {currentShop.cheques_enabled && <TabsTrigger value="cheques"><ScrollText className="size-3.5 mr-1.5" />Cheques<StoreLockIcon lock="report.cheques" /></TabsTrigger>}
          <TabsTrigger value="tax"><Percent className="size-3.5 mr-1.5" />Tax<StoreLockIcon lock="report.tax" /></TabsTrigger>
        </TabsList>

        <div id="report-print-area" className="space-y-4">
          <div className="hidden print:block mb-4">
            <PrintShopHeading name={currentShop.name} logoClassName="block max-h-[20mm] max-w-[60mm] object-contain mb-1">
              <h2 className="text-2xl font-bold">{currentShop.name}</h2>
            </PrintShopHeading>
            <p className="text-sm text-muted-foreground">Report · {fmtDate(range.from)} → {fmtDate(range.to)} · Generated {fmtDateTime(new Date())}</p>
          </div>

          <CustomerTypeReports applies={CUSTOMER_TABS.has(tab)} bills={BILL_TABS.has(tab)}>
          <TabsContent value="summary"><StoreLock lock="report.summary"><EntryTab report={SummaryReport} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="balance-sheet"><StoreLock lock="report.balance-sheet"><BalanceSheetTab range={range} formatMoney={formatMoney} cur={cur} onOpen={setTab} /></StoreLock></TabsContent>
          <TabsContent value="sales"><StoreLock lock="report.sales"><SalesReport shopId={currentShop.id} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="purchases"><StoreLock lock="report.purchases"><PurchasesReport shopId={currentShop.id} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="suppliers"><StoreLock lock="report.suppliers"><EntryTab report={SuppliersReport} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="returns"><StoreLock lock="report.returns"><ServerReport report={ReturnsReport} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="inventory"><StoreLock lock="report.inventory"><InventoryReport shopId={currentShop.id} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="flow"><StoreLock lock="report.flow"><ServerReport report={ProductFlowReport} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="products"><StoreLock lock="report.products"><ProductsReport shopId={currentShop.id} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="sold-left"><StoreLock lock="report.sold-left"><SoldLeftReport shopId={currentShop.id} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="pnl"><StoreLock lock="report.pnl"><PnlReport shopId={currentShop.id} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="expenses"><StoreLock lock="report.expenses"><ExpensesReport shopId={currentShop.id} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="payroll"><StoreLock lock="report.payroll"><ServerReport report={PayrollReportTab} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="assets"><StoreLock lock="report.assets"><ServerReport report={AssetsReport} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="accounts"><StoreLock lock="report.accounts"><EntryTab report={AccountsReportTab} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="customers"><StoreLock lock="report.customers"><CustomersReport shopId={currentShop.id} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="areas"><StoreLock lock="report.areas"><ServerReport report={AreasReport} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="recovery"><StoreLock lock="report.recovery"><ServerReport report={RecoveryReport} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="ledger"><StoreLock lock="report.ledger"><LedgerReport shopId={currentShop.id} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="collection"><StoreLock lock="report.collection"><ServerReport report={CollectionReport} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          <TabsContent value="payments"><StoreLock lock="report.payments"><EntryTab report={PaymentsReport} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          {currentShop.cheques_enabled && (
            <TabsContent value="cheques"><StoreLock lock="report.cheques"><ServerReport report={ChequesReport} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          )}
          <TabsContent value="tax"><StoreLock lock="report.tax"><TaxReport shopId={currentShop.id} range={range} formatMoney={formatMoney} cur={cur} /></StoreLock></TabsContent>
          </CustomerTypeReports>
        </div>
      </Tabs>
    </div>
  );
}

/* ---------- Shared bits ---------- */

function KPI({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="p-4 shadow-card">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-bold mt-0.5 tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-muted-foreground mt-0.5">{sub}</div>}
    </Card>
  );
}

function ReportToolbar<T>({ title, rows, columns, filename }: { title: string; rows: T[]; columns: CsvColumn<T>[]; filename: string }) {
  return (
    // ⚠️ Only the buttons are hidden in print. The title used to sit inside the
    // hidden row, so a saved PDF showed tables with no heading at all — "Top
    // customers" and "Open debts" were indistinguishable on paper.
    <div className="flex items-center justify-between gap-2">
      <h3 className="font-semibold">{title}</h3>
      <div className="flex gap-2 print:hidden">
        <Button size="sm" variant="outline" onClick={() => downloadCsv(filename, rows, columns)} disabled={rows.length === 0}><Download className="size-3.5 mr-1.5" />CSV</Button>
        <Button size="sm" variant="outline" onClick={() => void printCurrentPageA4(filename).catch((e) => toast.error(e instanceof Error ? e.message : "Could not open the PDF."))}><Printer className="size-3.5 mr-1.5" />PDF / Print</Button>
      </div>
    </div>
  );
}

/** A ledger report movement, in the shop's words. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const movementType = (m: any) =>
  m.kind === "increase" ? "Added to account"
    : m.kind === "set_off" ? "Set off (no money)"
    : m.direction === "owed_to_me" ? "Collected" : "Paid out";

/** The khata's stored direction, in the shop's words rather than "owed_to_me". */
const directionLabel = (direction: string) => (direction === "owed_to_me" ? "Owes you" : "You owe");

function Empty({ msg }: { msg: string }) {
  return <div className="text-sm text-muted-foreground py-8 text-center">{msg}</div>;
}

/**
 * A date the range can actually be built from.
 *
 * `<input type="date">` reports every intermediate value as the year is typed
 * — "" and things like "0002-01-01" — and `new Date("")` is an Invalid Date
 * whose `toISOString()` THROWS. That took the whole reports page down mid
 * keystroke, which is why the crash looked intermittent and only happened
 * while filling the second box.
 */
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const usableDay = (value: string, fallback: string): string => {
  if (!ISO_DAY.test(value)) return fallback;
  const d = new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? fallback : value;
};

function useRange(range: Rng) {
  return useMemo(() => ({
    fromISO: startOfDay(new Date(`${usableDay(range.from, daysAgoISO(29))}T00:00:00`)).toISOString(),
    toISO: endOfDay(new Date(`${usableDay(range.to, todayISO())}T00:00:00`)).toISOString(),
    fromDate: usableDay(range.from, daysAgoISO(29)),
    toDate: usableDay(range.to, todayISO()),
  }), [range]);
}

type ReportProps = { shopId: string; range: Rng; formatMoney: (n: number | string, c?: string) => string; cur: string };

/* ---------- Assets · Payroll · Returns · Cash & bank · Cheques ---------- */
// Server-side figures, read over RPC — the same actions the web calls.

const moreUi: MoreReportProps["ui"] = { KPI, Toolbar: ReportToolbar, Empty };

type CatalogLists = { categories: CatalogCategory[]; brands: CatalogBrand[] };
const NO_CATALOG: CatalogLists = { categories: [], brands: [] };

/**
 * Categories and brands for a report's Category / Brand filter. They aren't in
 * the offline store: offline the filters still work from the names each product
 * carries — just without the tree.
 */
function useShopCatalog(shopId: string): CatalogLists {
  const [lists, setLists] = useState<CatalogLists>(NO_CATALOG);
  useEffect(() => {
    let live = true;
    Promise.all([
      rpc<CatalogCategory[]>("listCategoriesAction").catch(() => []),
      rpc<CatalogBrand[]>("listBrandsAction").catch(() => []),
    ]).then(([categories, brands]) => { if (live) setLists({ categories: categories ?? [], brands: brands ?? [] }); });
    return () => { live = false; };
  }, [shopId]);
  return lists;
}

/** A line's product category / brand, as the product reads now. */
function tagLine(l: any, productById: Map<string, any>) {
  const p = l.product_id ? productById.get(l.product_id) : undefined;
  return { ...l, category_id: p?.category_id ?? null, category: p?.category ?? null, brand_id: p?.brand_id ?? null, brand: p?.brand ?? null };
}

/** What getPersonLedgerAction answers (loose shape: strict is off here). */
interface LedgerResult {
  ok: boolean;
  error?: string;
  name?: string;
  phone?: string | null;
  currency?: string | null;
  side?: StatementSide;
  debts?: StatementDebt[];
  payments?: StatementPayment[];
}

/**
 * Payments and Suppliers, with what each one came from opening over the report — the bill,
 * the purchase voucher or the person's ledger — so the page never changes.
 * Read from the server, like the report itself.
 */
function EntryTab({ report: Report, range, formatMoney, cur }: { report: (p: MoreReportProps) => React.ReactNode; range: Rng; formatMoney: ReportProps["formatMoney"]; cur: string }) {
  const { fromISO, toISO, fromDate, toDate } = useRange(range);
  const { currentShop } = useShop();
  const [openSale, setOpenSale] = useState<Record<string, unknown> | null>(null);
  const [voucher, setVoucher] = useState<PurchaseSlip | null>(null);
  const [ledger, setLedger] = useState<LedgerResult | null>(null);

  const openBill = async (b: { sale_id: string | null; purchase_id: string | null }) => {
    if (b.sale_id) {
      const data = await rpc<Record<string, unknown> | null>("getSaleReceiptAction", b.sale_id).catch(() => null);
      if (!data) return void toast.error("This bill could not be opened — it may have been deleted.");
      setOpenSale({ ...data, shop: currentShop });
    } else if (b.purchase_id) {
      const slip = await rpc<PurchaseSlip | null>("getPurchaseReceiptAction", b.purchase_id).catch(() => null);
      if (!slip) return void toast.error("This purchase could not be opened — it may have been deleted.");
      setVoucher(slip);
    }
  };
  const api = useMemo<MoreReportsApi>(() => ({
    ...moreReportsApi,
    openEntry: (link) => {
      if (link.sale_id || link.purchase_id) return void openBill(link);
      if (!link.debt_id) return;
      rpc<LedgerResult>("getPersonLedgerAction", link.debt_id)
        .then((res) => {
          if (res?.ok) setLedger(res);
          else toast.error(res?.error ?? "This ledger could not be opened.");
        })
        .catch(() => toast.error("This ledger could not be opened."));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [currentShop]);

  return (
    <>
      <Report api={api} ui={moreUi} fromDate={fromDate} toDate={toDate} fromISO={fromISO} toISO={toISO} formatMoney={formatMoney} cur={cur} />
      <PersonLedgerDialog
        open={!!ledger}
        onClose={() => setLedger(null)}
        name={ledger?.name ?? ""}
        phone={ledger?.phone ?? null}
        currency={ledger?.currency ?? currentShop?.currency ?? "PKR"}
        side={ledger?.side}
        debts={ledger?.debts ?? []}
        payments={ledger?.payments ?? []}
        onOpenBill={(b) => void openBill(b)}
      />
      {openSale && <ReceiptDialog sale={openSale} onClose={() => setOpenSale(null)} />}
      <PurchaseReceiptDialog slip={voucher} onClose={() => setVoucher(null)} />
    </>
  );
}

function ServerReport({ report: Report, range, formatMoney, cur }: { report: (p: MoreReportProps) => React.ReactNode; range: Rng; formatMoney: ReportProps["formatMoney"]; cur: string }) {
  const { fromISO, toISO, fromDate, toDate } = useRange(range);
  return <Report api={moreReportsApi} ui={moreUi} fromDate={fromDate} toDate={toDate} fromISO={fromISO} toISO={toISO} formatMoney={formatMoney} cur={cur} />;
}

/** The balance sheet, whose lines open the report behind each total. */
function BalanceSheetTab({ range, formatMoney, cur, onOpen }: { range: Rng; formatMoney: ReportProps["formatMoney"]; cur: string; onOpen: (tab: string) => void }) {
  const { fromISO, toISO, fromDate, toDate } = useRange(range);
  const { currentShop } = useShop();
  const api: MoreReportsApi = {
    ...moreReportsApi,
    openReport: (tab, ask) => {
      if (tab === "cheques" && !currentShop?.cheques_enabled) return false;
      if (!ask) onOpen(tab);
      return true;
    },
  };
  return <BalanceSheetReport api={api} ui={moreUi} fromDate={fromDate} toDate={toDate} fromISO={fromISO} toISO={toISO} formatMoney={formatMoney} cur={cur} />;
}

/* ---------- Sales ---------- */

function SalesReport({ shopId, range, formatMoney, cur }: ReportProps) {
  const { fromISO, toISO, fromDate, toDate } = useRange(range);
  const [rows, setRows] = useState<SalesReportRow[]>([]);
  const catalog = useShopCatalog(shopId);
  const [loading, setLoading] = useState(true);
  // Each bill's profit: for those who may see it, and behind the owner's code
  // when the margin is locked (Settings → Security).
  const perms = usePermissions();
  const locks = useStoreLocks();
  const profitClosed = locks.isClosed(BILL_PROFIT_LOCK);
  const basis = useProfitBasis(shopId);
  const shown = useMemo(() => {
    if (!basis || !perms.canSeeProfit || profitClosed) return rows;
    return rows.map((r) => ({
      ...r,
      profit: billProfit({ total: r.total, tax: r.tax, items: r.sale_items, returns: basis.returns.get(r.id) }, basis.costs, basis.serviceIds),
      sale_items: r.sale_items.map((l) => ({ ...l, unit_cost: lineUnitCost(l, basis.costs) ?? null })),
    }));
  }, [rows, basis, perms.canSeeProfit, profitClosed]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [allSales, allItems, allCustomers, allParties, allProducts] = await Promise.all([
        getAll<any>("sales", shopId),
        getAll<any>("sale_items", shopId),
        getAll<any>("customers", shopId),
        getAll<any>("suppliers", shopId),
        getAll<any>("products", shopId),
      ]);
      // A sold line's category / brand is its product's, as the product reads now.
      const productById = new Map(allProducts.map((p) => [p.id, p]));
      const itemsBySale = new Map<string, any[]>();
      for (const it of allItems) {
        const p = it.product_id ? productById.get(it.product_id) : undefined;
        const line = {
          ...it,
          quantity: Number(it.quantity),
          line_total: Number(it.line_total),
          category_id: p?.category_id ?? null,
          category: p?.category ?? null,
          brand_id: p?.brand_id ?? null,
          brand: p?.brand ?? null,
        };
        const arr = itemsBySale.get(it.sale_id) ?? []; arr.push(line); itemsBySale.set(it.sale_id, arr);
      }
      // A sale's customer is a party (the suppliers table) now; the legacy
      // customers table only holds people added before that change.
      const custById = new Map([...allCustomers, ...allParties].map((c) => [c.id, c]));
      const data = allSales
        .filter((s) => s.created_at >= fromISO && s.created_at <= toISO)
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .map((s) => ({
          ...s,
          customers: s.customer_id ? { name: custById.get(s.customer_id)?.name ?? "—" } : null,
          sale_items: itemsBySale.get(s.id) ?? [],
        }));
      // Cached sale rows carry only the legacy single payment_method; the
      // tender lines live in their own table and have to be joined back on.
      setRows(await attachPayments(data, shopId));
      setLoading(false);
    })();
  }, [shopId, fromISO, toISO]);


  if (loading) return <div className="p-8 text-center text-muted-foreground">Loading…</div>;

  return (
    <SalesReportView
      rows={shown}
      onShowProfit={profitClosed && perms.canSeeProfit ? () => void locks.unlock("the profit on each bill", true) : undefined}
      categories={catalog.categories}
      brands={catalog.brands}
      ui={moreUi}
      fromDate={fromDate}
      toDate={toDate}
      formatMoney={formatMoney}
      cur={cur}
    />
  );
}

/* ---------- Purchases ---------- */

function PurchasesReport({ shopId, range, formatMoney, cur }: ReportProps) {
  const { fromISO, toISO } = useRange(range);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [allPurchases, allItems, allSuppliers, allProducts] = await Promise.all([
        getAll<any>("purchases", shopId),
        getAll<any>("purchase_items", shopId),
        getAll<any>("suppliers", shopId),
        getAll<any>("products", shopId),
      ]);
      const productById = new Map(allProducts.map((p) => [p.id, p]));
      const itemsByPurchase = new Map<string, any[]>();
      for (const raw of allItems) {
        // Goods plus the line's own share of purchase expenses — what it cost landed.
        const it = { ...tagLine(raw, productById), line_total: Number(raw.line_total ?? 0) + Number(raw.expense_amount ?? 0) };
        const arr = itemsByPurchase.get(it.purchase_id) ?? []; arr.push(it); itemsByPurchase.set(it.purchase_id, arr);
      }
      const supById = new Map(allSuppliers.map((s) => [s.id, s]));
      const data = allPurchases
        .filter((p) => p.created_at >= fromISO && p.created_at <= toISO)
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .map((p) => ({
          ...p,
          suppliers: p.supplier_id ? { name: supById.get(p.supplier_id)?.name ?? "—" } : null,
          purchase_items: itemsByPurchase.get(p.id) ?? [],
        }));
      setRows(data);
      setLoading(false);
    })();
  }, [shopId, fromISO, toISO]);

  // Category / Brand: only purchases holding a matching line, and only those
  // lines' value counts — a 50,000 bill with one 2,000 line of the brand adds 2,000.
  const catalog = useShopCatalog(shopId);
  const allLines = useMemo(() => rows.flatMap((r) => r.purchase_items ?? []), [rows]);
  const cf = useCatalogFilter(allLines, catalog.categories, catalog.brands);
  const shown = useMemo(() => {
    if (!cf.filtered) return rows.map((r) => ({ ...r, match_value: Number(r.total), match_qty: (r.purchase_items ?? []).reduce((x: number, i: any) => x + Number(i.quantity), 0) }));
    return rows.flatMap((r) => {
      const hits = (r.purchase_items ?? []).filter(cf.match);
      if (!hits.length) return [];
      return [{ ...r, match_value: hits.reduce((x: number, i: any) => x + Number(i.line_total ?? 0), 0), match_qty: hits.reduce((x: number, i: any) => x + Number(i.quantity), 0) }];
    });
  }, [rows, cf.filtered, cf.match]);
  const stats = useMemo(() => {
    const total = shown.reduce((a, r) => a + r.match_value, 0);
    const paid = shown.reduce((a, r) => a + Number(r.paid_amount), 0);
    const items = shown.reduce((a, r) => a + r.match_qty, 0);
    return { total, paid, due: Math.max(0, shown.reduce((a, r) => a + Number(r.total), 0) - paid), items, count: shown.length };
  }, [shown]);

  const columns: CsvColumn<any>[] = [
    { header: "Date", value: (r) => format(new Date(r.created_at), "yyyy-MM-dd HH:mm") },
    { header: "Reference", value: (r) => r.reference_number ?? r.id.slice(0, 8) },
    { header: "Supplier", value: (r) => r.suppliers?.name ?? "—" },
    { header: "Payment", value: (r) => r.payment_method },
    ...(cf.filtered ? [
      { header: "Matching products", value: (r: any) => (r.purchase_items ?? []).filter(cf.match).map((i: any) => `${i.product_name} x${formatQty(Number(i.quantity))}`).join("; ") },
      { header: "Matching value", value: (r: any) => r.match_value.toFixed(2) },
    ] : []),
    { header: "Total", value: (r) => Number(r.total).toFixed(2) },
    { header: "Paid", value: (r) => Number(r.paid_amount).toFixed(2) },
  ];

  if (loading) return <div className="p-8 text-center text-muted-foreground">Loading…</div>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label={cf.filtered ? "Bought of selection" : "Purchases total"} value={formatMoney(stats.total, cur)} sub={cf.filtered ? `In ${stats.count} purchases · incl. their expenses` : `${stats.count} purchases`} />
        <KPI label="Amount paid" value={formatMoney(stats.paid, cur)} />
        <KPI label="Outstanding" value={formatMoney(stats.due, cur)} />
        <KPI label="Items received" value={String(stats.items)} />
      </div>
      <Card className="shadow-card p-4">
        <ReportToolbar title={cf.filtered ? `Purchase detail — ${cf.label}` : "Purchase detail"} rows={shown} columns={columns} filename={`purchases_${range.from}_${range.to}${cf.filtered ? "_filtered" : ""}`} />
        <div className="mt-3 flex flex-wrap items-end gap-3 print:hidden"><CatalogFilterBar state={cf} /></div>
        {shown.length === 0 ? <Empty msg={cf.filtered ? "No purchases of these products in this range." : "No purchases in this range."} /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead><TableHead>Reference</TableHead><TableHead>Supplier</TableHead><TableHead>Payment</TableHead>
                  {cf.filtered && <TableHead className="text-right">Matching</TableHead>}
                  <TableHead className="text-right">Total</TableHead><TableHead className="text-right">Paid</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs">{fmtDateTime(r.created_at)}</TableCell>
                    <TableCell className="font-mono text-xs">{r.reference_number ?? r.id.slice(0, 8)}</TableCell>
                    <TableCell>{r.suppliers?.name ?? "—"}</TableCell>
                    <TableCell className="capitalize">{r.payment_method}</TableCell>
                    {cf.filtered && (
                      <TableCell className="text-right tabular-nums font-semibold">
                        {formatMoney(r.match_value, cur)}
                        <div className="text-xs font-normal text-muted-foreground">{formatQty(r.match_qty)} units</div>
                      </TableCell>
                    )}
                    <TableCell className="text-right tabular-nums">{formatMoney(r.total, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(r.paid_amount, cur)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ---------- Inventory ---------- */

function InventoryReport({ shopId, formatMoney, cur }: Omit<ReportProps, "range">) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [allProducts, pi] = await Promise.all([
        getAll<any>("products", shopId),
        getAll<any>("purchase_items", shopId),
      ]);
      const products = allProducts.filter((p) => p.is_active !== false);
      const totals = new Map<string, { qty: number; cost: number }>();
      (pi as any[]).forEach((r) => {
        if (!r.product_id) return;
        const cur = totals.get(r.product_id) ?? { qty: 0, cost: 0 };
        cur.qty += Number(r.quantity);
        // Landed cost — includes this line's transport/loading share.
        cur.cost += Number(r.quantity) * Number(r.unit_cost) + Number(r.expense_amount ?? 0);
        totals.set(r.product_id, cur);
      });
      const enriched = ((products ?? []) as any[]).map((p) => {
        const t = totals.get(p.id);
        const avgCost = t && t.qty > 0 ? t.cost / t.qty : 0;
        return { ...p, avgCost, stockValue: avgCost * Number(p.stock), retailValue: Number(p.price) * Number(p.stock) };
      }).sort((a, b) => b.stockValue - a.stockValue);
      setRows(enriched);
      setLoading(false);
    })();
  }, [shopId]);

  const catalog = useShopCatalog(shopId);
  const cf = useCatalogFilter(rows, catalog.categories, catalog.brands);
  const shown = useMemo(() => (cf.filtered ? rows.filter(cf.match) : rows), [rows, cf.filtered, cf.match]);
  const stats = useMemo(() => {
    const rows = shown;
    const sku = rows.length;
    const units = rows.reduce((a, r) => a + Number(r.stock), 0);
    const stockValue = rows.reduce((a, r) => a + r.stockValue, 0);
    const retailValue = rows.reduce((a, r) => a + r.retailValue, 0);
    const low = rows.filter((r) => Number(r.stock) > 0 && Number(r.stock) <= Number(r.low_stock_threshold)).length;
    const out = rows.filter((r) => Number(r.stock) <= 0).length;
    return { sku, units, stockValue, retailValue, low, out };
  }, [shown]);

  const columns: CsvColumn<any>[] = [
    { header: "Product", value: (r) => r.name },
    { header: "SKU", value: (r) => r.sku ?? "" },
    { header: "Category", value: (r) => r.category ?? "" },
    { header: "Stock", value: (r) => Number(r.stock) },
    { header: "Low threshold", value: (r) => Number(r.low_stock_threshold) },
    { header: "Avg cost", value: (r) => r.avgCost.toFixed(2) },
    { header: "Price", value: (r) => Number(r.price).toFixed(2) },
    { header: "Stock value (cost)", value: (r) => r.stockValue.toFixed(2) },
    { header: "Retail value", value: (r) => r.retailValue.toFixed(2) },
  ];

  if (loading) return <div className="p-8 text-center text-muted-foreground">Loading…</div>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="SKUs" value={String(stats.sku)} sub={`${stats.units} units`} />
        <KPI label="Stock value (cost)" value={formatMoney(stats.stockValue, cur)} />
        <KPI label="Retail value" value={formatMoney(stats.retailValue, cur)} />
        <KPI label="Stock alerts" value={`${stats.low + stats.out}`} sub={`${stats.out} out · ${stats.low} low`} />
      </div>
      <Card className="shadow-card p-4">
        <ReportToolbar title={cf.filtered ? `Stock detail — ${cf.label}` : "Stock detail"} rows={shown} columns={columns} filename={cf.filtered ? "inventory_filtered" : "inventory"} />
        <div className="mt-3 flex flex-wrap items-end gap-3 print:hidden"><CatalogFilterBar state={cf} /></div>
        {shown.length === 0 ? <Empty msg="No products." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead><TableHead>SKU</TableHead><TableHead className="text-right">Stock</TableHead>
                  <TableHead className="text-right">Avg cost</TableHead><TableHead className="text-right">Price</TableHead>
                  <TableHead className="text-right">Stock value</TableHead><TableHead className="text-right">Retail value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((r) => {
                  const out = Number(r.stock) <= 0;
                  const low = !out && Number(r.stock) <= Number(r.low_stock_threshold);
                  return (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.name}</TableCell>
                      <TableCell className="font-mono text-xs">{r.sku ?? "—"}</TableCell>
                      <TableCell className={`text-right tabular-nums ${out ? "text-destructive font-semibold" : low ? "text-warning font-semibold" : ""}`}>{r.stock}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatMoney(r.avgCost, cur)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatMoney(r.price, cur)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatMoney(r.stockValue, cur)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatMoney(r.retailValue, cur)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ---------- P&L ---------- */

/**
 * ⚠️ A synced expense's date arrives as "2026-12-27T00:00:00.000Z", which as
 * text comes AFTER "2026-12-27": comparing it whole dropped every expense of
 * the range's last day — today's, usually — from the P&L.
 */
function dayIn(day: unknown, from: string, to: string) {
  const d = String(day ?? "").slice(0, 10);
  return d >= from.slice(0, 10) && d <= to.slice(0, 10);
}

function PnlReport({ shopId, range, formatMoney, cur }: ReportProps) {
  const { fromISO, toISO, fromDate, toDate } = useRange(range);
  const [data, setData] = useState<Pnl | null>(null);

  useEffect(() => {
    (async () => {
      const [allSales, allSaleItems, allExpenses, pi, cats, extras, allReturns, allReturnItems, allProducts, runs, recipeLines, writeOffRows, allPurchases] = await Promise.all([
        getAll<any>("sales", shopId),
        getAll<any>("sale_items", shopId),
        getAll<any>("expenses", shopId),
        getAll<any>("purchase_items", shopId),
        loadExpenseCategories(shopId),
        // Wages and asset depreciation live only on the server (0 offline).
        rpc<{ payroll: number; depreciation: number; asset_gain: number }>("pnlExtrasAction", fromDate, toDate)
          .catch(() => ({ payroll: 0, depreciation: 0, asset_gain: 0 })),
        getAll<any>("sale_returns", shopId),
        getAll<any>("sale_return_items", shopId),
        getAll<any>("products", shopId),
        // Cafe: batches are cost lines, recipes cost made-to-order items (lib/pnl).
        getAll<any>("production_runs", shopId),
        getAll<any>("product_recipe_lines", shopId),
        // Used in the shop / wasted — their own P&L lines.
        getAll<any>("stock_write_offs", shopId),
        // Untracked raw materials count as used when bought (lib/raw-materials).
        getAll<any>("purchases", shopId),
      ]);
      const writeOffs = writeOffTotals(writeOffRows.filter((w) => String(w.date).slice(0, 10) >= fromDate && String(w.date).slice(0, 10) <= toDate));
      const itemsBySale = new Map<string, any[]>();
      for (const it of allSaleItems) { const arr = itemsBySale.get(it.sale_id) ?? []; arr.push(it); itemsBySale.set(it.sale_id, arr); }
      const itemsByReturn = new Map<string, any[]>();
      for (const it of allReturnItems) { const arr = itemsByReturn.get(it.return_id) ?? []; arr.push(it); itemsByReturn.set(it.return_id, arr); }
      const sales = allSales.filter((sl) => sl.created_at >= fromISO && sl.created_at <= toISO);
      const returns = allReturns.filter((r) => r.created_at >= fromISO && r.created_at <= toISO);
      // Only what the shop counts in profit; the rest is named under the statement.
      const { counted: exps, leftOut } = splitByProfit(
        allExpenses.filter((ex) => dayIn(ex.expense_date, fromDate, toDate)), cats,
      );
      const catMap = new Map<string, string>((cats as any[]).map((c) => [c.id, c.name]));
      const byCat = new Map<string, number>();
      exps.forEach((ex) => {
        const name = ex.category_id ? catMap.get(ex.category_id) ?? "Other" : "Uncategorized";
        byCat.set(name, (byCat.get(name) ?? 0) + Number(ex.amount));
      });
      // lib/pnl is the one calculation — Analytics and the dashboard tile use
      // it too, and the web runs the identical copy.
      setData(computePnl({
        sales: sales.map((sl) => ({ subtotal: sl.subtotal, tax: sl.tax, total: sl.total, items: itemsBySale.get(sl.id) ?? [] })),
        returns: returns.map((r) => ({ total_refund: r.total_refund, items: itemsByReturn.get(r.id) ?? [] })),
        purchaseItems: [...(pi as any[]), ...productionCostLinesOf(runs), ...typedCostLinesOf(allProducts)],
        recipes: bookFromRows(allProducts, recipeLines),
        expenses: exps.reduce((a, x) => a + Number(x.amount), 0),
        expensesByCategory: Array.from(byCat.entries()).map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total),
        expensesLeftOut: leftOut,
        payroll: extras.payroll ?? 0,
        depreciation: extras.depreciation ?? 0,
        assetGain: extras.asset_gain ?? 0,
        shopUse: writeOffs.shopUse,
        wastage: writeOffs.wastage,
        rawMaterials: untrackedMaterialsCost(allProducts, allPurchases, pi as any[], fromISO, toISO),
        serviceIds: new Set(allProducts.filter((p) => p.is_service).map((p) => p.id)),
      }));
    })();
  }, [shopId, fromISO, toISO, fromDate, toDate]);

  if (!data) return <div className="p-8 text-center text-muted-foreground">Loading…</div>;

  const netProfit = data.netProfit;
  const rows = pnlStatement(data);

  const columns: CsvColumn<any>[] = [
    { header: "Line", value: (r) => r.label },
    { header: "Amount", value: (r) => Number(r.value).toFixed(2) },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Net sales" value={formatMoney(data.netSales, cur)} sub={`${formatMoney(data.billed, cur)} billed`} />
        <KPI label="Gross profit" value={formatMoney(data.grossProfit, cur)} sub={`${data.margin.toFixed(1)}% margin`} />
        <KPI label="Expenses & salaries" value={formatMoney(data.overheads, cur)} />
        <KPI label="Net profit" value={formatMoney(netProfit, cur)} sub={netProfit >= 0 ? "Profitable" : "Loss"} />
      </div>
      <Card className="shadow-card p-4">
        <ReportToolbar title="Profit & Loss statement" rows={rows} columns={columns} filename={`pnl_${range.from}_${range.to}`} />
        <div className="mt-3 overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Line</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r, i) => (
                <TableRow key={i} className={r.strong ? "bg-muted/40 font-semibold" : r.memo ? "text-muted-foreground italic" : ""}>
                  <TableCell>{r.label}</TableCell>
                  <TableCell className={`text-right tabular-nums ${r.value < 0 ? "text-destructive" : ""}`}>{formatMoney(r.value, cur)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Card>
      <ProfitExplainer pnl={data} format={(n) => formatMoney(n, cur)} />
    </div>
  );
}

/* ---------- Expenses ---------- */

function ExpensesReport({ shopId, range, formatMoney, cur }: ReportProps) {
  const { fromDate, toDate } = useRange(range);
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [allExpenses, cats] = await Promise.all([
        getAll<any>("expenses", shopId),
        rpc<{ id: string; name: string; color: string }[]>("listExpenseCategoriesAction").catch(() => [] as { id: string; name: string; color: string }[]),
      ]);
      const catById = new Map((cats as any[]).map((c) => [c.id, c]));
      const data = allExpenses
        .filter((e) => dayIn(e.expense_date, fromDate, toDate))
        .sort((a, b) => String(b.expense_date).localeCompare(String(a.expense_date)))
        .map((e) => ({ ...e, expense_categories: e.category_id ? catById.get(e.category_id) ?? null : null }));
      setRows(data);
      setLoading(false);
    })();
  }, [shopId, fromDate, toDate]);

  const stats = useMemo(() => {
    const total = rows.reduce((a, r) => a + Number(r.amount), 0);
    const byCat = new Map<string, number>();
    rows.forEach((r) => {
      const n = r.expense_categories?.name ?? "Uncategorized";
      byCat.set(n, (byCat.get(n) ?? 0) + Number(r.amount));
    });
    return { total, byCat: Array.from(byCat.entries()).map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total) };
  }, [rows]);

  const columns: CsvColumn<any>[] = [
    { header: "Date", value: (r) => String(r.expense_date).slice(0, 10) },
    { header: "Category", value: (r) => r.expense_categories?.name ?? "Uncategorized" },
    { header: "Paid to", value: (r) => r.paid_to ?? "" },
    { header: "Description", value: (r) => r.description ?? "" },
    { header: "Payment", value: (r) => r.payment_method },
    { header: "Amount", value: (r) => Number(r.amount).toFixed(2) },
  ];

  if (loading) return <div className="p-8 text-center text-muted-foreground">Loading…</div>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Total expenses" value={formatMoney(stats.total, cur)} sub={`${rows.length} entries`} />
        {stats.byCat.slice(0, 3).map((c) => <KPI key={c.name} label={c.name} value={formatMoney(c.total, cur)} sub={`${((c.total / (stats.total || 1)) * 100).toFixed(0)}%`} />)}
      </div>
      <Card className="shadow-card p-4">
        <ReportToolbar title="Expense detail" rows={rows} columns={columns} filename={`expenses_${range.from}_${range.to}`} />
        {rows.length === 0 ? <Empty msg="No expenses in this range." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Date</TableHead><TableHead>Category</TableHead><TableHead>Paid to</TableHead>
                <TableHead>Description</TableHead><TableHead>Payment</TableHead><TableHead className="text-right">Amount</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs">{fmtDate(r.expense_date)}</TableCell>
                    <TableCell>{r.expense_categories?.name ?? "Uncategorized"}</TableCell>
                    <TableCell>{r.paid_to ?? "—"}</TableCell>
                    <TableCell className="max-w-[260px] truncate">{r.description ?? "—"}</TableCell>
                    <TableCell className="capitalize">{r.payment_method}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(r.amount, cur)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ---------- Customers & Debts ---------- */

function CustomersReport({ shopId, range, formatMoney, cur }: ReportProps) {
  const { fromISO, toISO } = useRange(range);
  const [allCustomers, setAllCustomers] = useState<any[]>([]);
  const [allDebts, setDebts] = useState<any[]>([]);
  const people = useCustomerTypeFilter();
  // Picked before the first fifty are taken, or a small customer's kind would be missing.
  const topCustomers = allCustomers.filter((c) => people.matchParty(c.id)).slice(0, 50);
  const debts = allDebts.filter((d) => people.matchParty(partyInLedgerKey(d.id)));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const [allSales, allCustomers, allParties, allDebts, allDebtPayments] = await Promise.all([
        getAll<any>("sales", shopId),
        getAll<any>("customers", shopId),
        getAll<any>("suppliers", shopId),
        getAll<any>("debts", shopId),
        getAll<any>("debt_payments", shopId),
      ]);
      // A sale's customer is a party now (the suppliers table). The old
      // customers table only holds people added before that change, so a
      // customer added since showed as "—" when only it was consulted.
      const custById = new Map([...allCustomers, ...allParties].map((c) => [c.id, c]));
      const map = new Map<string, { id: string; name: string; phone: string; spent: number; visits: number }>();
      allSales
        .filter((r) => r.customer_id && r.created_at >= fromISO && r.created_at <= toISO)
        .forEach((r) => {
          const c = custById.get(r.customer_id);
          const cur = map.get(r.customer_id) ?? { id: r.customer_id, name: c?.name ?? "—", phone: c?.phone ?? "", spent: 0, visits: 0 };
          cur.spent += Number(r.total); cur.visits += 1;
          map.set(r.customer_id, cur);
        });
      setAllCustomers(Array.from(map.values()).sort((a, b) => b.spent - a.spent));
      // Paid is derived from the settlements on this terminal, the same way the
      // Ledger screen does, so an offline payment not yet synced still counts.
      const byDebt = new Map<string, any[]>();
      for (const p of allDebtPayments) byDebt.set(p.debt_id, [...(byDebt.get(p.debt_id) ?? []), p]);
      // One row per PERSON, the way the Ledger shows them: a customer with two
      // unpaid bills owes one figure, not two lines that each look like the total.
      setDebts(
        groupLedgers(allDebts.map((d) => ({ ...d, paid_amount: derivePaidAmount(byDebt.get(d.id) ?? []) })))
          .filter((g) => g.status === "open")
          .map((g) => ({
            id: g.key, person_name: g.person_name, phone: g.phone, direction: g.direction,
            amount: g.amount, paid_amount: g.paid, balance: g.remaining, due_date: g.due_date, bills: g.debts.length,
          })),
      );
      setLoading(false);
    })();
  }, [shopId, fromISO, toISO]);

  const custCols: CsvColumn<any>[] = [
    { header: "Customer", value: (r) => r.name },
    { header: "Phone", value: (r) => r.phone },
    { header: "Visits", value: (r) => r.visits },
    { header: "Total spent", value: (r) => r.spent.toFixed(2) },
  ];
  const debtCols: CsvColumn<any>[] = [
    { header: "Name", value: (r) => r.person_name },
    { header: "Phone", value: (r) => r.phone ?? "" },
    { header: "Owed", value: (r) => directionLabel(r.direction) },
    { header: "Bills", value: (r) => r.bills },
    { header: "Amount", value: (r) => Number(r.amount).toFixed(2) },
    { header: "Paid", value: (r) => Number(r.paid_amount).toFixed(2) },
    { header: "Balance", value: (r) => Number(r.balance).toFixed(2) },
    { header: "Due", value: (r) => r.due_date ?? "" },
  ];

  if (loading) return <div className="p-8 text-center text-muted-foreground">Loading…</div>;

  // The stored values are owed_to_me / i_owe — comparing against "receivable" /
  // "payable" left both figures at zero (fixed on the web earlier).
  const receivable = debts.filter((d) => d.direction === "owed_to_me").reduce((a, d) => a + Number(d.balance), 0);
  const payable = debts.filter((d) => d.direction === "i_owe").reduce((a, d) => a + Number(d.balance), 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Active customers" value={String(topCustomers.length)} />
        <KPI label="Customer revenue" value={formatMoney(topCustomers.reduce((a, c) => a + c.spent, 0), cur)} />
        <KPI label="Receivable" value={formatMoney(receivable, cur)} sub="Owed to you" />
        <KPI label="Payable" value={formatMoney(payable, cur)} sub="You owe" />
      </div>
      <Card className="shadow-card p-4">
        <ReportToolbar title="Top customers" rows={topCustomers} columns={custCols} filename={`top_customers_${range.from}_${range.to}`} />
        {topCustomers.length === 0 ? <Empty msg="No customer sales in this range." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Customer</TableHead><TableHead>Phone</TableHead><TableHead className="text-right">Visits</TableHead><TableHead className="text-right">Spent</TableHead></TableRow></TableHeader>
              <TableBody>
                {topCustomers.map((c, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-medium">{c.name}<CustomerTypeBadge partyId={c.id} className="ms-1.5" /></TableCell>
                    <TableCell className="text-xs">{c.phone || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.visits}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{formatMoney(c.spent, cur)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
      <Card className="shadow-card p-4">
        <ReportToolbar title="Open debts" rows={debts} columns={debtCols} filename="open_debts" />
        {debts.length === 0 ? <Empty msg="No open debts." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Name</TableHead><TableHead>Owed</TableHead><TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Paid</TableHead><TableHead className="text-right">Balance</TableHead><TableHead>Due</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {debts.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-medium">
                      {d.person_name}<CustomerTypeBadge partyId={partyInLedgerKey(d.id)} className="ms-1.5" />
                      {d.bills > 1 && <div className="text-xs text-muted-foreground">{d.bills} bills</div>}
                    </TableCell>
                    <TableCell>{directionLabel(d.direction)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(d.amount, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(d.paid_amount, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{formatMoney(d.balance, cur)}</TableCell>
                    <TableCell className="text-xs">{d.due_date ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ---------- Tax ---------- */

/** Sales tax comes off the offline store; what was paid on purchases too. */
function TaxReport({ shopId, range, formatMoney, cur }: ReportProps) {
  const { fromISO, toISO } = useRange(range);
  const [rows, setRows] = useState<{ sales: any[]; purchases: PurchaseTaxRow[] }>({ sales: [], purchases: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const inRange = (r: any) => r.created_at >= fromISO && r.created_at <= toISO;
      const [sales, purchases] = await Promise.all([
        getAll<any>("sales", shopId),
        getAll<any>("purchases", shopId),
      ]);
      setRows({
        sales: sales.filter(inRange),
        purchases: purchases.filter(inRange).map((p) => ({
          date: p.created_at, subtotal: Number(p.subtotal ?? 0), tax: Number(p.tax ?? 0), total: Number(p.total ?? 0),
        })),
      });
      setLoading(false);
    })();
  }, [shopId, fromISO, toISO]);

  if (loading) return <div className="p-8 text-center text-muted-foreground">Loading…</div>;
  return (
    <TaxReportView
      sales={rows.sales.map((r) => ({ date: r.created_at, tax: Number(r.tax ?? 0), total: Number(r.total ?? 0) }))}
      purchases={rows.purchases}
      ui={moreUi}
      formatMoney={formatMoney}
      cur={cur}
      filename={`tax_${range.from}_${range.to}`}
    />
  );
}

/* ---------- Ledger ---------- */
type LedgerSide = "both" | "owed_to_me" | "i_owe";

/**
 * Two questions that need different windows, kept apart on purpose:
 * what is outstanding right now (a balance has no date range), and what
 * actually moved during the period. Mixing them is how a ledger report ends
 * up telling the owner something untrue.
 */
function LedgerReport({ shopId, range, formatMoney, cur }: ReportProps) {
  const { fromDate, toDate } = useRange(range);
  const [allOutstanding, setOutstanding] = useState<any[]>([]);
  const [allMovements, setMovements] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [side, setSide] = useState<LedgerSide>("both");
  const people = useCustomerTypeFilter();

  useEffect(() => {
    (async () => {
      setLoading(true);
      const r = await rpc<{ outstanding: any[]; movements: any[] }>("ledgerReportAction", fromDate, toDate)
        .catch(() => ({ outstanding: [], movements: [] }));
      setOutstanding(r.outstanding ?? []);
      setMovements(r.movements ?? []);
      setLoading(false);
    })();
  }, [shopId, fromDate, toDate]);

  if (loading) return <div className="p-8 text-center text-muted-foreground">Loading…</div>;

  // One side of the book, or both: balances and payments follow the same choice.
  const onSide = (d: any) => side === "both" || d.direction === side;
  const outstanding = allOutstanding.filter((d) => onSide(d) && people.matchParty(partyInLedgerKey(d.id)));
  const movements = allMovements.filter((m) => onSide(m) && people.matchParty(m.party_id));
  const sideLabel = side === "owed_to_me" ? " — to receive" : side === "i_owe" ? " — to pay" : "";
  const file = side === "owed_to_me" ? "_to_receive" : side === "i_owe" ? "_to_pay" : "";

  const receivable = outstanding.filter((d) => d.direction === "owed_to_me");
  const payable = outstanding.filter((d) => d.direction === "i_owe");
  const sum = (rows: any[]) => rows.reduce((a, d) => a + Number(d.remaining), 0);

  const settlements = movements.filter((m) => m.kind === "payment");
  const collected = settlements.filter((m) => m.direction === "owed_to_me").reduce((a, m) => a + m.amount, 0);
  const paidOut = settlements.filter((m) => m.direction === "i_owe").reduce((a, m) => a + m.amount, 0);
  const discountGiven = settlements.reduce((a, m) => a + m.discount, 0);

  // How long money has been sitting out. The shop chases the right column
  // first, which is the whole reason to age it rather than list a total.
  const buckets = [
    { label: "0–30 days", min: 0, max: 30 },
    { label: "31–60 days", min: 31, max: 60 },
    { label: "61–90 days", min: 61, max: 90 },
    { label: "Over 90 days", min: 91, max: Infinity },
  ].map((b) => ({
    ...b,
    rows: (side === "i_owe" ? payable : receivable).filter((d) => d.age_days >= b.min && d.age_days <= b.max),
  }));

  const outCols: CsvColumn<any>[] = [
    { header: "Party", value: (r) => r.person_name },
    { header: "Phone", value: (r) => r.phone ?? "" },
    { header: "Direction", value: (r) => (r.direction === "owed_to_me" ? "Owes us" : "We owe") },
    { header: "Billed", value: (r) => Number(r.amount).toFixed(2) },
    { header: "Settled", value: (r) => Number(r.paid_amount).toFixed(2) },
    { header: "Outstanding", value: (r) => Number(r.remaining).toFixed(2) },
    { header: "Age (days)", value: (r) => r.age_days },
    { header: "Due", value: (r) => r.due_date ?? "" },
  ];
  const moveCols: CsvColumn<any>[] = [
    { header: "Date", value: (r) => r.date },
    { header: "Party", value: (r) => r.person_name },
    { header: "Type", value: (r) => movementType(r) },
    { header: "Amount", value: (r) => Number(r.amount).toFixed(2) },
    { header: "Discount", value: (r) => Number(r.discount).toFixed(2) },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <span className="text-xs text-muted-foreground">Show</span>
        <Segmented<LedgerSide>
          value={side}
          onChange={setSide}
          options={[{ value: "both", label: "Both" }, { value: "owed_to_me", label: "To receive" }, { value: "i_owe", label: "To pay" }]}
        />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {side !== "i_owe" && <KPI label="Outstanding to receive" value={formatMoney(sum(receivable), cur)} sub={`${receivable.length} parties`} />}
        {side !== "owed_to_me" && <KPI label="Outstanding to pay" value={formatMoney(sum(payable), cur)} sub={`${payable.length} parties`} />}
        {side === "i_owe"
          ? <KPI label="Paid out in period" value={formatMoney(paidOut, cur)} />
          : <KPI label="Collected in period" value={formatMoney(collected, cur)} sub={side === "both" ? `Paid out ${formatMoney(paidOut, cur)}` : undefined} />}
        <KPI label={side === "i_owe" ? "Discount received" : "Discount given"} value={formatMoney(discountGiven, cur)} sub="Written off to settle" />
      </div>

      <Card className="shadow-card p-4">
        <div className="text-sm font-semibold">{side === "i_owe" ? "How old the money you owe is" : "How old the money owed to you is"}</div>
        <p className="text-xs text-muted-foreground">Balances only — ageing ignores the date filter, because what&apos;s unpaid is unpaid today.</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-3">
          {buckets.map((b) => (
            <div key={b.label} className="rounded-lg border p-3">
              <div className="text-xs text-muted-foreground">{b.label}</div>
              <div className="text-lg font-bold tabular-nums">{formatMoney(sum(b.rows), cur)}</div>
              <div className="text-[11px] text-muted-foreground">{b.rows.length} {b.rows.length === 1 ? "party" : "parties"}</div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="shadow-card p-4">
        <ReportToolbar title={`Outstanding by party${sideLabel}`} rows={outstanding} columns={outCols} filename={`ledger_outstanding${file}_${range.from}_${range.to}`} />
        {outstanding.length === 0 ? <Empty msg="Nothing outstanding." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Party</TableHead><TableHead>Direction</TableHead>
                <TableHead className="text-right">Billed</TableHead><TableHead className="text-right">Settled</TableHead>
                <TableHead className="text-right">Outstanding</TableHead><TableHead className="text-right">Age</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {[...outstanding].sort((a, b) => b.remaining - a.remaining).map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-medium">
                      {d.person_name}<CustomerTypeBadge partyId={partyInLedgerKey(d.id)} className="ms-1.5" />
                      {d.phone && <div className="text-xs text-muted-foreground">{d.phone}</div>}
                    </TableCell>
                    <TableCell className="text-xs">{d.direction === "owed_to_me" ? "Owes us" : "We owe"}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(d.amount, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(d.paid_amount, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{formatMoney(d.remaining, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums">{d.age_days}d</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Card className="shadow-card p-4">
        <ReportToolbar title={`Payments in this period${sideLabel}`} rows={movements} columns={moveCols} filename={`ledger_payments${file}_${range.from}_${range.to}`} />
        {movements.length === 0 ? <Empty msg="No ledger activity in this range." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Date</TableHead><TableHead>Party</TableHead><TableHead>Type</TableHead>
                <TableHead className="text-right">Amount</TableHead><TableHead className="text-right">Discount</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {movements.map((m, i) => (
                  <TableRow key={i}>
                    <TableCell>{fmtDate(m.date)}</TableCell>
                    <TableCell className="font-medium">{m.person_name}<CustomerTypeBadge partyId={m.party_id} className="ms-1.5" /></TableCell>
                    <TableCell className="text-xs">
                      {movementType(m)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(m.amount, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.discount > 0 ? formatMoney(m.discount, cur) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ---------- Sold & left ---------- */

type MovementFilter = "all" | "sold" | "idle";

/**
 * How many of each product sold in the period and how many are left now —
 * lib/product-movement does the arithmetic (shared with the other app).
 */
function SoldLeftReport({ shopId, range, formatMoney, cur }: ReportProps) {
  const { fromISO, toISO } = useRange(range);
  const [rows, setRows] = useState<MovementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<MovementFilter>("all");

  useEffect(() => {
    let live = true;
    (async () => {
      setLoading(true);
      const input = await loadMovement(shopId, fromISO, toISO).catch(() => null);
      if (!live) return;
      setRows(input ? productMovement(input) : []);
      setLoading(false);
    })();
    return () => { live = false; };
  }, [shopId, fromISO, toISO]);

  const catalog = useShopCatalog(shopId);
  const cf = useCatalogFilter(rows, catalog.categories, catalog.brands);
  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (!cf.match(r)) return false;
      if (show === "sold" && !(r.net_sold > 0 || r.returned > 0)) return false;
      // Not selling: on the shelf, and nothing sold OR came back this period —
      // a return-only line would otherwise count as idle and drag the totals negative.
      if (show === "idle" && (r.is_service || r.sold > 0 || r.returned > 0 || (r.left ?? 0) <= 0)) return false;
      return !needle || r.name.toLowerCase().includes(needle) || (r.sku ?? "").toLowerCase().includes(needle);
    });
  }, [rows, search, show, cf.match]);
  const totals = useMemo(() => movementTotals(visible), [visible]);

  const qty = (n: number, unit?: string | null) => `${formatQty(n)}${unit ? ` ${unit}` : ""}`;
  const columns: CsvColumn<MovementRow>[] = [
    { header: "Product", value: (r) => r.name },
    { header: "SKU", value: (r) => r.sku ?? "" },
    { header: "Unit", value: (r) => r.unit ?? "" },
    { header: "Opening", value: (r) => (r.opening === null ? "" : r.opening) },
    { header: "Bought", value: (r) => r.bought },
    { header: "Sold", value: (r) => r.sold },
    { header: "Returned", value: (r) => r.returned },
    { header: "Net sold", value: (r) => r.net_sold },
    { header: "Sales value", value: (r) => r.sales_value.toFixed(2) },
    { header: "Left now", value: (r) => (r.left === null ? "" : r.left) },
  ];

  if (loading) return <div className="p-8 text-center text-muted-foreground">Loading…</div>;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Units sold" value={formatQty(totals.units_sold)} sub={totals.units_returned > 0 ? `after ${formatQty(totals.units_returned)} returned` : undefined} />
        <KPI label="Sales value" value={formatMoney(totals.sales_value, cur)} sub="before bill discounts" />
        <KPI label="Products sold" value={String(totals.products_sold)} sub={`${totals.not_moving} in stock, not selling`} />
        <KPI label="Units left" value={formatQty(totals.units_left)} sub="in stock now" />
      </div>
      <Card className="shadow-card p-4">
        <ReportToolbar title={cf.filtered ? `Sold & left — ${cf.label}` : "Sold & left"} rows={visible} columns={columns} filename="sold-and-left" />
        <div className="mt-3 flex flex-wrap items-end gap-3 print:hidden"><CatalogFilterBar state={cf} /></div>
        <div className="mt-3 flex flex-wrap items-center gap-2 print:hidden">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search product or SKU…"
            className="h-9 w-full sm:w-72"
          />
          <div className="flex gap-1 p-1 bg-muted rounded-lg">
            {([["all", "All products"], ["sold", "Sold in period"], ["idle", "Not selling"]] as const).map(([k, label]) => (
              <Button key={k} size="sm" variant={show === k ? "default" : "ghost"} onClick={() => setShow(k)} className="h-7 px-2 text-xs">{label}</Button>
            ))}
          </div>
        </div>
        {visible.length === 0 ? <Empty msg="No products match." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Opening</TableHead>
                  <TableHead className="text-right">Bought</TableHead>
                  <TableHead className="text-right">Sold</TableHead>
                  <TableHead className="text-right">Returned</TableHead>
                  <TableHead className="text-right">Net sold</TableHead>
                  <TableHead className="text-right">Sales value</TableHead>
                  <TableHead className="text-right">Left now</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((r) => {
                  const out = r.left !== null && r.left <= 0;
                  return (
                    <TableRow key={r.key}>
                      <TableCell className="font-medium">
                        {r.name}
                        {r.sku && <span className="ml-2 font-mono text-xs text-muted-foreground">{r.sku}</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">{r.opening === null ? "—" : qty(r.opening, r.unit)}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.bought ? qty(r.bought, r.unit) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.sold ? qty(r.sold, r.unit) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.returned ? qty(r.returned, r.unit) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">{r.net_sold ? qty(r.net_sold, r.unit) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{r.sales_value ? formatMoney(r.sales_value, cur) : "—"}</TableCell>
                      <TableCell className={`text-right tabular-nums ${out ? "text-destructive font-semibold" : r.low ? "text-warning font-semibold" : ""}`}>
                        {r.left === null ? "—" : qty(r.left, r.unit)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          <span className="font-medium">Opening + Bought − Net sold = Left now.</span> Bought, sold and returned are for the dates above;
          left now is today&apos;s stock, and opening is what was on the shelf when the period began (stock adjustments and
          goods sent back to a supplier in the period are counted in it).
          Quantities are in each product&apos;s own unit.
        </p>
      </Card>
    </div>
  );
}

/**
 * The terminal reads the period from its offline store, so the report works
 * with no connection. Lines are matched to their bill / return / purchase by
 * that parent's date, exactly as the server filters them.
 */
/* ---------- Products (best / worst sellers) ---------- */

/**
 * Best and worst sellers — the shared screen over the Sold & left rows, with
 * profit at average landed cost worked out from the offline store on the
 * P&L's own basis (purchases, batches, typed costs, recipes).
 */
function ProductsReport({ shopId, range, formatMoney, cur }: ReportProps) {
  const { fromISO, toISO, fromDate, toDate } = useRange(range);
  const catalog = useShopCatalog(shopId);
  const [rows, setRows] = useState<MovementRow[]>([]);
  const [costs, setCosts] = useState<Map<string, number>>(new Map());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    (async () => {
      setLoading(true);
      const [input, pi, runs, allProducts, recipeLines] = await Promise.all([
        loadMovement(shopId, fromISO, toISO).catch(() => null),
        getAll<any>("purchase_items", shopId),
        getAll<any>("production_runs", shopId),
        getAll<any>("products", shopId),
        getAll<any>("product_recipe_lines", shopId),
      ]);
      if (!live) return;
      setRows(input ? productMovement(input) : []);
      setCosts(averageCostsWithRecipes(
        [...(pi as any[]), ...productionCostLinesOf(runs), ...typedCostLinesOf(allProducts)],
        bookFromRows(allProducts, recipeLines),
      ));
      setLoading(false);
    })();
    return () => { live = false; };
  }, [shopId, fromISO, toISO]);

  if (loading) return <div className="p-8 text-center text-muted-foreground">Loading…</div>;
  return (
    <ProductPerformanceReport
      rows={rows}
      costs={costs}
      categories={catalog.categories}
      brands={catalog.brands}
      ui={moreUi}
      fromDate={fromDate}
      toDate={toDate}
      formatMoney={formatMoney}
      cur={cur}
    />
  );
}

async function loadMovement(shopId: string, fromISO: string, toISO: string) {
  const from = new Date(fromISO).getTime();
  const to = new Date(toISO).getTime();
  const inRange = (r: { created_at?: string }) => {
    const t = new Date(String(r.created_at ?? "")).getTime();
    return t >= from && t <= to;
  };
  const [products, variants, sales, saleItems, returns, returnItems, purchases, purchaseItems] = await Promise.all([
    getAll<any>("products", shopId),
    getAll<any>("product_variants", shopId),
    getAll<any>("sales", shopId),
    getAll<any>("sale_items", shopId),
    getAll<any>("sale_returns", shopId),
    getAll<any>("sale_return_items", shopId),
    getAll<any>("purchases", shopId),
    getAll<any>("purchase_items", shopId),
  ]);
  const saleIds = new Set(sales.filter(inRange).map((s) => s.id));
  const returnIds = new Set(returns.filter(inRange).map((r) => r.id));
  const purchaseIds = new Set(purchases.filter(inRange).map((p) => p.id));
  return {
    products,
    variants: variants.filter((v) => v.is_active !== false),
    sold: saleItems.filter((l) => saleIds.has(l.sale_id)),
    returned: returnItems.filter((l) => returnIds.has(l.return_id)),
    bought: purchaseItems.filter((l) => purchaseIds.has(l.purchase_id)),
  };
}
