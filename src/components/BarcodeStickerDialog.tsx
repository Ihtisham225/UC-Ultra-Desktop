// COPIED verbatim to the desktop (src/components/BarcodeStickerDialog.tsx) —
// the terminal passes `print` (main process) and drops the Next-only lint comment.

import { useEffect, useMemo, useState } from "react";
import JsBarcode from "jsbarcode";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Printer } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { formatAmount, formatMoney } from "@/lib/format";
import { offLabel, offPercent, productSellingPrice, variantSellingPrice } from "@/lib/discount";
import {
  buildLabelPrintHtml, cleanLabelSize, DEFAULT_LABEL, LABEL_PRESETS, MAX_STICKERS, LABEL_ROTATE_KEY, labelKey, labelPageSize, readLabelSize, storeLabelSize,
  type LabelSize,
} from "@/lib/barcode-label";

interface Props {
  open: boolean;
  onClose: () => void;
  product: {
    name: string;
    sku: string | null;
    barcode: string | null;
    /** Selling price, printed when the shop turns the price on. */
    price?: number | string | null;
    /** Discounted price (lib/discount) — used while `discounts` is on. */
    discounted_price?: number | string | null;
    /** Each variant prints its own barcode (Small / Medium / Large) and its own price when it has one. */
    variants?: { id: string; name: string; barcode: string | null; price_override?: number | string | null }[];
  };
  /** The shop's currency, for the price line. */
  currency?: string;
  /** Settings → Shop → "Discounted prices" is on: stickers can print the discount. */
  discounts?: boolean;
  /**
   * How the page reaches the printer. `page` is the PAGE size (the label, or
   * the label on its side when rotated). Omitted: a hidden frame + the browser's print dialog.
   */
  print?: (html: string, page: LabelSize) => void | Promise<void>;
}

const CAPTION_KEY = "ucu.labelCaption";
const PRICE_KEY = "ucu.labelPrice";
const DISCOUNT_KEY = "ucu.labelDiscount";

interface Entry {
  key: string;
  /** Shown in the list. */
  label: string;
  /** Printed above the barcode when names are on. */
  caption: string;
  barcode: string | null;
  /** Selling price for this row (discount applied); null = none set. */
  price: number | null;
  /** Its normal price when a discount is in force; null = none. */
  list: number | null;
}

const priceOf = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/** The product's own barcode first (when it has one), then every variant's. */
function entriesFor(product: Props["product"], discounts: boolean): Entry[] {
  const out: Entry[] = [];
  const vs = product.variants ?? [];
  const base = priceOf(product.price);
  // Same rule as the till (lib/discount): what it sells at, and what it would have.
  const own = base == null ? null : productSellingPrice(discounts, base, product.discounted_price);
  if (product.barcode || !vs.length) {
    out.push({ key: "product", label: vs.length ? `${product.name} (product)` : product.name, caption: product.name, barcode: product.barcode, price: own?.price ?? null, list: own?.list_price ?? null });
  }
  for (const v of vs) {
    const override = priceOf(v.price_override);
    const sp = base == null && override == null ? null : variantSellingPrice(discounts, base ?? override, base == null ? null : product.discounted_price, override);
    out.push({ key: v.id, label: v.name, caption: `${product.name} · ${v.name}`, barcode: v.barcode, price: sp?.price ?? null, list: sp?.list_price ?? null });
  }
  return out;
}

