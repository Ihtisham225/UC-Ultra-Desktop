import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, ClipboardPlus, HeartPulse, Plus, Stethoscope, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { usePermissions } from "@/hooks/usePermissions";
import { usePrivacy } from "@/components/security/PrivacyProvider";
import { MASK, RevealButton } from "@/components/security/PrivateGate";
import { PRIVATE_DETAILS } from "@/lib/privacy";
import { hospitalHasTill } from "@/lib/hospital-services";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { dateFormatOf, fmtDate } from "@/lib/date-format";
import type { HospitalDashboard as Stats } from "@/lib/hospital-dashboard";
import type { ScreenLink } from "@/lib/screen-link";

export type RevealResult =
  | { ok: true; fields: Partial<Stats> }
  | { ok: false; error: string };
import TodayClock from "@/components/TodayClock";

/** The error of a failed result. Read loosely: the desktop compiles with
 *  strict off, where TypeScript won't narrow the ok/error union. */
const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

/**
 * The overview a hospital needs: what the cases earned and what was left after
 * everything they consumed. No sales and no till — a hospital records a
 * discharge instead.
 *
 * ⚠️ Every money figure here comes from the same stored case lines the reports
 * read (`computeHospitalPnl`), so a tile and a report cannot disagree.
 *
 * ⚠️⚠️ **What the hospital MAKES is left out of `stats` entirely for someone
 * without "Profit & cost"** (every such field is `number | null` — see
 * lib/hospital-dashboard). This file must then draw nothing in its place: no
 * zero, no dash where a figure would be, and no row at all. The gate is on the
 * server, so hiding is all there is left to do here — but a `?? 0` anywhere
 * below would put "0" on screen and read as a hospital that earned nothing.
 *
 * ⚠️ A figure can be missing for TWO different reasons, and they look nothing
 * alike on screen: not yours to see (above) draws nothing, while one of this
 * person's OWN private items (Settings → Security) draws •••••• beside a Show
 * button. `stats.locked` is what tells them apart — never infer it from a zero.
 *
 * ⚠️ Every money test below is `!= null`, LOOSE on purpose, so a field the
 * server stops sending (undefined) hides itself exactly as a null does. It
 * matters because `formatMoney` coerces — `format(n || 0)` — so a figure that
 * is not there prints a confident "0.00", which on this screen reads as a
 * hospital that earned nothing. A strict `!== null` would let that through.
 *
 * ⚠️ COPIED verbatim to the desktop; each app passes its own `Link` and its own
 * `reveal` (a server action on the web, an rpc call on the terminal).
 */
