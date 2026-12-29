// A hospital's Analytics: what its cases (and its till) earned against what was
// spent, patients in and out, the work done, and the stock behind it.
//
// ⚠️ COPIED to the desktop, minus "use client". Never import next/* here.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, CalendarClock, ClipboardList, Package, Receipt, Stethoscope, TrendingUp, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateInput } from "@/components/DateInput";
import { useShop } from "@/contexts/ShopContext";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { ANALYTICS_PRESETS, analyticsWindow, daysIn, matchingPreset, presetRange, type AnalyticsPreset } from "@/lib/analytics-window";
import { fmtDate } from "@/lib/date-format";
import { startRange } from "@/lib/default-range";
import { formatQty } from "@/lib/format";
import { hospitalSeries, type HospitalAnalytics, type HospitalAnalyticsApi } from "@/lib/hospital-analytics";
import { hospitalHasTill } from "@/lib/hospital-services";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TOOLTIP = { background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8 };
const AXIS = { stroke: "hsl(var(--muted-foreground))", fontSize: 11 };

export interface SharedRange {
  range: { from: string; to: string };
  setRange: React.Dispatch<React.SetStateAction<{ from: string; to: string }>>;
}

export function HospitalAnalyticsScreen({ api, till }: {
  api: HospitalAnalyticsApi;
  /** The Analytics every shop gets, for what this hospital rings up. Keeps the same dates. */
  till: (shared: SharedRange) => ReactNode;
}) {
  const { currentShop } = useShop();
  const formatMoney = useFormatMoney();
  const money = (v: number) => formatMoney(v, currentShop?.currency ?? "PKR");
  // Dates read after mount, or the server and the browser render different ones.
  const [range, setRange] = useState({ from: "", to: "" });
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read the clock after mount, see above
  useEffect(() => { setRange(startRange(presetRange("30d"))); }, []);
  const [firstDay, setFirstDay] = useState<string | null>(null);
  const [view, setView] = useState<"hospital" | "till">("hospital");
  const [data, setData] = useState<{ from: string; to: string; figures: HospitalAnalytics } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { from, to } = range;

  useEffect(() => {
    if (!currentShop || view !== "hospital" || !DAY.test(from) || !DAY.test(to)) return;
    let stale = false;
    const w = analyticsWindow(from, to);
    (async () => {
      setLoading(true);
      try {
        // The last instant OF the last day: the same window Reports asks for.
        const figures = await api.load(w.from, w.to, w.fromIso, new Date(Date.parse(w.toIso) - 1).toISOString());
        // A quicker click on another range may have answered first.
        if (stale) return;
        setData({ from: w.from, to: w.to, figures });
        setError(null);
      } catch (e) {
        if (stale) return;
        // Never leave another range's figures under these dates.
        setData(null);
        setError(e instanceof Error ? e.message : "Could not load Analytics");
      }
      setLoading(false);
    })();
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `api` is a constant in both apps
  }, [currentShop?.id, from, to, view]);

  const pickPreset = async (p: AnalyticsPreset) => {
    if (p !== "all") return setRange(presetRange(p));
    try {
      const d = await api.firstDay();
      setFirstDay(d);
      setRange(presetRange("all", new Date(), d));
    } catch {
      toast.error("Couldn't find the oldest record");
    }
  };

  const series = useMemo(() => (data ? hospitalSeries(data.figures.daily, data.from, data.to) : []), [data]);

  if (!currentShop) return null;
  const d = data?.figures;
  const hasTill = hospitalHasTill(currentShop) || !!d?.till;
  const views = hasTill && (
    <div className="flex gap-1 p-1 bg-muted rounded-lg w-fit" role="group" aria-label="What to show">
      {([["hospital", "Whole hospital"], ["till", "Till"]] as const).map(([v, label]) => (
        <Button key={v} size="sm" variant={view === v ? "default" : "ghost"} aria-pressed={view === v} onClick={() => setView(v)}>{label}</Button>
      ))}
    </div>
  );
  if (view === "till") return <div className="max-w-7xl mx-auto space-y-4">{views}{till({ range, setRange })}</div>;

  const active = from ? matchingPreset(from, to, new Date(), firstDay) : null;
  const earned = d ? d.procedures_earned + (d.till?.sales ?? 0) : 0;
  const spent = d?.overheads ? d.overheads.expenses + d.overheads.salaries : 0;
  // One point draws no line.
  const dot = series.length === 1;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {views}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Analytics</h1>
          <p className="text-muted-foreground mt-1">Earnings, patients, procedures, spending and stock.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 p-1 bg-muted rounded-lg">
            {ANALYTICS_PRESETS.map((p) => (
              <Button key={p.value} size="sm" variant={active === p.value ? "default" : "ghost"} onClick={() => void pickPreset(p.value)}>{p.label}</Button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <DateInput aria-label="From" className="h-9 w-36" value={from} onChange={(e) => { const v = e.target.value; if (DAY.test(v)) setRange((r) => ({ ...r, from: v })); }} />
            <span className="text-xs text-muted-foreground">to</span>
            <DateInput aria-label="To" className="h-9 w-36" value={to} onChange={(e) => { const v = e.target.value; if (DAY.test(v)) setRange((r) => ({ ...r, to: v })); }} />
          </div>
        </div>
      </header>

      {!d ? (
        <div className="p-12 text-center text-muted-foreground">{error ?? "Loading…"}</div>
      ) : (
        <>
          <p className="-mt-3 text-xs text-muted-foreground">
            Showing {data.from === data.to ? fmtDate(data.from) : `${fmtDate(data.from)} – ${fmtDate(data.to)} · ${daysIn(data.from, data.to)} days`}
            {loading && <span className="ms-2 animate-pulse">Updating…</span>}
          </p>

          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(170px,1fr))]">
            <Tile icon={TrendingUp} label="Earned" value={money(earned)}
              sub={d.till ? `${money(d.procedures_earned)} from cases, ${money(d.till.sales)} at the till` : "procedure fees"} />
            {d.overheads && (
              <Tile icon={Receipt} label="Expenses & salaries" value={money(spent)}
                sub={d.overheads.salaries > 0 ? `${money(d.overheads.salaries)} of it salaries` : undefined} />
            )}
            {d.net_profit !== null && <Tile icon={Wallet} label="Net profit" value={money(d.net_profit)} sub="same as Reports → Statement" bad={d.net_profit < 0} />}
            <Tile icon={ClipboardList} label="Discharges" value={String(d.cases)} sub={d.till ? `${d.till.bills} bill${d.till.bills === 1 ? "" : "s"} at the till` : undefined} />
            <Tile icon={Users} label="New patients" value={String(d.new_patients)} sub="registered" />
          </div>

          {d.net_profit !== null && d.case_costs && d.overheads && (
            <details className="rounded-xl border bg-card p-4 text-sm shadow-card">
              <summary className="cursor-pointer font-medium">
                How is net profit worked out?
                {d.uncosted_lines > 0 && <span className="ms-2 text-xs font-normal text-warning">Some costs are missing</span>}
              </summary>
              <div className="mt-3 max-w-xl space-y-1 tabular-nums">
                <Sum label="Procedure fees" value={money(d.procedures_earned)} />
                <Sum label="Goods used on the cases, at cost" value={`− ${money(d.case_costs.consumables)}`} />
                <Sum label="Tests" value={`− ${money(d.case_costs.tests)}`} />
                <Sum label="Doctor, staff and other charges" value={`− ${money(d.case_costs.charges)}`} />
                <Sum label="Left from the cases" value={money(d.case_costs.net)} total />
                {d.till?.profit != null && <Sum label="Profit at the till" value={`+ ${money(d.till.profit)}`} />}
                <Sum label="Expenses" value={`− ${money(d.overheads.expenses)}`} />
                <Sum label="Salaries paid" value={`− ${money(d.overheads.salaries)}`} />
                {d.overheads.depreciation > 0 && <Sum label="Depreciation" value={`− ${money(d.overheads.depreciation)}`} />}
                {d.overheads.asset_gain !== 0 && (
                  <Sum label={d.overheads.asset_gain > 0 ? "Gain on equipment sold" : "Loss on equipment"} value={`${d.overheads.asset_gain > 0 ? "+" : "−"} ${money(Math.abs(d.overheads.asset_gain))}`} />
                )}
                <Sum label="Net profit" value={money(d.net_profit)} total />
                {d.uncosted_lines > 0 && (
                  <p className="pt-2 text-xs text-muted-foreground">
                    {d.uncosted_lines} line{d.uncosted_lines === 1 ? "" : "s"} had no cost behind them, so those goods count as free and the profit reads high.
                  </p>
                )}
              </div>
            </details>
          )}

          <Panel title={d.overheads ? "Earnings against expenses" : "Earnings"}>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series}>
                  <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" {...AXIS} />
                  <YAxis {...AXIS} />
                  <Tooltip contentStyle={TOOLTIP} formatter={(v) => money(Number(v))} />
                  <Legend />
                  <Line type="linear" dataKey="earned" name="Earned" stroke="hsl(var(--primary))" strokeWidth={2} dot={dot} />
                  {d.case_costs && <Line type="linear" dataKey="kept" name="Left after case and goods costs" stroke="hsl(var(--foreground))" strokeWidth={2} strokeDasharray="5 4" dot={dot} />}
                  {d.overheads && <Line type="linear" dataKey="spent" name="Expenses & salaries" stroke="hsl(var(--destructive))" strokeWidth={2} dot={dot} />}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel title="New patients and discharges">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series} barGap={2}>
                  <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" {...AXIS} />
                  <YAxis allowDecimals={false} {...AXIS} />
                  <Tooltip contentStyle={TOOLTIP} cursor={{ fill: "hsl(var(--muted))" }} />
                  <Legend />
                  <Bar dataKey="patients" name="New patients" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={24} />
                  <Bar dataKey="discharges" name="Discharges" fill="hsl(var(--warning))" radius={[4, 4, 0, 0]} maxBarSize={24} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Top procedures" icon={Stethoscope}>
              <Bars empty="No procedures in this period." rows={d.top_procedures.map((r) => ({
                id: r.id, name: r.name, size: r.quantity, value: `${formatQty(r.quantity)}×`, sub: r.amount === null ? undefined : money(r.amount),
              }))} />
            </Panel>
            <Panel title={d.case_costs ? "Top consumables, by cost" : "Top consumables"} icon={Package}>
              <Bars empty="Nothing used in this period." rows={d.top_consumables.map((r) => ({
                id: r.id, name: r.name, size: r.amount ?? r.quantity,
                value: r.amount === null ? formatQty(r.quantity) : money(r.amount), sub: r.amount === null ? undefined : `${formatQty(r.quantity)} used`,
              }))} />
            </Panel>
            {d.expenses_by_category && (
              <Panel title="Expenses by category" icon={Receipt}>
                <Bars empty="No expenses in this period." rows={d.expenses_by_category.map((c) => ({ id: c.name, name: c.name, size: c.total, value: money(c.total) }))} />
              </Panel>
            )}
            <Panel title="Stock now" icon={Package}>
              <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr))]">
                {d.stock.value !== null && <Tile icon={Package} label="Stock value" value={money(d.stock.value)} sub="what is on the shelf, at cost" />}
                <Tile icon={CalendarClock} label="Near expiry" value={batches(d.stock.near_expiry)} sub={`within ${d.stock.expiry_days} days`} />
                <Tile icon={AlertTriangle} label="Expired" value={d.stock.expired_value !== null ? money(d.stock.expired_value) : batches(d.stock.expired)}
                  sub={d.stock.expired_value !== null ? `${batches(d.stock.expired)} still in stock` : "still in stock"} bad={d.stock.expired > 0} />
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

