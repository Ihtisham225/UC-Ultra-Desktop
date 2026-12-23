import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { commissionLabel, commissionOn, commissionTerms, type CommissionTerms, type CommissionType } from "@/lib/commission";
import { formatMoney } from "@/lib/format";
import type { SalesmanOption } from "@/lib/payroll";

/**
 * Who a bill is credited to — a payroll employee ticked "Salesman". Shown only
 * by stores that switched salesmen on (Settings → Shop).
 *
 * ⚠️ COPIED verbatim to the desktop. The list comes through an injected loader
 * (server action on the web; on the terminal a cached list, so it works offline).
 */
let loader: (() => Promise<SalesmanOption[]>) | null = null;
export function setSalesmenLoader(fn: () => Promise<SalesmanOption[]>) {
  loader = fn;
}

export function useSalesmen(enabled: boolean, shopId?: string | null): SalesmanOption[] {
  const [list, setList] = useState<SalesmanOption[]>([]);
  useEffect(() => {
    if (!enabled || !loader) return;
    let live = true;
    loader().then((l) => { if (live) setList(l); }).catch(() => {});
    return () => { live = false; };
  }, [enabled, shopId]);
  return enabled ? list : [];
}

const NONE = "__none__";

/** What the bill pays its salesman, and the box to change it for this bill only. */
export interface BillCommission {
  /** The bill after discount, without tax. */
  base: number;
  currency: string;
  /** Typed for this bill; undefined = the usual terms apply. */
  value: CommissionTerms | undefined;
  onChange: (t: CommissionTerms | undefined) => void;
  /** The terms already on a saved bill, in place of the salesman's own. */
  saved?: CommissionTerms | null;
}

const same = (a: CommissionTerms, b: CommissionTerms) => a.commission_type === b.commission_type && a.commission_rate === b.commission_rate;

function CommissionBox({ usual, bill, onEnter }: { usual: CommissionTerms; bill: BillCommission; onEnter?: () => void }) {
  const { base, currency, value, onChange, saved } = bill;
  const shown = value ?? usual;
  /** The text while typing: a half-typed "2." or an empty box is normal. */
  const [draft, setDraft] = useState<string | null>(null);
  const [lastUnit, setLastUnit] = useState<CommissionType | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const unit = shown.commission_type ?? lastUnit ?? usual.commission_type ?? "percent";
  const money = (v: number) => formatMoney(v, currency);

  const put = (u: CommissionType, rate: number) => {
    const t = commissionTerms(u, rate);
    onChange(same(t, usual) ? undefined : t);
  };
  const type = (text: string) => {
    if (!/^\d*\.?\d*$/.test(text)) return;
    setDraft(text);
    // Emptied = back to the usual. A typed 0 = no commission on this bill.
    if (!text.trim() || text === ".") onChange(undefined);
    else put(unit, Number(text));
  };
  const flip = () => {
    const next = unit === "percent" ? "fixed" : "percent";
    setLastUnit(next);
    setDraft(null);
    if (shown.commission_rate > 0) put(next, shown.commission_rate);
    requestAnimationFrame(() => inputRef.current?.select());
  };

  return (
    <div className="rounded-lg border bg-muted/30 px-3 py-2 space-y-1">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Commission</span>
        <Input
          ref={inputRef}
          aria-label="Commission on this bill"
          inputMode="decimal"
          className="h-8 w-20 text-right"
          value={draft ?? String(shown.commission_rate)}
          onFocus={(e) => e.target.select()}
          onChange={(e) => type(e.target.value)}
          onBlur={() => setDraft(null)}
          onKeyDown={onEnter ? (e) => {
            if (e.key !== "Enter" || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            onEnter();
          } : undefined}
        />
        <Button
          type="button" variant="outline" size="sm" className="h-8 px-2 text-xs" data-enter-skip
          title="Switch between a percentage and a fixed amount"
          aria-label={unit === "percent" ? "Percentage of the bill. Switch to a fixed amount" : "Fixed amount. Switch to a percentage"}
          onClick={flip}
        >
          {unit === "percent" ? "%" : currency}
        </Button>
        <span className="ms-auto whitespace-nowrap font-semibold tabular-nums">{money(commissionOn(base, shown))}</span>
      </div>
      {value && (
        <p className="text-xs text-muted-foreground">
          Changed for this bill only. {saved ? "Was" : "Usual"}: {commissionLabel(usual, money) || "none"}.{" "}
          <button type="button" data-enter-skip className="underline underline-offset-2 hover:text-foreground" onClick={() => { setDraft(null); setLastUnit(null); onChange(undefined); }}>
            Undo
          </button>
        </p>
      )}
    </div>
  );
}

export function SalesmanPicker({
  value, onChange, options, current, step, onAdvance, triggerClassName, labelClassName, commission,
}: {
  value: string | null;
  onChange: (id: string | null) => void;
  /** The list, when the screen already loaded it (useSalesmen). */
  options?: SalesmanOption[];
  /** Already on the record: stays pickable after they are archived. */
  current?: { id: string; name: string } | null;
  /** Place in the till's Enter chain (lib/checkout-keys), and how to move on. */
  step?: number;
  onAdvance?: () => void;
  triggerClassName?: string;
  labelClassName?: string;
  /** Show (and allow changing) what this bill pays them. */
  commission?: BillCommission;
}) {
  const loaded = useSalesmen(!options);
  const list = options ?? loaded;
  const rows = current && !list.some((s) => s.id === current.id) ? [{ ...current, user_id: null, commission_type: null, commission_rate: 0 }, ...list] : list;
  /** A choice was made from the open list — advance when it finishes closing. */
  const pickedRef = useRef(false);
  const chosen = value ? rows.find((r) => r.id === value) : undefined;

  return (
    <div className="space-y-1">
      <Label className={labelClassName}>Salesman</Label>
      <Select
        value={value && rows.some((r) => r.id === value) ? value : NONE}
        onValueChange={(v) => { pickedRef.current = true; onChange(v === NONE ? null : v); }}
      >
        <SelectTrigger
          aria-label="Salesman"
          className={triggerClassName}
          data-checkout-step={step}
          onKeyDown={onAdvance ? (e) => {
            // Enter on the closed box keeps who is shown; arrows or Space open it.
            if (e.key !== "Enter" || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            onAdvance();
          } : undefined}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          // Enter on the one already chosen fires no onValueChange — count the key.
          onKeyDown={(e) => { if (e.key === "Enter") pickedRef.current = true; }}
          onCloseAutoFocus={(e) => {
            if (!onAdvance || !pickedRef.current) return;
            pickedRef.current = false;
            e.preventDefault();
            onAdvance();
          }}
        >
          <SelectItem value={NONE}>{rows.length ? "No salesman" : "None yet. Tick “Salesman” on an employee in Payroll"}</SelectItem>
          {rows.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
        </SelectContent>
      </Select>
      {commission && chosen && (
        <CommissionBox
          key={chosen.id}
          usual={commission.saved ?? commissionTerms(chosen.commission_type, chosen.commission_rate)}
          bill={commission}
          onEnter={onAdvance}
        />
      )}
    </div>
  );
}
