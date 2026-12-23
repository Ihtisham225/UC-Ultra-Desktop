import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle, ClipboardPlus, HeartPulse, Plus, Stethoscope, Users } from "lucide-react";
import { useShop } from "@/contexts/ShopContext";
import { usePermissions } from "@/hooks/usePermissions";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { dateFormatOf, fmtDate } from "@/lib/date-format";
import type { HospitalDashboard as Stats } from "@/lib/hospital-dashboard";
import type { ScreenLink } from "@/lib/screen-link";
import TodayClock from "@/components/TodayClock";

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
 * ⚠️ COPIED verbatim to the desktop; each app passes its own `Link`.
 */
export default function HospitalDashboard({ stats, Link }: { stats: Stats; Link: ScreenLink }) {
  const { currentShop } = useShop();
  const perms = usePermissions();
  const formatMoney = useFormatMoney();
  const currency = currentShop?.currency ?? "PKR";
  const pct = (v: number) => `${v.toFixed(1)}%`;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{currentShop?.name ?? "Dashboard"}</h1>
          <p className="text-muted-foreground mt-1">
            What the cases earned, and what was left after everything they used.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TodayClock className="2xl:hidden" />
          <Button variant="outline" asChild>
            <Link href="/patients"><Users className="size-4 mr-2" /> Patients</Link>
          </Button>
          <Button asChild className="bg-gradient-primary text-primary-foreground hover:opacity-90">
            <Link href="/discharges"><Plus className="size-4 mr-2" /> New discharge</Link>
          </Button>
        </div>
      </header>

      {/* ---- today ---- */}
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
          <div className="text-2xl font-bold mt-1">{formatMoney(stats.today_procedures, currency)}</div>
          <div className="text-[11px] text-muted-foreground mt-0.5">before anything paid out</div>
        </Card>
        {stats.today_net !== null && (
          <Card className="shadow-card p-4">
            <div className="text-xs text-muted-foreground">Net kept today</div>
            <div className={`text-2xl font-bold mt-1 ${stats.today_net < 0 ? "text-destructive" : ""}`}>
              {formatMoney(stats.today_net, currency)}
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
            {stats.month_margin !== null && <> · {pct(stats.month_margin)} margin</>}
          </Badge>
        </div>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3 text-sm tabular-nums">
          <Row label="Procedures earned" value={formatMoney(stats.month_procedures, currency)} strong />
          {stats.month_consumables !== null && (
            <Row label="Goods used (at cost)" value={`− ${formatMoney(stats.month_consumables, currency)}`} muted />
          )}
          {stats.month_tests !== null && (
            <Row label="Tests" value={`− ${formatMoney(stats.month_tests, currency)}`} muted />
          )}
          {stats.month_charges !== null && (
            <Row label="Charges paid out" value={`− ${formatMoney(stats.month_charges, currency)}`} muted />
          )}
          {stats.month_net !== null && (
            <Row
              label="Net from cases"
              value={formatMoney(stats.month_net, currency)}
              strong
              danger={stats.month_net < 0}
            />
          )}
          {perms.canManagePurchases && (
            <Row label="Purchases this month" value={formatMoney(stats.month_purchases, currency)} muted />
          )}
          {perms.canManageExpenses && (
            <Row label="Expenses this month" value={formatMoney(stats.month_expenses, currency)} muted />
          )}
        </div>
        {stats.month_net !== null && (
          <p className="text-[11px] text-muted-foreground mt-4">
            Net from cases is before the hospital&apos;s own expenses and salaries — Reports → Statement puts
            those below it.
          </p>
        )}
      </Card>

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
                  <span className="tabular-nums font-medium">{formatMoney(p.earned, currency)}</span>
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
                  {r.net !== null && (
                    <span className={`tabular-nums font-medium ${r.net < 0 ? "text-destructive" : ""}`}>
                      {formatMoney(r.net, currency)}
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
    </div>
  );
}

function Row({
  label, value, strong, muted, danger,
}: { label: string; value: string; strong?: boolean; muted?: boolean; danger?: boolean }) {
  return (
    <div
      className={`flex items-baseline justify-between gap-3 ${muted ? "text-muted-foreground" : ""} ${
        strong ? "font-semibold" : ""
      } ${danger ? "text-destructive" : ""}`}
    >
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}
