import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMoney } from "@/lib/format";
import { clothSettingsOf, exactSuitPrice, sellsSuits, suitMetersOf, suitPercentOf, suitPriceOf, suitPricingOf, suitsOnly } from "@/lib/cloth";

type Prices = { price?: number; suit_price?: number | null; suit_meters?: number | null; suit_pricing?: string | null; suit_percent?: number | null };

/**
 * A cloth shop's product prices: by the metre for the wholesale till, by the
 * suit for the retail one. The suit price is typed (Manual) or worked out from
 * the metre price, a % and the metres (Automatic). A shop with only the retail
 * till sees a metre price only when the suit's is worked out from it.
 *
 * ⚠️ COPIED to the desktop (minus "use client") — change both.
 */
export function ClothPriceFields({ shop, value, onChange, hideMeterPrice = false }: {
  shop: { store_type?: string | null; cloth_settings?: unknown; currency?: string | null } | null;
  value: Prices & { id?: string | null; category_id?: string | null; hasVariants?: boolean };
  onChange: (patch: Prices) => void;
  /** The form already has a price box (price by markup). */
  hideMeterPrice?: boolean;
}) {
  const s = clothSettingsOf(shop?.cloth_settings);
  const suits = sellsSuits(shop);
  const auto = suits && suitPricingOf(value, s) === "auto";
  const onlySuits = suitsOnly(shop) && !auto;
  const suit = s.suit_label.toLowerCase();
  const money = (n: number) => formatMoney(n, shop?.currency ?? "PKR");
  const read = (t: string) => { const n = parseFloat(t); return Number.isFinite(n) ? n : null; };
  const product = { price: Number(value.price) || 0, suit_meters: value.suit_meters, category_id: value.category_id, suit_percent: value.suit_percent };
  /** What a suit sells at with nothing typed (manual), or always (automatic). */
  const worked = suitPriceOf({ ...product, suit_pricing: auto ? "auto" : "manual" }, s);
  const metres = suitMetersOf(product, s);
  const percent = suitPercentOf(product, s);
  const exact = exactSuitPrice(product.price, product, s);
  const pick = (to: "manual" | "auto") => {
    if ((to === "auto") === auto) return;
    // Back to manual starts from the price it was just selling at.
    onChange(to === "auto" ? { suit_pricing: "auto" } : { suit_pricing: "manual", ...(worked > 0 ? { suit_price: worked } : {}) });
  };
  return (
    <div className="space-y-2">
      {suits && (
        <div className="space-y-1.5">
          <Label>Price of a {suit}</Label>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={`Price of a ${suit}`}>
            {([["manual", "Manual", "You type it"], ["auto", "Automatic", "Metre price + %, × metres"]] as const).map(([k, label, hint]) => (
              <button key={k} type="button" aria-pressed={(k === "auto") === auto} onClick={() => pick(k)}
                className={`rounded-lg border px-3 py-2 text-start transition-colors ${(k === "auto") === auto ? "border-primary bg-primary/10" : "hover:bg-muted/50"}`}>
                <span className="block text-sm font-medium">{label}</span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {!onlySuits && !hideMeterPrice && (
          <div className="space-y-1.5">
            <Label>{auto && suitsOnly(shop) ? "Wholesale price per metre" : "Price per metre (wholesale)"}</Label>
            <Input type="number" step="0.01" min="0" value={value.price ?? ""}
              onChange={(e) => onChange({ price: read(e.target.value) ?? undefined })} />
          </div>
        )}
        {auto && <div className="space-y-1.5">
          <Label>Add %</Label>
          <Input type="number" step="0.01" min="0" max="1000" value={value.suit_percent ?? ""}
            placeholder={String(s.suit_percent)}
            onChange={(e) => onChange({ suit_percent: read(e.target.value) })} />
        </div>}
        {suits && !auto && <div className="space-y-1.5">
          <Label>Price of one {suit}</Label>
          <Input type="number" step="0.01" min="0" value={value.suit_price ?? ""}
            placeholder={worked > 0 ? String(worked) : ""}
            onChange={(e) => onChange({ suit_price: read(e.target.value) })} />
        </div>}
        {suits && <div className="space-y-1.5">
          <Label>Metres in one {suit}</Label>
          <Input type="number" step="0.01" min="0" value={value.suit_meters ?? ""}
            placeholder={String(suitMetersOf({ category_id: value.category_id }, s))}
            onChange={(e) => onChange({ suit_meters: read(e.target.value) })} />
        </div>}
      </div>
      {auto && (
        <p className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          {product.price > 0 ? (
            <>
              <span className="text-muted-foreground">({money(product.price)} + {percent}%) × {metres} metres = {exact !== worked ? `${money(exact)}, rounded down to ` : ""}</span>
              <span className="font-semibold">{money(worked)}</span> per {suit}
            </>
          ) : <span className="text-muted-foreground">Enter the price per metre to see the price of one {suit}.</span>}
        </p>
      )}
      {suits && <p className="text-xs text-muted-foreground">
        {auto
          ? "Boxes left empty use the % and metres from Settings. "
          : !onlySuits && value.suit_price == null && worked > 0 ? `Left empty, one ${suit} sells at ${money(worked)}. ` : ""}
        Stock is kept in metres; selling one {suit} takes its metres off.
        {value.hasVariants ? ` A variant's own price is per metre, and its ${suit} price follows it.` : ""}
      </p>}
    </div>
  );
}
