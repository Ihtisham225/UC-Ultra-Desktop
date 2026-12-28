import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { ClothSettings } from "@/lib/cloth";
import { ORDER_TYPE_HINTS, RETAIL_TILL, WHOLESALE_TILL, type OrderTypeSetting } from "@/lib/order-types";

/**
 * A cloth shop's two tills and the words on them (lib/cloth). The tills are the
 * shop's order types, so they are switched and named here instead of in "Till
 * order types".
 *
 * ⚠️ COPIED to the desktop (minus "use client") — change both.
 */
export function ClothSettingsCard({ value, onChange, tills, onTills, loadCategories, disabled }: {
  value: ClothSettings;
  onChange: (v: ClothSettings) => void;
  tills: OrderTypeSetting[];
  onTills: (v: OrderTypeSetting[]) => void;
  /** The shop's product categories, for the ones with their own metres. */
  loadCategories: () => Promise<ClothCategory[]>;
  disabled?: boolean;
}) {
  const set = (patch: Partial<ClothSettings>) => onChange({ ...value, ...patch });
  const setTill = (key: string, patch: Partial<OrderTypeSetting>) => onTills(tills.map((t) => (t.key === key ? { ...t, ...patch } : t)));
  const on = tills.filter((t) => t.enabled);
  const wholesale = on.some((t) => t.key === WHOLESALE_TILL);
  const retail = on.some((t) => t.key === RETAIL_TILL);
  const piece = value.piece_label.trim() || "Taan";
  const suit = value.suit_label.trim() || "Suit";
  // Its own text, so "4." on the way to "4.5" isn't rewritten.
  const [meters, setMeters] = useState(String(value.suit_meters));
  const [percent, setPercent] = useState(value.suit_percent ? String(value.suit_percent) : "");

  return (
    <div className="space-y-4 rounded-lg border p-3">
      <div>
        <Label>Tills</Label>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Both sell the same cloth from the same stock. With one off, the POS goes straight to the other.
        </p>
      </div>
      <div className="divide-y rounded-lg border">
        {tills.map((t) => (
          <div key={t.key} className="flex items-center gap-3 p-2">
            <Switch
              checked={t.enabled}
              // One till has to stay on.
              disabled={disabled || (t.enabled && on.length === 1)}
              onCheckedChange={(v) => setTill(t.key, { enabled: v })}
              aria-label={`Use the ${t.label} till`}
            />
            <div className="min-w-0 flex-1">
              <Input className="h-8" value={t.label} maxLength={30} disabled={disabled} aria-label="Name of the till"
                onChange={(e) => setTill(t.key, { label: e.target.value })} />
              <p className="mt-0.5 text-[11px] text-muted-foreground">{ORDER_TYPE_HINTS[t.key]}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {on.length > 1 && (
          <div className="space-y-1.5">
            <Label htmlFor="cloth-start">POS opens on</Label>
            <Select value={value.start_till} disabled={disabled} onValueChange={(v) => set({ start_till: v === "wholesale" ? "wholesale" : "retail" })}>
              <SelectTrigger id="cloth-start"><SelectValue /></SelectTrigger>
              <SelectContent>{tills.map((t) => <SelectItem key={t.key} value={t.key}>{t.label || t.key}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="cloth-piece">What you call a roll</Label>
          <Input id="cloth-piece" value={value.piece_label} maxLength={20} placeholder="Taan" disabled={disabled}
            onChange={(e) => set({ piece_label: e.target.value })} />
        </div>
        {retail && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="cloth-suit">What you call a suit</Label>
              <Input id="cloth-suit" value={value.suit_label} maxLength={20} placeholder="Suit" disabled={disabled}
                onChange={(e) => set({ suit_label: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cloth-meters">Metres in one {suit.toLowerCase()}</Label>
              <Input id="cloth-meters" type="number" inputMode="decimal" step="0.25" min="0.25" max="100" value={meters} disabled={disabled}
                onChange={(e) => {
                  setMeters(e.target.value);
                  const n = parseFloat(e.target.value);
                  if (n > 0) set({ suit_meters: n });
                }} />
              <p className="text-[11px] text-muted-foreground">Comes off stock for each one sold. A product can have its own.</p>
            </div>
          </>
        )}
      </div>

      {retail && (
        <div className="space-y-3 border-t pt-3">
          <div>
            <Label>Price of a {suit.toLowerCase()} on a new product</Label>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Automatic: (wholesale metre price + %) × metres. Each product can be switched on its own form, and can have its own % and metres.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select value={value.suit_pricing} disabled={disabled} onValueChange={(v) => set({ suit_pricing: v === "auto" ? "auto" : "manual" })}>
              <SelectTrigger aria-label={`Price of a ${suit.toLowerCase()} on a new product`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="manual">Manual: typed by hand</SelectItem>
                <SelectItem value="auto">Automatic: worked out</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex items-center gap-2">
              <Input id="cloth-percent" type="number" inputMode="decimal" step="0.5" min="0" max="1000" value={percent} placeholder="0" disabled={disabled}
                aria-label="Percent added to the wholesale metre price"
                onChange={(e) => {
                  setPercent(e.target.value);
                  const n = parseFloat(e.target.value);
                  set({ suit_percent: n > 0 ? n : 0 });
                }} />
              <span className="shrink-0 text-sm text-muted-foreground">% added</span>
            </div>
          </div>
          <CategoryMeters value={value} disabled={disabled} load={loadCategories} suit={suit.toLowerCase()} onChange={(category_meters) => set({ category_meters })} />
          <p className="text-[11px] text-muted-foreground">
            Changing the % or the metres here changes the price of every automatic {suit.toLowerCase()} that has none of its own.
          </p>
        </div>
      )}

      <div className="divide-y border-t">
        {wholesale && (
          <Row label="Detail box" checked={value.ask_detail} disabled={disabled} onChange={(ask_detail) => set({ ask_detail })}>
            A box for how the {piece.toLowerCase()} were measured. Type 15x20 or 8x20 + 2x16 and the metres fill in by themselves.
          </Row>
        )}
        {retail && (
          <Row label={`Metres in a ${suit.toLowerCase()} at the till`} checked={value.show_suit_meters} disabled={disabled} onChange={(show_suit_meters) => set({ show_suit_meters })}>
            Lets the counter change the metres on one bill. Off: the product&apos;s own metres are always used.
          </Row>
        )}
        <Row label={`Print ${piece.toLowerCase()} on bills`} checked={value.print_pieces} disabled={disabled} onChange={(print_pieces) => set({ print_pieces })}>
          Under each item, with the total at the foot of the bill.
        </Row>
        <Row label="Print the detail on bills" checked={value.print_detail} disabled={disabled} onChange={(print_detail) => set({ print_detail })}>
          The 14×20 beside it.
        </Row>
        <Row label={`${piece} and detail on purchases`} checked={value.purchase_pieces} disabled={disabled} onChange={(purchase_pieces) => set({ purchase_pieces })}>
          Two boxes on each purchase line, as on your supplier&apos;s bill.
        </Row>
      </div>
    </div>
  );
}

export interface ClothCategory { id: string; name: string; parent_id: string | null; is_archived?: boolean }

/**
 * Metres in a suit for whole categories: cotton 4.5, the rest the usual 4.
 * Typed on a category, its empty sub-categories get the same.
 */
function CategoryMeters({ value, onChange, load, suit, disabled }: {
  value: ClothSettings; onChange: (v: Record<string, number>) => void; load: () => Promise<ClothCategory[]>; suit: string; disabled?: boolean;
}) {
  const [categories, setCategories] = useState<ClothCategory[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(value.category_meters).map(([id, m]) => [id, String(m)])));
  useEffect(() => {
    let live = true;
    load().then((c) => { if (live) setCategories(c); }).catch(() => { if (live) setCategories([]); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Each category under its parent, "Cotton › Printed". */
  const rows = useMemo(() => {
    const list = (categories ?? []).filter((c) => !c.is_archived);
    const byId = new Map(list.map((c) => [c.id, c]));
    const path = (c: ClothCategory): string => {
      const names = [c.name];
      let p = c.parent_id ? byId.get(c.parent_id) : undefined;
      for (let i = 0; p && i < 10; i++) { names.unshift(p.name); p = p.parent_id ? byId.get(p.parent_id) : undefined; }
      return names.join(" › ");
    };
    return list.map((c) => ({ id: c.id, parent_id: c.parent_id, label: path(c) })).sort((a, b) => a.label.localeCompare(b.label));
  }, [categories]);

  const save = (next: Record<string, string>) => {
    const out: Record<string, number> = {};
    for (const [id, t] of Object.entries(next)) { const n = parseFloat(t); if (n > 0) out[id] = n; }
    onChange(out);
  };
  const type = (id: string, text: string) => {
    const next = { ...draft, [id]: text };
    setDraft(next);
    save(next);
  };
  const fillBelow = (id: string) => {
    const text = draft[id];
    if (!(parseFloat(text ?? "") > 0)) return;
    const next = { ...draft };
    const under = [id];
    for (let i = 0; i < under.length && i < 1000; i++) {
      for (const r of rows) {
        if (r.parent_id !== under[i] || under.includes(r.id)) continue;
        under.push(r.id);
        if (!next[r.id]) next[r.id] = text;
      }
    }
    setDraft(next);
    save(next);
  };

  return (
    <div className="space-y-1.5">
      <Label>Metres in one {suit}, by category</Label>
      <p className="text-xs text-muted-foreground">Fill only the ones that differ from {value.suit_meters}.</p>
      {categories === null ? <p className="text-xs text-muted-foreground">Loading categories…</p>
        : rows.length === 0 ? <p className="text-xs text-muted-foreground">No categories yet. Add them on the Categories page.</p>
        : (
          <div className="max-h-64 divide-y overflow-y-auto rounded-lg border">
            {rows.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
                <span className="min-w-0 text-sm">{r.label}</span>
                <Input className="h-8 w-24 shrink-0" type="number" inputMode="decimal" step="0.25" min="0" max="100" disabled={disabled}
                  value={draft[r.id] ?? ""} placeholder={String(value.suit_meters)} aria-label={`Metres in one ${suit} of ${r.label}`}
                  onChange={(e) => type(r.id, e.target.value)} onBlur={() => fillBelow(r.id)} />
              </div>
            ))}
          </div>
        )}
    </div>
  );
}

function Row({ label, checked, disabled, onChange, children }: {
  label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div>
        <Label>{label}</Label>
        <p className="mt-0.5 text-xs text-muted-foreground">{children}</p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} disabled={disabled} aria-label={label} />
    </div>
  );
}