/** A barcode as a PNG, drawn large and scaled down to the label: crisper bars than a small canvas scaled up on a 203dpi head. */
function drawBarcode(code: string): string | null {
  try {
    const canvas = document.createElement("canvas");
    JsBarcode(canvas, code, { format: "CODE128", width: 3, height: 90, displayValue: true, fontSize: 22, margin: 6 });
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

function printInFrame(html: string) {
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  Object.assign(iframe.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", opacity: "0", pointerEvents: "none" });
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) { iframe.remove(); return; }
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => iframe.remove(), 60000);
}

/**
 * Barcode stickers for thermal label printers, one label per page at the
 * roll's own size. The barcode is drawn to a <canvas> and printed as a PNG —
 * this avoids SVG namespace issues when serializing into the print page.
 */
export const BarcodeStickerDialog = ({ open, onClose, product, print, currency, discounts = false }: Props) => {
  // Keyed on what is printed, not the object — a caller building `variants`
  // inline would otherwise reset the copies on every render.
  const entrySig = JSON.stringify(entriesFor(product, discounts));
  const entries = useMemo(() => JSON.parse(entrySig) as Entry[], [entrySig]);
  /** Copies per entry, as typed; a blank or 0 skips it. */
  const [copies, setCopies] = useState<Record<string, string>>({});
  /** The entry shown in the preview. */
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  /** PNG per barcode value; null = not a printable code. */
  const [images, setImages] = useState<Record<string, string | null>>({});
  const [size, setSize] = useState<LabelSize>(DEFAULT_LABEL);
  const [custom, setCustom] = useState(false);
  const [customW, setCustomW] = useState(String(DEFAULT_LABEL.width));
  const [customH, setCustomH] = useState(String(DEFAULT_LABEL.height));
  const [caption, setCaption] = useState(false);
  const [showPrice, setShowPrice] = useState(false);
  const [showDiscount, setShowDiscount] = useState(false);
  const [rotate, setRotate] = useState(false);

  // localStorage only after mount (hydration).
  useEffect(() => {
    const s = readLabelSize();
    setSize(s);
    setCustom(!LABEL_PRESETS.some((p) => labelKey(p) === labelKey(s)));
    setCustomW(String(s.width));
    setCustomH(String(s.height));
    try {
      setCaption(localStorage.getItem(CAPTION_KEY) === "1");
      setRotate(localStorage.getItem(LABEL_ROTATE_KEY) === "1");
      setShowPrice(localStorage.getItem(PRICE_KEY) === "1");
      setShowDiscount(localStorage.getItem(DISCOUNT_KEY) === "1");
    } catch { /* ignore */ }
  }, []);

  // A fresh product: one sticker of the first printable barcode, none of the rest.
  useEffect(() => {
    if (!open) return;
    const first = entries.find((e) => e.barcode);
    setCopies(Object.fromEntries(entries.map((e) => [e.key, e === first ? "1" : ""])));
    setPreviewKey(first?.key ?? null);
  }, [open, entries]);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      const next: Record<string, string | null> = {};
      for (const e of entries) if (e.barcode && !(e.barcode in next)) next[e.barcode] = drawBarcode(e.barcode);
      setImages(next);
    });
    return () => cancelAnimationFrame(raf);
  }, [open, entries]);

  const countOf = (key: string) => Math.max(0, Math.min(MAX_STICKERS, parseInt(copies[key] ?? "") || 0));
  const printable = entries.filter((e) => e.barcode && images[e.barcode]);
  const chosen = printable.filter((e) => countOf(e.key) > 0);
  const total = Math.min(MAX_STICKERS, chosen.reduce((n, e) => n + countOf(e.key), 0));
  const preview = entries.find((e) => e.key === previewKey && e.barcode) ?? chosen[0] ?? printable[0] ?? null;
  const previewImg = preview?.barcode ? images[preview.barcode] : null;
  const anyBarcode = entries.some((e) => e.barcode);

  const setCount = (key: string, v: string) => {
    setCopies((c) => ({ ...c, [key]: v.replace(/[^\d]/g, "").slice(0, 3) }));
    setPreviewKey(key);
  };
  const setAll = (n: number) => setCopies(Object.fromEntries(entries.map((e) => [e.key, e.barcode && images[e.barcode] ? String(n || "") : ""])));

  const pickPreset = (v: string) => {
    if (v === "custom") {
      setCustom(true);
      return;
    }
    const p = LABEL_PRESETS.find((x) => labelKey(x) === v);
    if (!p) return;
    setCustom(false);
    setSize(p);
    setCustomW(String(p.width));
    setCustomH(String(p.height));
    storeLabelSize(p);
  };

  const setCustomSide = (w: string, h: string) => {
    setCustomW(w);
    setCustomH(h);
    const s = cleanLabelSize({ width: w, height: h });
    if (s) {
      setSize(s);
      storeLabelSize(s);
    }
  };
  const customBad = custom && !cleanLabelSize({ width: customW, height: customH });

  const toggleCaption = (on: boolean) => {
    setCaption(on);
    try { localStorage.setItem(CAPTION_KEY, on ? "1" : "0"); } catch { /* ignore */ }
  };

  const togglePrice = (on: boolean) => {
    setShowPrice(on);
    try { localStorage.setItem(PRICE_KEY, on ? "1" : "0"); } catch { /* ignore */ }
  };
  const priceText = (e: Entry | null) => (showPrice && e?.price != null ? formatMoney(e.price, currency) : null);
  const toggleDiscount = (on: boolean) => {
    setShowDiscount(on);
    try { localStorage.setItem(DISCOUNT_KEY, on ? "1" : "0"); } catch { /* ignore */ }
  };
  const anyDiscount = entries.some((e) => e.list != null);
  /** The normal price (cut through) and the % off, when the discount is to be printed. */
  const discountOf = (e: Entry | null) =>
    showDiscount && e?.list != null && e.price != null
      ? { original: formatAmount(e.list, currency), off: offLabel(offPercent(e.list, e.price)), price: formatMoney(e.price, currency) }
      : null;
  const anyPrice = entries.some((e) => e.price != null);

  const toggleRotate = (on: boolean) => {
    setRotate(on);
    try { localStorage.setItem(LABEL_ROTATE_KEY, on ? "1" : "0"); } catch { /* ignore */ }
  };

  const doPrint = async () => {
    if (!total || customBad) return;
    const html = buildLabelPrintHtml({
      items: chosen.map((e) => ({ imageUrl: images[e.barcode!]!, copies: countOf(e.key), caption: caption ? e.caption : null, price: discountOf(e)?.price ?? priceText(e), original: discountOf(e)?.original ?? null, off: discountOf(e)?.off ?? null })),
      size,
      rotate,
    });
    try {
      if (print) await print(html, labelPageSize(size, rotate));
      else printInFrame(html);
    } catch (e) {
      toast({ title: "Could not print", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  // Preview at the label's own proportions, 4px per mm (capped to the dialog).
  const scale = Math.min(4, 240 / size.width);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Print barcode sticker</DialogTitle>
        </DialogHeader>

        {!anyBarcode ? (
          <p className="text-sm text-muted-foreground">
            {entries.length > 1 ? "None of this product's variants has a barcode yet." : "This product has no barcode yet."}
          </p>
        ) : (
          <div className="space-y-4">
            <div className="border rounded-lg p-4 flex items-center justify-center bg-muted/40">
              <div
                className="bg-white text-black shadow-sm border flex flex-col items-center justify-center overflow-hidden"
                style={{ width: size.width * scale, height: size.height * scale, padding: `${1.5 * scale}px ${2 * scale}px` }}
              >
                {caption && (
                  <div className="w-full text-center font-bold truncate leading-tight" style={{ fontSize: Math.max(8, scale * 2.8) }}>
                    {preview?.caption}
                  </div>
                )}
                {previewImg && (
                  <img src={previewImg} alt="barcode" className="w-full min-h-0 flex-1 object-contain" />
                )}
                {(() => {
                  const d = discountOf(preview);
                  const text = d?.price ?? priceText(preview);
                  if (!text) return null;
                  return (
                    <>
                      {d && (
                        <div className="w-full text-center font-bold truncate leading-tight" style={{ fontSize: Math.max(8, scale * 2.8) }}>
                          <s>{d.original}</s>{" "}
                          <span className="inline-block bg-black text-white px-1 rounded-sm">{d.off}</span>
                        </div>
                      )}
                      <div className="w-full text-center font-extrabold truncate leading-tight" style={{ fontSize: Math.max(9, scale * (size.height < 25 ? 3.2 : 3.9)) }}>
                        {text}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label>{entries.length > 1 ? "Barcodes to print" : "Number of copies"}</Label>
                {entries.length > 1 && (
                  <div className="flex gap-1">
                    <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setAll(1)}>1 of each</Button>
                    <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setAll(0)}>Clear</Button>
                  </div>
                )}
              </div>
              <div className={`rounded-lg border divide-y ${entries.length > 4 ? "max-h-52 overflow-y-auto" : ""}`}>
                {entries.map((e) => {
                  const bad = !!e.barcode && images[e.barcode] === null;
                  const usable = !!e.barcode && !bad;
                  return (
                    <div
                      key={e.key}
                      className={`flex items-center gap-3 px-3 py-2 text-sm ${preview?.key === e.key ? "bg-muted/50" : ""}`}
                      onClick={() => usable && setPreviewKey(e.key)}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{e.label}</div>
                        <div className={`truncate text-xs ${usable ? "text-muted-foreground font-mono" : "text-destructive"}`}>
                          {!e.barcode ? "No barcode — add one in the product form" : bad ? `${e.barcode} — can't be drawn as a barcode` : e.barcode}
                        </div>
                      </div>
                      <Input
                        inputMode="numeric"
                        aria-label={`Copies of ${e.label}`}
                        className="h-8 w-16 text-end tabular-nums"
                        placeholder="0"
                        disabled={!usable}
                        value={copies[e.key] ?? ""}
                        onFocus={() => usable && setPreviewKey(e.key)}
                        onChange={(ev) => setCount(e.key, ev.target.value)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5 col-span-2">
                <Label>Label size (W × H)</Label>
                <Select value={custom ? "custom" : labelKey(size)} onValueChange={pickPreset}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LABEL_PRESETS.map((p) => (
                      <SelectItem key={labelKey(p)} value={labelKey(p)}>{p.width} × {p.height} mm</SelectItem>
                    ))}
                    <SelectItem value="custom">Custom size…</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {custom && (
                <>
                  <div className="space-y-1.5">
                    <Label>Width (mm)</Label>
                    <Input inputMode="decimal" value={customW} onChange={(e) => setCustomSide(e.target.value, customH)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Height (mm)</Label>
                    <Input inputMode="decimal" value={customH} onChange={(e) => setCustomSide(customW, e.target.value)} />
                  </div>
                  {customBad && <p className="col-span-2 text-xs text-destructive">Enter a size between 15 and 150 mm.</p>}
                </>
              )}
            </div>

            <label className="flex items-center justify-between gap-3 text-sm">
              <span>Print the name above the barcode</span>
              <Switch checked={caption} onCheckedChange={toggleCaption} />
            </label>

            <label className="flex items-start justify-between gap-3 text-sm">
              <span>
                Print the price below the barcode
                {!anyPrice && <span className="block text-xs text-muted-foreground">No selling price is set for this product.</span>}
              </span>
              <Switch checked={showPrice} onCheckedChange={togglePrice} />
            </label>

            {discounts && (
              <label className="flex items-start justify-between gap-3 text-sm">
                <span>
                  Print the discount
                  <span className="block text-xs text-muted-foreground">
                    {anyDiscount
                      ? "The normal price cut through, the discounted price and the % off."
                      : "This product has no discounted price."}
                  </span>
                </span>
                <Switch checked={showDiscount} onCheckedChange={toggleDiscount} />
              </label>
            )}

            <label className="flex items-start justify-between gap-3 text-sm">
              <span>
                Rotate 90°
                <span className="block text-xs text-muted-foreground">
                  Turn on if the barcode prints sideways — running along the roll across two labels.
                </span>
              </span>
              <Switch checked={rotate} onCheckedChange={toggleRotate} />
            </label>

            <p className="text-xs text-muted-foreground">
              Measure one label on the roll (not counting the gap) and pick that size. In the print window choose the
              label printer, paper size {labelPageSize(size, rotate).width} × {labelPageSize(size, rotate).height} mm, margins <b>None</b>, scale <b>100%</b>, and
              turn off headers and footers.
            </p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button
            disabled={!total || customBad}
            onClick={doPrint}
            className="bg-gradient-primary hover:opacity-90 text-primary-foreground"
          >
            <Printer className="size-4 mr-2" /> Print {total === 1 ? "1 sticker" : `${total} stickers`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
