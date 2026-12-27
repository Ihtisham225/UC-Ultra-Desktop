import type { OrderTypeSetting } from "@/lib/order-types";

/**
 * A cloth shop's tills, at the top of the POS (lib/cloth). Hidden with only one.
 *
 * ⚠️ COPIED to the desktop (minus "use client") — change both.
 */
export function TillTabs({ tills, value, onChange }: { tills: OrderTypeSetting[]; value: string | null; onChange: (key: string) => void }) {
  if (tills.length < 2) return null;
  return (
    <div className="mb-3 grid auto-cols-fr grid-flow-col gap-1 rounded-xl border bg-muted/40 p-1" role="tablist" aria-label="Till">
      {tills.map((t) => (
        <button key={t.key} type="button" role="tab" aria-selected={value === t.key} onClick={() => { if (value !== t.key) onChange(t.key); }}
          className={`truncate rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${value === t.key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