export default function HospitalDashboard({
  stats: served,
  Link,
  reveal,
}: {
  stats: Stats;
  Link: ScreenLink;
  /** Fetches one private item's real figures, given an unlock token. */
  reveal?: (token: string, key: string) => Promise<RevealResult>;
}) {
  const { currentShop } = useShop();
  const perms = usePermissions();
  const privacy = usePrivacy();
  const formatMoney = useFormatMoney();
  const currency = currentShop?.currency ?? "PKR";

  // What a code has opened on THIS visit. Leaving the page remounts the
  // screen, so it closes again — and the server never sent these numbers.
  const [shown, setShown] = useState<Record<string, Partial<Stats>>>({});
  const stats: Stats = Object.values(shown).reduce<Stats>((acc, part) => ({ ...acc, ...part }), served);
  const hidden = (key: string) => served.locked.includes(key) && !shown[key];
  const open = async (key: string) => {
    if (!reveal) return;
    const token = await privacy.unlock(key, PRIVATE_DETAILS.find((d) => d.key === key)?.label);
    if (!token) return;
    const res = await reveal(token, key).catch(
      (e: unknown) => ({ ok: false as const, error: e instanceof Error ? e.message : "Failed" }),
    );
    if (!res.ok) return toast.error(failure(res));
    setShown((r) => ({ ...r, [key]: res.fields }));
  };
  /** A money figure, or •••••• when it is this person's own to unlock. */
  const money = (value: number, key: string) => (hidden(key) ? MASK : formatMoney(value, currency));
  const showBtn = (key: string) =>
    hidden(key) ? <RevealButton onClick={() => void open(key)} /> : null;
  const pct = (v: number) => `${v.toFixed(1)}%`;
  // Older servers send neither field: a hospital that admits, with no till.
  const admits = stats.admissions !== false;
  const hasTill = stats.till_today_sales != null;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{currentShop?.name ?? "Dashboard"}</h1>
          <p className="text-muted-foreground mt-1">
            {admits ? "What the cases earned, and what was left after everything they used." : "Today at the counter, and this month so far."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TodayClock className="2xl:hidden" />
          <Button variant="outline" asChild>
            <Link href="/patients"><Users className="size-4 mr-2" /> Patients</Link>
          </Button>
          {admits && (
            <Button asChild variant={hasTill ? "outline" : "default"} className={hasTill ? undefined : "bg-gradient-primary text-primary-foreground hover:opacity-90"}>
              <Link href="/discharges"><Plus className="size-4 mr-2" /> New discharge</Link>
            </Button>
          )}
          {hasTill && hospitalHasTill(currentShop) && perms.can("pos", "view") && (
            <Button asChild className="bg-gradient-primary text-primary-foreground hover:opacity-90">
              <Link href="/pos"><Plus className="size-4 mr-2" /> New bill</Link>
            </Button>
          )}
        </div>
      </header>

      {/* ---- the till, when there is one ---- */}
      {hasTill && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="shadow-card p-4 border-primary/40">
            <div className="text-xs text-muted-foreground">Till sales today</div>
            <div className="flex items-center gap-2 mt-1">
              <div className="text-2xl font-bold text-primary">{money(stats.till_today_sales ?? 0, "dashboard.sales")}</div>
              {showBtn("dashboard.sales")}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              {stats.till_today_bills ?? 0} bill{stats.till_today_bills === 1 ? "" : "s"}
              {!admits && ` · ${stats.today_patients} patient${stats.today_patients === 1 ? "" : "s"} registered`}
            </div>
          </Card>
          {stats.till_today_profit != null && (
            <Card className="shadow-card p-4">
              <div className="text-xs text-muted-foreground">Till profit today</div>
              <div className="flex items-center gap-2 mt-1">
                <div className={`text-2xl font-bold ${stats.till_today_profit < 0 ? "text-destructive" : ""}`}>
                  {money(stats.till_today_profit, "dashboard.profit")}
                </div>
                {showBtn("dashboard.profit")}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">after what the goods cost</div>
            </Card>
          )}
          <Card className="shadow-card p-4">
            <div className="text-xs text-muted-foreground">Till sales this month</div>
            <div className="text-2xl font-bold mt-1">{money(stats.till_month_sales ?? 0, "dashboard.sales")}</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">after returns, without tax</div>
          </Card>
          {stats.till_month_profit != null && (
            <Card className="shadow-card p-4">
              <div className="text-xs text-muted-foreground">Till profit this month</div>
              <div className={`text-2xl font-bold mt-1 ${stats.till_month_profit < 0 ? "text-destructive" : ""}`}>
                {money(stats.till_month_profit, "dashboard.profit")}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5">before expenses and salaries</div>
            </Card>
          )}
        </div>
      )}

      {/* ---- today ---- */}
      {(admits || stats.month_cases > 0) && (<>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="shadow-card p-4 border-primary/40">
          <div className="text-xs text-muted-foreground">Discharged today</div>
          <div className="text-2xl font-bold mt-1 text-primary">{stats.today_cases}</div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            {stats.today_patients} patient{stats.today_patients === 1 ? "" : "s"} registered
          </div>
        </Card>
        <Card className="shadow-card p-4">
          <div className="text-xs text-muted-foreground">Procedures earned today</div>
          <div className="flex items-center gap-2 mt-1">
            <div className="text-2xl font-bold">{money(stats.today_procedures, "dashboard.sales")}</div>
            {showBtn("dashboard.sales")}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">before anything paid out</div>
        </Card>
        {stats.today_net != null && (
          <Card className="shadow-card p-4">
            <div className="text-xs text-muted-foreground">Net kept today</div>
            <div className="flex items-center gap-2 mt-1">
              <div className={`text-2xl font-bold ${stats.today_net < 0 ? "text-destructive" : ""}`}>
                {money(stats.today_net, "dashboard.profit")}
              </div>
              {showBtn("dashboard.profit")}
            </div>
            <div className="text-[11px] text-muted-foreground mt-0.5">after goods, tests and charges</div>
          </Card>
        )}
        <Card className="shadow-card p-4">
          <div className="text-xs text-muted-foreground">Patients on the register</div>
          <div className="text-2xl font-bold mt-1">{stats.patients_total}</div>
          <div className="text-[11px] text-muted-foreground mt-0.5">all time</div>
        </Card>
      </div>

      {/* ---- the month ---- */}
      <Card className="shadow-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="font-semibold">{stats.month_label}</h2>
          <Badge variant={(stats.month_net ?? 0) < 0 ? "destructive" : "secondary"}>
            {stats.month_cases} case{stats.month_cases === 1 ? "" : "s"}
            {stats.month_margin != null && (
              <> · {hidden("dashboard.profit") ? MASK : pct(stats.month_margin)} margin</>
            )}
          </Badge>
        </div>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3 text-sm tabular-nums">
          <Row
            label="Procedures earned"
            value={money(stats.month_procedures, "dashboard.sales")}
            strong
            reveal={showBtn("dashboard.sales")}
          />
          {stats.month_consumables != null && (
            <Row
              label="Goods used (at cost)"
              value={hidden("dashboard.profit") ? MASK : `− ${formatMoney(stats.month_consumables, currency)}`}
              muted
            />
          )}
          {stats.month_tests != null && (
            <Row
              label="Tests"
              value={hidden("dashboard.profit") ? MASK : `− ${formatMoney(stats.month_tests, currency)}`}
              muted
            />
          )}
          {stats.month_charges != null && (
            <Row
              label="Charges paid out"
              value={hidden("dashboard.profit") ? MASK : `− ${formatMoney(stats.month_charges, currency)}`}
              muted
            />
          )}
          {stats.month_net != null && (
            <Row
              label="Net from cases"
              value={money(stats.month_net, "dashboard.profit")}
              strong
              danger={stats.month_net < 0}
              reveal={showBtn("dashboard.profit")}
            />
          )}
          {perms.canManagePurchases && (
            <Row
              label="Purchases this month"
              value={money(stats.month_purchases, "dashboard.spending")}
              muted
              reveal={showBtn("dashboard.spending")}
            />
          )}
          {perms.canManageExpenses && (
            <Row
              label="Expenses this month"
              value={money(stats.month_expenses, "dashboard.spending")}
              muted
            />
          )}
        </div>
        {stats.month_net != null && (
          <p className="text-[11px] text-muted-foreground mt-4">
            Net from cases is before the hospital&apos;s own expenses and salaries — Reports → Statement puts
            those below it.
          </p>
        )}
      </Card>
      </>)}

      {/* ---- what needs attention ---- */}
      {(stats.expired_lots > 0 || stats.expiring_lots > 0 || stats.low_stock > 0) && (
        <div className="grid gap-3 sm:grid-cols-3">
          {stats.expired_lots > 0 && (
            <Card className="shadow-card p-4 border-destructive/50">
              <div className="flex items-center gap-2 text-destructive text-xs font-semibold">
                <AlertTriangle className="size-4" /> Expired batches
              </div>
              <div className="text-2xl font-bold mt-1">{stats.expired_lots}</div>
              <Link href="/inventory-health" className="text-xs text-primary hover:underline">
                Inventory health →
              </Link>
            </Card>
          )}
          {stats.expiring_lots > 0 && (
            <Card className="shadow-card p-4">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <HeartPulse className="size-4" /> Expiring soon
              </div>
              <div className="text-2xl font-bold mt-1">{stats.expiring_lots}</div>
              <Link href="/inventory-health" className="text-xs text-primary hover:underline">
                Inventory health →
              </Link>
            </Card>
          )}
          {stats.low_stock > 0 && (
            <Card className="shadow-card p-4">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <AlertTriangle className="size-4" /> Running low
              </div>
              <div className="text-2xl font-bold mt-1">{stats.low_stock}</div>
              <Link href="/products" className="text-xs text-primary hover:underline">
                Products →
              </Link>
            </Card>
          )}
        </div>
      )}

      {(admits || stats.month_cases > 0) && (
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-card p-5">
          <h2 className="font-semibold flex items-center gap-2 mb-3">
            <Stethoscope className="size-4 text-primary" /> Top procedures this month
          </h2>
          {stats.top_procedures.length === 0 ? (
            <p className="text-sm text-muted-foreground">No procedures recorded yet.</p>
          ) : (
            <ul className="space-y-2">
              {stats.top_procedures.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">
                    {p.name}
                    <span className="text-muted-foreground"> · {p.cases}</span>
                  </span>
                  <span className="tabular-nums font-medium">{money(p.earned, "dashboard.sales")}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="shadow-card p-5">
          <h2 className="font-semibold flex items-center gap-2 mb-3">
            <ClipboardPlus className="size-4 text-primary" /> Latest discharges
          </h2>
          {stats.recent.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing discharged this month.</p>
          ) : (
            <ul className="space-y-2">
              {stats.recent.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium">{r.patient_name}</span>
                    <span className="block text-xs text-muted-foreground truncate">
                      {r.number ? `${r.number} · ` : ""}
                      {r.procedure} · {fmtDate(r.discharged_at, dateFormatOf(currentShop?.date_format))}
                    </span>
                  </span>
                  {r.net != null && (
                    <span className={`tabular-nums font-medium ${r.net < 0 ? "text-destructive" : ""}`}>
                      {money(r.net, "dashboard.profit")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Button variant="outline" size="sm" className="mt-3 w-full" asChild>
            <Link href="/discharges">All discharges</Link>
          </Button>
        </Card>
      </div>
      )}
    </div>
  );
}

function Row({
  label, value, strong, muted, danger, reveal,
}: {
  label: string; value: string; strong?: boolean; muted?: boolean; danger?: boolean;
  /** A Show button, when this figure is private and still locked. */
  reveal?: ReactNode;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-3 ${muted ? "text-muted-foreground" : ""} ${
        strong ? "font-semibold" : ""
      } ${danger ? "text-destructive" : ""}`}
    >
      <span>{label}</span>
      <span className="flex items-center gap-1.5">{value}{reveal}</span>
    </div>
  );
}
