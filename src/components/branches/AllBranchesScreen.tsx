
/**
 * All the owner's stores on one page. ⚠️ COPIED verbatim to the desktop (minus "use client").
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DateInput } from "@/components/DateInput";
import { quickRange } from "@/components/DateRangeFilter";
import { formatMoney } from "@/lib/format";
import { branchTotal, type BranchesApi, type BranchFigures, type BranchMoneyKey } from "@/lib/all-branches";

const COLUMNS: { key: BranchMoneyKey; label: string; now?: boolean }[] = [
  { key: "sales", label: "Sales" }, { key: "gross_profit", label: "Gross profit" }, { key: "expenses", label: "Expenses" },
  { key: "to_receive", label: "To receive", now: true }, { key: "to_pay", label: "To pay", now: true }, { key: "money", label: "Cash and bank", now: true }, { key: "stock_value", label: "Stock at cost", now: true },
];
const whole = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

export function AllBranchesScreen({ api }: { api: BranchesApi }) {
  const [range, setRange] = useState({ from: "", to: "" });
  const [rows, setRows] = useState<BranchFigures[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The clock is read after mounting, not while drawing.
  useEffect(() => { setRange(quickRange("today")); }, []);
  const asked = useRef(0);
  useEffect(() => {
    if (!whole(range.from) || !whole(range.to)) return;
    const mine = ++asked.current;
    setBusy(true);
    api.load(new Date(`${range.from}T00:00:00`).toISOString(), new Date(`${range.to}T23:59:59.999`).toISOString(), range.from, range.to)
      .then((r) => { if (mine === asked.current) { setRows(r); setFailed(null); } })
      .catch((e) => { if (mine === asked.current) setFailed(e instanceof Error ? e.message : "Could not load the stores"); })
      .finally(() => { if (mine === asked.current) setBusy(false); });
  }, [api, range]);
  const groups = useMemo(() => {
    const by = new Map<string, BranchFigures[]>();
    for (const r of rows ?? []) by.set(r.currency, [...(by.get(r.currency) ?? []), r]);
    return [...by];
  }, [rows]);
  const cell = (n: number | null, cur: string) => (n === null ? <span title="Locked" className="inline-flex"><Lock className="size-3.5 text-muted-foreground" /><span className="sr-only">Locked</span></span> : formatMoney(n, cur));
  const locked = rows?.some((r) => COLUMNS.some((c) => r[c.key] === null));
  return (
    <div className="p-4 md:p-6 space-y-5">
      <div><h1 className="text-2xl font-bold tracking-tight">All branches</h1><p className="text-sm text-muted-foreground">Every store you own, side by side.</p></div>
      <div className="flex flex-wrap items-center gap-2">
        {([["today", "Today"], ["7d", "7 days"], ["month", "This month"], ["year", "This year"]] as const).map(([k, l]) => { const q = quickRange(k); return <Button key={k} size="sm" variant={q.from === range.from && q.to === range.to ? "default" : "outline"} onClick={() => setRange(q)}>{l}</Button>; })}
        <DateInput className="w-36" aria-label="From" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /><DateInput className="w-36" aria-label="To" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
        {busy && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      </div>
      {failed && <p className="text-sm text-destructive">{failed}</p>}
      {groups.map(([cur, stores]) => {
        const own = stores.filter((s) => !s.own_reports);
        return (
          <Card key={cur} className="shadow-card overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b text-xs text-muted-foreground"><th className="text-start font-medium px-4 py-2">Store</th><th className="text-end font-medium px-3 py-2">Bills</th>{COLUMNS.map((c) => <th key={c.key} className="text-end font-medium px-3 py-2 whitespace-nowrap">{c.label}{c.now ? " (now)" : ""}</th>)}<th className="text-end font-medium px-3 py-2">Low stock</th></tr></thead>
              <tbody className="divide-y tabular-nums">
                {stores.map((s) => (
                  <tr key={s.id}><td className="px-4 py-2.5 font-medium min-w-36"><div>{s.name}</div>{s.is_current ? <span className="text-xs font-normal text-muted-foreground">Open now</span> : <button type="button" className="text-xs text-primary hover:underline" aria-label={`Open ${s.name}`} onClick={() => void api.openStore(s.id)}>Open this store</button>}</td>
                    {s.own_reports ? <td colSpan={COLUMNS.length + 2} className="px-3 text-muted-foreground">Has its own reports. Open the store to see them.</td>
                      : <><td className="px-3 text-end">{s.bills === null ? cell(null, cur) : s.bills}</td>{COLUMNS.map((c) => <td key={c.key} className={`px-3 text-end whitespace-nowrap ${(s[c.key] ?? 0) < 0 ? "text-destructive" : ""}`}>{cell(s[c.key], cur)}</td>)}<td className="px-3 text-end">{s.low_stock}</td></>}</tr>
                ))}
                {own.length > 1 && <tr className="font-semibold bg-muted/40"><td className="px-4 py-2.5">Together</td><td className="px-3 text-end">{own.some((s) => s.bills === null) ? "" : own.reduce((n, s) => n + (s.bills ?? 0), 0)}</td>{COLUMNS.map((c) => <td key={c.key} className="px-3 text-end whitespace-nowrap">{cell(branchTotal(own, c.key), cur)}</td>)}<td className="px-3 text-end">{own.reduce((n, s) => n + s.low_stock, 0)}</td></tr>}
              </tbody>
            </table>
          </Card>
        );
      })}
      {rows && <p className="text-xs text-muted-foreground">Sales are bills less returns in these dates. The columns marked (now) don&apos;t follow the dates.{locked ? " A lock means the figure is private or that store's report is locked; open the store and unlock it there." : ""}</p>}
    </div>
  );
}
