import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMoney } from "@/lib/format";
import { clothSettingsOf, sellsSuits, suitPriceOf, suitsOnly } from "@/lib/cloth";

/**
 * A cloth shop's product prices: by the metre for the wholesale till, by the
 * suit for the retail one. A shop with only the retail till never sees a metre
 * price (it is worked out on save, lib/cloth clothPricesToSave).
 *
 * ⚠️ COPIED to the desktop (minus "use client") — change both.
 */
export function ClothPriceFields({ shop, value, onChange, hideMeterPrice = false }: {
  shop: { store_type?: string | null; cloth_settings?: unknown; currency?: string | null } | null;
  value: { price?: number; suit_price?: number | null; suit_meters?: number | null; hasVariants?: boolean };
  onChange: (patch: { price?: number; suit_price?: number | null; suit_meters?: number | null }) => void;
  /** The form already has a price box (price by markup). */
  hideMeterPrice?: boolean;
}) {
  const s = clothSettingsOf(shop?.cloth_settings);
  const onlySuits = suitsOnly(shop);
  const suits = sellsSuits(shop);
  const suit = s.suit_label.toLowerCase();
  const read = (t: string) => { const n = parseFloat(t); return Number.isFinite(n) ? n : null; };
  const usual = suitPriceOf({ price: Number(value.price) || 0, suit_meters: value.suit_meters }, s);
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {!onlySuits && !hideMeterPrice && (
          <div className="space-y-1.5">
            <Label>Price per metre (wholesale)</Label>
            <Input type="number" step="0.01" min="0" value={value.price ?? ""}
              onChange={(e) => onChange({ price: read(e.target.value) ?? undefined })} />
          </div>
        )}
        {suits && <div className="space-y-1.5">
          <Label>Price of one {suit}</Label>
          <Input type="number" step="0.01" min="0" value={value.suit_price ?? ""}
            placeholder={usual > 0 ? String(usual) : ""}
            onChange={(e) => onChange({ suit_price: read(e.target.value) })} />
        </div>}
        {suits && <div className="space-y-1.5">
          <Label>Metres in one {suit}</Label>
          <Input type="number" step="0.01" min="0" value={value.suit_meters ?? ""}
            placeholder={String(s.suit_meters)}
            onChange={(e) => onChange({ suit_meters: read(e.target.value) })} />
        </div>}
      </div>
      {suits && <p className="text-xs text-muted-foreground">
        {!onlySuits && value.suit_price == null && usual > 0
          ? `Left empty, one ${suit} sells at ${formatMoney(usual, shop?.currency ?? "PKR")}. `
          : ""}
        Stock is kept in metres; selling one {suit} takes its metres off.
        {value.hasVariants ? ` A variant's own price is per metre, and its ${suit} price follows it.` : ""}
      </p>}
    </div>
  );
}
