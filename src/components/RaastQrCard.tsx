
/**
 * Settings → Receipt → Sale receipt: the shop's own bank QR on unpaid bills.
 * ⚠️ COPIED verbatim to the desktop (minus "use client").
 */
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ImageUp, Loader2, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/format";
import { qrSvg } from "@/lib/qr-svg";
import { raastForBill, raastMerchant, raastProblem, type RaastQrSettings } from "@/lib/raast-qr";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Couldn't save";

export function RaastQrCard({ value, currency, onSave, disabled = false }: {
  value: RaastQrSettings | null; currency: string; disabled?: boolean;
  onSave: (v: RaastQrSettings | null) => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const [payload, setPayload] = useState(value?.payload ?? "");
  const [label, setLabel] = useState(value?.label ?? "");
  const [amount, setAmount] = useState(value?.with_amount ?? false);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const problem = raastProblem(payload);
  const read = async (f: File) => {
    const url = URL.createObjectURL(f);
    try {
      // Loaded only when a picture is chosen.
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      setPayload((await new BrowserQRCodeReader().decodeFromImageUrl(url)).getText());
    } catch { toast.error("No QR code found in that picture. Try a closer, straighter one."); } finally { URL.revokeObjectURL(url); }
  };
  const save = async (v: RaastQrSettings | null) => {
    setBusy(true);
    try {
      const r = await onSave(v);
      if (!r.ok) return void toast.error(failure(r));
      if (!v) { setPayload(""); setLabel(""); setAmount(false); }
      toast.success(v ? "The QR prints on bills with something left to pay" : "The QR no longer prints");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); } finally { setBusy(false); }
  };
  return (
    <Card className="shadow-card p-6 space-y-4">
      <div><h3 className="font-semibold flex items-center gap-2"><QrCode className="size-4 text-primary" /> Raast QR on unpaid bills</h3>
        <p className="text-sm text-muted-foreground">Your own bank&apos;s QR, printed under a bill that isn&apos;t fully paid. The app can&apos;t see the payment arrive: check your bank, then record it on the ledger.</p></div>
      <div className="grid gap-5 sm:grid-cols-[1fr_auto]">
        <div className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="raast-code">The text inside the QR</Label><Textarea id="raast-code" rows={3} className="font-mono text-xs" disabled={disabled} value={payload} onChange={(e) => setPayload(e.target.value)} placeholder="000201…" />
            <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void read(f); }} />
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => file.current?.click()}><ImageUp className="size-4 me-1.5" /> Read it from a picture</Button>
            {payload.trim() && (problem ? <p className="text-xs text-destructive">{problem}</p> : <p className="text-xs text-success">A valid bank QR{raastMerchant(payload) ? ` for ${raastMerchant(payload)}` : ""}.</p>)}</div>
          <div className="space-y-1.5"><Label htmlFor="raast-label">Words under it (optional)</Label><Input id="raast-label" maxLength={80} disabled={disabled} value={label} placeholder="Meezan Bank, Ali Traders" onChange={(e) => setLabel(e.target.value)} /></div>
          <div className="flex items-start justify-between gap-4"><div><Label htmlFor="raast-amount">Fill in the amount</Label><p className="text-xs text-muted-foreground">Puts what is left to pay in the code. Not every bank accepts this, so scan the sample with your own bank app before switching it on.</p></div><Switch id="raast-amount" checked={amount} disabled={disabled} onCheckedChange={setAmount} /></div>
        </div>
        {!problem && <div className="text-center text-xs text-muted-foreground space-y-1"><div className="bg-white p-2 rounded border" dangerouslySetInnerHTML={{ __html: qrSvg(raastForBill({ payload: payload.trim(), with_amount: amount, label }, 100)!) }} /><p>{amount ? `Sample for ${formatMoney(100, currency)}` : "Any amount"}</p></div>}
      </div>
      {!disabled && <div className="flex gap-2"><Button disabled={busy || !!problem} onClick={() => void save({ payload: payload.trim(), with_amount: amount, label: label.trim() })}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Save QR</Button>{value && <Button variant="outline" disabled={busy} onClick={() => void save(null)}>Stop printing it</Button>}</div>}
    </Card>
  );
}
