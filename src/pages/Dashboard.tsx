import { productionCostLinesOf, typedCostLinesOf } from "@/lib/production";
import { bookFromRows } from "@/lib/recipe";
import { useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useShop } from "@/contexts/ShopContext";
import { usePermissions } from "@/hooks/usePermissions";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ScanBarcode, Package, Receipt, AlertTriangle, TrendingUp, DollarSign, Users, PackageOpen, Wallet, BarChart3, NotebookPen, Undo2 } from "lucide-react";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { usePageMeta } from "@/hooks/usePageMeta";
import { PageTip } from "@/components/PageTip";
import { useLocalStore } from "@/hooks/useLocalStore";
import { computeTodayMoney } from "@/lib/today-money";
import { TodayMoneyCard } from "@/components/TodayMoneyCard";
import { usePrivacy } from "@/components/security/PrivacyProvider";
import { MASK, RevealButton } from "@/components/security/PrivateGate";
import { PRIVATE_DETAILS } from "@/lib/privacy";
import { computePnl } from "@/lib/pnl";
import { useProductsWithVariants } from "@/hooks/useProductsWithVariants";
import { useState } from "react";
import { rpc } from "@/lib/apiClient";
import { isHandicraft } from "@/lib/handicraft";
import HandicraftDashboard from "@/components/HandicraftDashboard";
import { isHospital } from "@/lib/hospital";
import HospitalDashboard, { type RevealResult } from "@/components/HospitalDashboard";
import type { HospitalDashboard as HospitalStats } from "@/lib/hospital-dashboard";
import type { CraftDashboard } from "@/lib/handicraftTypes";
import { DueChequesCard } from "@/components/DueChequesCard";
import type { ChequeDto } from "@/lib/cheques";
import TodayClock from "@/components/TodayClock";