const batches = (n: number) => `${n} batch${n === 1 ? "" : "es"}`;

type Icon = React.ComponentType<{ className?: string }>;

function Tile({ icon: Icon, label, value, sub, bad }: { icon: Icon; label: string; value: string; sub?: string; bad?: boolean }) {
  return (
    <Card className="shadow-card p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="size-4 shrink-0" />{label}</div>
      <div className={`text-xl font-bold mt-1 tabular-nums ${bad ? "text-destructive" : ""}`}>{value}</div>
      {sub && <div className="text-[11px] text-muted-foreground mt-0.5">{sub}</div>}
    </Card>
  );
}

function Panel({ title, icon: Icon, children }: { title: string; icon?: Icon; children: ReactNode }) {
  return (
    <Card className="shadow-card p-5">
      <h3 className="font-semibold mb-4 flex items-center gap-2">{Icon && <Icon className="size-4 text-muted-foreground" />}{title}</h3>
      {children}
    </Card>
  );
}

function Sum({ label, value, total }: { label: string; value: string; total?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${total ? "border-t pt-1 font-semibold" : "text-muted-foreground"}`}>
      <span>{label}</span><span>{value}</span>
    </div>
  );
}

/** Longest first, each with its figure written out. */
function Bars({ rows, empty }: { rows: { id: string; name: string; size: number; value: string; sub?: string }[]; empty: string }) {
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.size), 0);
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.id}>
          <div className="flex justify-between gap-3 text-sm">
            <span className="min-w-0 break-words">{r.name}</span>
            <span className="shrink-0 text-end font-semibold tabular-nums">
              {r.value}{r.sub && <span className="ms-2 text-xs font-normal text-muted-foreground">{r.sub}</span>}
            </span>
          </div>
          <div className="mt-1 h-2 rounded bg-muted">
            <div className="h-full rounded bg-primary" style={{ width: `${max > 0 ? Math.max(0, (r.size / max) * 100) : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
