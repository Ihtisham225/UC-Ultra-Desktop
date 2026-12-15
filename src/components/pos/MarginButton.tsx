"use client";

/**
 * The small (i) under "Paying now" at the till: what this bill earns, total
 * less cost. Nothing is worked out or fetched until it's pressed, and it closes
 * on the next click anywhere — the customer is standing on the other side.
 *
 * When the owner asked for a code (Settings → Security) it is asked for EVERY
 * time: the till stays on this page all day, so "unlocked until you leave"
 * would mean unlocked for good.
 *
 * ⚠️ COPIED verbatim to the desktop app (`src/components/pos/`).
 */
import { useState } from "react";
import { Info, Loader2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useStoreLocks } from "@/components/security/StoreLock";
import { cartMargin, type CartCost, type MarginLine } from "@/lib/cart-margin";
import { POS_MARGIN_LOCK } from "@/lib/store-locks";

export function MarginButton({
  lines,
  total,
  tax,
  money,
  loadCost,
}: {
  lines: MarginLine[];
  total: number;
  tax: number;
  money: (n: number) => string;
  /** The web asks the server; the terminal works it out from its own store. */
  loadCost: (lines: MarginLine[], token: string | null) => Promise<CartCost>;
}) {
  const locks = useStoreLocks();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cost, setCost] = useState<CartCost | null>(null);
  const [error, setError] = useState<string | null>(null);

  const show = async () => {
    if (busy) return;
    let token: string | null = null;
    if (locks.needsCode(POS_MARGIN_LOCK)) {
      token = await locks.unlock("the margin", false);
      if (!token) return;
    }
    setCost(null);
    setError(null);
    setBusy(true);
    setOpen(true);
    try {
      setCost(await loadCost(lines, token));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't work out the margin");
    } finally {
      setBusy(false);
    }
  };

  const m = cost ? cartMargin(total, tax, cost.cost) : null;
  const row = (label: string, value: string, className = "") => (
    <div className={`flex justify-between gap-4 ${className}`}><span>{label}</span><span className="tabular-nums">{value}</span></div>
  );

  return (
    <div className="flex justify-end -mt-1">
      <Popover open={open} onOpenChange={(v) => { if (v) void show(); else setOpen(false); }}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={lines.length === 0}
            aria-label="Show margin"
            title="Margin on this bill"
            className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
          >
            <Info className="size-4" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" side="top" className="w-60 p-3 text-sm space-y-1.5">
          {busy && <div className="flex justify-center py-3"><Loader2 className="size-4 animate-spin text-muted-foreground" /></div>}
          {error && <p className="text-destructive">{error}</p>}
          {cost && m && (
            <>
              {row("Total", money(total), "text-muted-foreground")}
              {tax > 0 && row("Tax", `−${money(tax)}`, "text-muted-foreground")}
              {row("Cost", `−${money(cost.cost)}`, "text-muted-foreground")}
              {row("Margin", money(m.margin), `border-t pt-1.5 font-bold ${m.margin < 0 ? "text-destructive" : "text-success"}`)}
              {m.percent !== null && <p className="text-end text-xs text-muted-foreground">{m.percent}% of the sale</p>}
              {cost.uncosted > 0 && (
                <p className="text-xs text-warning">
                  {cost.uncosted} item{cost.uncosted === 1 ? " has" : "s have"} no purchase cost, so the real margin is lower.
                </p>
              )}
            </>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