export default function Dashboard() {
  usePageMeta({ title: "Dashboard — UCU", description: "Real-time overview of your shop sales, top products, low-stock alerts and revenue trends." });
  const { currentShop } = useShop();
  const perms = usePermissions();
  const { t } = useTranslation();
  const formatMoney = useFormatMoney();
  // Private figures (Settings → Security). The terminal works its figures out
  // from its own store, so here hiding them is on screen: ••••••• until a code
  // unlocks that item for this visit to the dashboard.
  const privacy = usePrivacy();
  const hidden = (key: string) => privacy.isLocked(key);
  const masked = (key: string) =>
    hidden(key)
      ? { masked: true, onReveal: () => void privacy.unlock(key, PRIVATE_DETAILS.find((d) => d.key === key)?.label) }
      : {};

  useEffect(() => { document.title = `${t("nav.dashboard")} — UCU`; }, [t]);

  // A handicraft shop has no sales and no stock — its figures come from the
  // server, since none of the register lives in the offline store.
  const craft = isHandicraft(currentShop);
  const [craftStats, setCraftStats] = useState<CraftDashboard | null>(null);
  const [craftError, setCraftError] = useState<string | null>(null);
  useEffect(() => {
    if (!craft || !currentShop) return;
    let cancelled = false;
    rpc<CraftDashboard>("loadCraftDashboardAction")
      .then((d) => { if (!cancelled) { setCraftStats(d); setCraftError(null); } })
      .catch((e) => { if (!cancelled) setCraftError(e instanceof Error ? e.message : "Failed to load"); });
    return () => { cancelled = true; };
  }, [craft, currentShop]);

  // A hospital records a discharge instead of a sale, and none of the case
  // register is kept on this machine — so, like the craft shop above, its
  // figures come from the server.
  const hospital = isHospital(currentShop);
  const [hospitalStats, setHospitalStats] = useState<HospitalStats | null>(null);
  const [hospitalError, setHospitalError] = useState<string | null>(null);
  useEffect(() => {
    if (!hospital || !currentShop) return;
    let cancelled = false;
    rpc<HospitalStats>("loadHospitalDashboardAction")
      .then((d) => { if (!cancelled) { setHospitalStats(d); setHospitalError(null); } })
      .catch((e) => { if (!cancelled) setHospitalError(e instanceof Error ? e.message : "Failed to load"); });
    return () => { cancelled = true; };
  }, [hospital, currentShop]);

  // Cheques falling due within the shop's reminder window. Cheques live on the
  // server, so offline the card simply doesn't show.
  const [dueCheques, setDueCheques] = useState<ChequeDto[]>([]);
  useEffect(() => {
    if (!currentShop?.cheques_enabled || craft || hospital) { setDueCheques([]); return; }
    let cancelled = false;
    rpc<ChequeDto[]>("dueChequesAction")
      .then((d) => { if (!cancelled) setDueCheques(d ?? []); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [currentShop?.id, currentShop?.cheques_enabled, craft]);

  const { data: allSales, loading: salesLoading } = useLocalStore<any>("sales", currentShop?.id);
  const { data: allProducts, loading: productsLoading } = useProductsWithVariants<any>(currentShop?.id);
  // Today's spending, buying and margin. All three come from the offline store
  // so the tiles still read correctly on a till with no connection.
  const { data: allSaleItems } = useLocalStore<any>("sale_items", currentShop?.id);
  const { data: allExpenses } = useLocalStore<any>("expenses", currentShop?.id);
  const { data: allPurchases } = useLocalStore<any>("purchases", currentShop?.id);
  const { data: allPurchaseItems } = useLocalStore<any>("purchase_items", currentShop?.id);
  // Cafe: batches are cost lines, recipes cost made-to-order items (lib/pnl).
  const { data: allProductionRuns } = useLocalStore<any>("production_runs", currentShop?.id);
  const { data: allRecipeLines } = useLocalStore<any>("product_recipe_lines", currentShop?.id);
  // The khata, for the credit tile. Synced locally, so it reads offline too.
  const { data: allDebts } = useLocalStore<any>("debts", currentShop?.id);
  // Today's money by instrument: settlements, tenders and refunds. The
  // account's type decides which column money lands in, so accounts too.
  const { data: allDebtPayments } = useLocalStore<any>("debt_payments", currentShop?.id);
  const { data: allSalePayments } = useLocalStore<any>("sale_payments", currentShop?.id);
  const { data: allReturns } = useLocalStore<any>("sale_returns", currentShop?.id);
  const { data: allReturnItems } = useLocalStore<any>("sale_return_items", currentShop?.id);
  const { data: allAccounts } = useLocalStore<{ id: string; type?: string }>(
    "money_accounts",
    currentShop?.id,
  );

  const loading = salesLoading || productsLoading;

  const safeStats = useMemo(() => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const todaySales = allSales
      .filter((s) => s.created_at && new Date(s.created_at) >= startOfDay)
      .reduce((a: number, s: any) => a + Number(s.total ?? 0), 0);
    const todayCount = allSales.filter((s) => s.created_at && new Date(s.created_at) >= startOfDay).length;
    const activeProducts = allProducts.filter((p: any) => p.is_active !== false);
    // Variant products track stock per variant — alert per low variant, and
    // only use the parent row's stock for simple products.
    const lowStock: { id: string; name: string; stock: number }[] = [];
    for (const p of activeProducts) {
      const variants = (p.product_variants ?? []).filter((v: any) => v.is_active !== false);
      if (variants.length > 0) {
        for (const v of variants) {
          const threshold = Number(v.low_stock_threshold ?? p.low_stock_threshold ?? 5);
          if (Number(v.stock) <= threshold) {
            lowStock.push({ id: v.id, name: `${p.name} — ${v.name}`, stock: Number(v.stock) });
          }
        }
      } else if (Number(p.stock) <= Number(p.low_stock_threshold ?? 5)) {
        lowStock.push({ id: p.id, name: p.name, stock: Number(p.stock) });
      }
    }
    lowStock.sort((a, b) => a.stock - b.stock);

    // expense_date is a plain date, so compare on the day rather than the
    // instant — an instant comparison drops everything dated today.
    const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const todayKey = dayKey(startOfDay);
    const todayExpenses = allExpenses
      .filter((e: any) => String(e.expense_date ?? "").slice(0, 10) === todayKey)
      .reduce((a: number, e: any) => a + Number(e.amount ?? 0), 0);

    const todayPurchases = allPurchases
      .filter((p: any) => p.created_at && new Date(p.created_at) >= startOfDay)
      .reduce((a: number, p: any) => a + Number(p.total ?? 0), 0);

    const todaySaleIds = new Set(
      allSales.filter((s: any) => s.created_at && new Date(s.created_at) >= startOfDay).map((s: any) => s.id),
    );
    // Today's gross profit from lib/pnl — the SAME calculation as the Profit &
    // Loss report and Analytics (net of tax and returns, cost at the average
    // landed cost), so the tile and the report can never disagree.
    const itemsBySale = new Map<string, any[]>();
    for (const si of allSaleItems) {
      if (!todaySaleIds.has(si.sale_id)) continue;
      const arr = itemsBySale.get(si.sale_id) ?? [];
      arr.push(si);
      itemsBySale.set(si.sale_id, arr);
    }
    const todayReturns = allReturns.filter((r: any) => r.created_at && new Date(r.created_at) >= startOfDay);
    const todayReturnIds = new Set(todayReturns.map((r: any) => r.id));
    const itemsByReturn = new Map<string, any[]>();
    for (const ri of allReturnItems) {
      if (!todayReturnIds.has(ri.return_id)) continue;
      const arr = itemsByReturn.get(ri.return_id) ?? [];
      arr.push(ri);
      itemsByReturn.set(ri.return_id, arr);
    }
    const todayPnl = computePnl({
      sales: allSales
        .filter((s: any) => todaySaleIds.has(s.id))
        .map((s: any) => ({ subtotal: s.subtotal, tax: s.tax, total: s.total, items: itemsBySale.get(s.id) ?? [] })),
      returns: todayReturns.map((r: any) => ({ total_refund: r.total_refund, items: itemsByReturn.get(r.id) ?? [] })),
      purchaseItems: [...allPurchaseItems, ...productionCostLinesOf(allProductionRuns), ...typedCostLinesOf(allProducts)],
      recipes: bookFromRows(allProducts, allRecipeLines),
      expenses: 0,
    });

    // Credit given today: billed less what was actually handed over. Clamped
    // at zero — settling an older account on today's bill would otherwise read
    // as negative credit.
    const todayPaid = allSales
      .filter((s: any) => s.created_at && new Date(s.created_at) >= startOfDay)
      .reduce((a: number, s: any) => a + Number(s.amount_paid ?? 0), 0);
    const todayCredit = Math.max(Math.round((todaySales - todayPaid) * 100) / 100, 0);

    // Still owed to the shop across the whole ledger. Clamped per row, not on
    // the sum: one overpaid account would otherwise quietly cancel out what
    // somebody else still owes.
    const totalOwedToMe = allDebts
      .filter((d: any) => d.direction === "owed_to_me")
      .reduce(
        (a: number, d: any) => a + Math.max(Number(d.amount ?? 0) - Number(d.paid_amount ?? 0), 0),
        0,
      );

    // The same pure function the web dashboard runs, over the offline store —
    // so the card reads with no connection and agrees with the web.
    const money = computeTodayMoney({
      since: startOfDay,
      today: todayKey,
      accounts: allAccounts,
      sales: allSales,
      salePayments: allSalePayments.filter((p: any) => todaySaleIds.has(p.sale_id)),
      returns: allReturns,
      debts: allDebts,
      debtPayments: allDebtPayments,
      purchases: allPurchases,
      expenses: allExpenses,
    });

    return {
      money,
      todayReturns: todayReturns.reduce((a: number, r: any) => a + Number(r.total_refund ?? 0), 0),
      todayReturnCount: todayReturns.length,
      todaySales,
      todayCount,
      productCount: activeProducts.length,
      lowStock: lowStock.slice(0, 5),
      todayExpenses,
      todayPurchases,
      todayGrossProfit: todayPnl.grossProfit,
      todayCredit,
      totalOwedToMe,
    };
  }, [allSales, allProducts, allSaleItems, allExpenses, allPurchases, allPurchaseItems, allDebts, allDebtPayments, allAccounts, allSalePayments, allReturns, allReturnItems]);

  const cur = currentShop?.currency ?? "USD";

  if (craft) {
    if (craftError) {
      return (
        <div className="max-w-2xl mx-auto p-12 text-center space-y-2">
          <p className="text-muted-foreground">{craftError}</p>
          <p className="text-sm text-muted-foreground">
            The register needs an internet connection — it isn&apos;t kept on this machine.
          </p>
        </div>
      );
    }
    if (!craftStats) {
      return <div className="p-12 text-center text-muted-foreground">Loading…</div>;
    }
    return <HandicraftDashboard stats={craftStats} />;
  }

  if (hospital) {
    if (hospitalError) {
      return (
        <div className="max-w-2xl mx-auto p-12 text-center space-y-2">
          <p className="text-muted-foreground">{hospitalError}</p>
          <p className="text-sm text-muted-foreground">
            The case register needs an internet connection — it isn&apos;t kept on this machine.
          </p>
        </div>
      );
    }
    if (!hospitalStats) {
      return <div className="p-12 text-center text-muted-foreground">Loading…</div>;
    }
    return (
      <HospitalDashboard
        stats={hospitalStats}
        Link={({ href, ...rest }) => <Link to={href} {...rest} />}
        // ⚠️ Variadic rpc — the token and the key are two arguments, never an
        // array. The server checks the code and re-applies the "Profit & cost"
        // permission, so a correct code opens only what is this person's to
        // hide.
        reveal={(token, key) => rpc<RevealResult>("revealHospitalDashboardAction", token, key)}
      />
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{t("dashboard.welcome")}{currentShop ? ` — ${currentShop.name}` : ""}</h1>
          <p className="text-muted-foreground mt-1">{t("dashboard.growTipBody").split(".")[0]}.</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* The widest screens show the full date in the header instead. */}
          <TodayClock className="2xl:hidden" />
          <Button asChild size="lg" className="bg-gradient-primary hover:opacity-90 text-primary-foreground shadow-glow">
            <Link to="/pos"><ScanBarcode className="size-4 me-2" /> {t("nav.pos")}</Link>
          </Button>
        </div>
      </header>

      <DueChequesCard
        cheques={dueCheques}
        currency={currentShop?.currency ?? "USD"}
        reminderDays={currentShop?.cheque_reminder_days ?? 10}
        renderLink={(children) => <Link to="/cheques">{children}</Link>}
      />

      <PageTip id="dashboard.flow" title="The 4-step flow of UCU">
        Add <b>Products</b> → record <b>Purchases</b> when stock arrives → ring up sales at <b>POS</b> → review <b>Analytics</b>.
        Anything unpaid from a sale is tracked under the <b>Ledger</b>. Tap the <b>?</b> in the top bar to re-open the full guide.
      </PageTip>




      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={DollarSign} label={t("dashboard.todayRevenue")} value={formatMoney(safeStats.todaySales, cur)} tone="primary" {...masked("dashboard.sales")} />
        <StatCard icon={Receipt} label={t("dashboard.todaySales")} value={String(safeStats.todayCount)} tone="accent" {...masked("dashboard.sales")} />
        <StatCard icon={Package} label={t("dashboard.activeProducts")} value={String(safeStats.productCount)} tone="default" />
        <StatCard icon={AlertTriangle} label={t("dashboard.lowStock")} value={String(safeStats.lowStock.length)} tone="warning" />
        {perms.canSeeProfit && (
          <StatCard
            icon={TrendingUp}
            label={t("dashboard.todayGrossProfit", { defaultValue: "Today's gross profit" })}
            value={formatMoney(safeStats.todayGrossProfit, cur)}
            tone={safeStats.todayGrossProfit < 0 && !hidden("dashboard.profit") ? "warning" : "primary"}
            {...masked("dashboard.profit")}
          />
        )}
        {perms.canManagePurchases && (
          <StatCard
            icon={PackageOpen}
            label={t("dashboard.todayPurchases", { defaultValue: "Today's purchases" })}
            value={formatMoney(safeStats.todayPurchases, cur)}
            tone="default"
            {...masked("dashboard.spending")}
          />
        )}
        {perms.canManageExpenses && (
          <StatCard
            icon={Wallet}
            label={t("dashboard.todayExpenses", { defaultValue: "Today's expenses" })}
            value={formatMoney(safeStats.todayExpenses, cur)}
            tone="default"
            {...masked("dashboard.spending")}
          />
        )}
        <StatCard
          icon={Undo2}
          label={t("dashboard.todayReturns", { defaultValue: "Today's returns" })}
          value={formatMoney(safeStats.todayReturns, cur)}
          tone={safeStats.todayReturnCount > 0 && !hidden("dashboard.sales") ? "warning" : "default"}
          hint={hidden("dashboard.sales") ? undefined : `${safeStats.todayReturnCount} return${safeStats.todayReturnCount === 1 ? "" : "s"}`}
          href={perms.can("returns", "view") ? "/returns" : undefined}
          {...masked("dashboard.sales")}
        />
        {/* What went on the khata today rather than into the drawer. The
            running total underneath is the figure the shop actually chases. */}
        <StatCard
          icon={NotebookPen}
          label={t("dashboard.todayCredit", { defaultValue: "Credit given today" })}
          value={formatMoney(safeStats.todayCredit, cur)}
          tone={safeStats.todayCredit > 0 && !hidden("dashboard.sales") ? "warning" : "default"}
          hint={`${hidden("dashboard.money") ? MASK : formatMoney(safeStats.totalOwedToMe, cur)} owed in total`}
          {...masked("dashboard.sales")}
        />
      </div>

      {/* Where today's money came from and went, by how it was paid. The
          purchase and expense rows follow the same permissions as their tiles. */}
      {hidden("dashboard.money") ? (
        <Card className="p-5 shadow-card flex items-center justify-between gap-3">
          <div>
            <div className="font-semibold">Today&apos;s money</div>
            <div className="text-sm text-muted-foreground">{MASK} — private. Enter your code to see it.</div>
          </div>
          <RevealButton onClick={() => void privacy.unlock("dashboard.money", "Today's money")} />
        </Card>
      ) : (
      <TodayMoneyCard
        money={safeStats.money}
        format={(n) => formatMoney(n, cur)}
        visible={(src) =>
          src === "purchases" ? perms.canManagePurchases
            : src === "expenses" ? perms.canManageExpenses
              : true
        }
      />
      )}

      <div className="flex flex-wrap gap-2">
        {perms.canManageExpenses && (
          <Button asChild variant="outline" size="sm"><Link to="/analytics"><BarChart3 className="size-4 me-2" />{t("nav.analytics")}</Link></Button>
        )}
        <Button asChild variant="outline" size="sm"><Link to="/customers"><Users className="size-4 me-2" />{t("nav.customers")}</Link></Button>
        {perms.canManagePurchases && (
          <Button asChild variant="outline" size="sm"><Link to="/purchases"><PackageOpen className="size-4 me-2" />{t("nav.purchases")}</Link></Button>
        )}
        {perms.canManageExpenses && (
          <Button asChild variant="outline" size="sm"><Link to="/expenses"><Wallet className="size-4 me-2" />{t("nav.expenses")}</Link></Button>
        )}
        <Button asChild variant="outline" size="sm"><Link to="/products"><Package className="size-4 me-2" />{t("nav.products")}</Link></Button>
        <Button asChild variant="outline" size="sm"><Link to="/sales"><Receipt className="size-4 me-2" />{t("nav.sales")}</Link></Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-6 shadow-card">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold flex items-center gap-2"><AlertTriangle className="size-4 text-warning" /> {t("dashboard.lowStockAlert")}</h2>
            <Button asChild size="sm" variant="ghost"><Link to="/products">{t("common.view")}</Link></Button>
          </div>
          {loading ? (
            <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
          ) : safeStats.lowStock.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">{t("dashboard.lowStockEmpty")} ✨</div>
          ) : (
            <ul className="space-y-2">
              {safeStats.lowStock.map((p) => (
                <li key={p.id} className="flex items-center justify-between p-3 rounded-lg bg-warning/5 border border-warning/20">
                  <span className="font-medium">{p.name}</span>
                  <span className="text-sm font-mono text-warning font-semibold">{p.stock}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-6 shadow-card bg-gradient-primary text-primary-foreground">
          <h2 className="font-semibold flex items-center gap-2 mb-2"><TrendingUp className="size-4" /> {t("dashboard.growTip")}</h2>
          <p className="text-sm opacity-95 mb-4">{t("dashboard.growTipBody")}</p>
          <Button asChild variant="secondary" size="sm">
            <Link to="/customers">{t("dashboard.addCustomer")}</Link>
          </Button>
        </Card>
      </div>

    </div>
  );
}

function StatCard({ icon: Icon, label, value, tone, hint, href, masked, onReveal }: { icon: any; label: string; value: string; tone: "primary" | "accent" | "warning" | "default"; hint?: string; href?: string; masked?: boolean; onReveal?: () => void }) {
  const tones = {
    primary: "bg-primary/10 text-primary",
    accent: "bg-accent/10 text-accent-foreground",
    warning: "bg-warning/10 text-warning",
    default: "bg-muted text-foreground",
  };
  return (
    <Card className="p-5 shadow-card min-w-0">
      <div className={`size-10 rounded-lg flex items-center justify-center mb-3 ${tones[tone]}`}>
        <Icon className="size-5" />
      </div>
      <div className="text-xs text-muted-foreground uppercase tracking-wider font-medium truncate">{label}</div>
      <div className="flex items-center gap-2 mt-1">
        <div className="text-lg sm:text-2xl font-bold break-words leading-tight">{masked ? MASK : value}</div>
        {masked && onReveal && <RevealButton onClick={onReveal} />}
      </div>
      {hint && (
        <div className="text-[11px] text-muted-foreground mt-0.5 truncate">
          {href ? <Link to={href} className="hover:underline hover:text-foreground">{hint} — view</Link> : hint}
        </div>
      )}
    </Card>
  );
}
