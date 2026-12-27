import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  metersOf, typeWholesale, wholesaleWarning, blankWholesale,
  type ClothKind, type ClothSettings, type WholesaleDraft,
} from "@/lib/cloth";

export interface ClothFieldsLine {
  key: string;
  product_name: string;
  cloth?: ClothKind;
  piece?: WholesaleDraft;
  quantity: number;
  returned?: number;
  unit_price: number;
  unit_factor: number;
  stock: number;
}

/**
 * The boxes of one cloth line on the till (lib/cloth).
 *
 * Wholesale: taan → detail → metres → price per metre. Retail: suits → metres
 * in one → price of one suit, with no price per metre anywhere. Enter walks the
 * boxes, then goes back to the search; metres the detail already filled are
 * stepped over.
 *
 * ⚠️ COPIED to the desktop (minus "use client") — change both.
 */
export function ClothLineFields({ line, settings, allowNegative, onChange, onDone, onRemove }: {
  line: ClothFieldsLine;
  settings: ClothSettings;
  allowNegative: boolean;
  /** Merged into the cart line. Typing a price or a quantity drops a typed amount. */
  onChange: (patch: { quantity?: number; unit_price?: number; unit_factor?: number; piece?: WholesaleDraft; price_fixed?: boolean; amount?: undefined; returned?: number }) => void;
  /** Enter on the last box. */
  onDone: () => void;
  onRemove: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  // In-flight text of the number boxes, so "4." isn't rewritten as "4".
  const [draft, setDraft] = useState<Record<string, string>>({});
  const show = (id: string, value: number) => draft[id] ?? String(Math.round(value * 100) / 100);
  const type = (id: string, text: string, apply: (n: number) => void, min = 0) => {
    setDraft((d) => ({ ...d, [id]: text }));
    const n = parseFloat(text);
    if (Number.isFinite(n) && n >= min) apply(n);
  };
  const leave = (id: string) => setDraft((d) => { const n = { ...d }; delete n[id]; return n; });

  const enter = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const all = Array.from(box.current?.querySelectorAll<HTMLInputElement>("[data-cloth-box]") ?? []);
    const next = all.slice(all.indexOf(e.currentTarget) + 1).find((el) => el.dataset.clothSkip !== "true");
    if (next) next.focus(); else onDone();
  };
  const common = (id: string) => ({
    "data-cloth-box": id,
    onKeyDown: enter,
    onFocus: (e: { currentTarget: HTMLInputElement }) => e.currentTarget.select(),
    className: "h-8 px-2 text-sm tabular-nums",
  });

  const over = !allowNegative && (line.quantity - (line.returned ?? 0)) * line.unit_factor > line.stock + 0.005;
  const inStock = Math.round(Math.max(0, line.stock) * 100) / 100;
  const price = (
    <Box label={line.cloth === "wholesale" ? "Price / metre" : `Price of 1 ${settings.suit_label.toLowerCase()}`} className="w-24">
      <Input {...common("price")} type="number" step="0.01" min="0" inputMode="decimal"
        data-pos-price={line.key} aria-label={`Price of ${line.product_name}`}
        value={show("price", line.unit_price)}
        onChange={(e) => type("price", e.target.value, (n) => onChange({ unit_price: n, price_fixed: true, amount: undefined }))}
        onBlur={() => leave("price")} />
    </Box>
  );
  const remove = (
    <Button size="icon" variant="ghost" className="size-8 self-end" onClick={onRemove} aria-label={`Remove ${line.product_name}`}><X className="size-3.5" /></Button>
  );

  if (line.cloth === "wholesale") {
    const d = line.piece ?? blankWholesale;
    const set = (field: "pieces" | "detail" | "meters", text: string) => {
      const piece = typeWholesale(d, field, text);
      onChange({ piece, quantity: metersOf(piece), amount: undefined });
    };
    const warning = wholesaleWarning(d, settings);
    return (
      <div className="mt-2 space-y-1">
        <div ref={box} className="flex flex-wrap items-end gap-1.5">
          <Box label={settings.piece_label} className="w-16">
            <Input {...common("pieces")} type="number" step="any" min="0" inputMode="decimal" data-pos-qty={line.key}
              aria-label={`${settings.piece_label} of ${line.product_name}`} value={d.pieces} onChange={(e) => set("pieces", e.target.value)} />
          </Box>
          {settings.ask_detail && (
            <Box label="Detail" className="min-w-[6.5rem] flex-1">
              <Input {...common("detail")} maxLength={200} placeholder="15x20" autoComplete="off"
                aria-label={`Detail of ${line.product_name}`} value={d.detail} onChange={(e) => set("detail", e.target.value)} />
            </Box>
          )}
          <Box label="Metres" className="w-20">
            <Input {...common("meters")} type="number" step="any" min="0" inputMode="decimal"
              data-cloth-skip={d.meters_auto && d.meters !== "" ? "true" : undefined}
              aria-label={`Metres of ${line.product_name}`} value={d.meters} onChange={(e) => set("meters", e.target.value)} />
          </Box>
          {price}
          {remove}
        </div>
        {warning && <p className="text-[11px] text-amber-600">{warning}. Check before charging.</p>}
        {over && <p className="text-[11px] text-destructive">Only {inStock} metres in stock.</p>}
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-1">
      <div ref={box} className="flex flex-wrap items-end gap-1.5">
        <Box label={settings.suit_label} className="w-16">
          <Input {...common("suits")} type="number" step="any" min="0" inputMode="decimal" data-pos-qty={line.key}
            aria-label={`Quantity of ${line.product_name}`} value={show("suits", line.quantity)}
            onChange={(e) => type("suits", e.target.value, (n) => {
              if (n > 0) onChange({ quantity: n, amount: undefined, ...(line.returned ? { returned: Math.min(line.returned, n) } : {}) });
            })}
            onBlur={() => leave("suits")} />
        </Box>
        {settings.show_suit_meters && (
          <Box label="Metres in 1" className="w-20">
            <Input {...common("suit-meters")} type="number" step="any" min="0" inputMode="decimal"
              aria-label={`Metres in one ${line.product_name}`} value={show("m", line.unit_factor)}
              onChange={(e) => type("m", e.target.value, (n) => { if (n > 0) onChange({ unit_factor: Math.round(n * 100) / 100, amount: undefined }); })}
              onBlur={() => leave("m")} />
          </Box>
        )}
        {price}
        <span className="ms-auto" />
        {remove}
      </div>
      {over && <p className="text-[11px] text-destructive">Only {inStock} metres in stock.</p>}
    </div>
  );
}

function Box({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-0.5 block truncate text-[10px] text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
