
/**
 * Settings → Notifications → Automatic reminders.
 * ⚠️ COPIED verbatim to the desktop (minus "use client"). Never on the phone.
 */
import { businessWords } from "@/lib/business-word";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatMoney } from "@/lib/format";
import { fmtDate } from "@/lib/date-format";
import type { ReminderSettings as Settings, ReminderState, RemindersApi } from "@/lib/reminders";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const FIELDS: { key: "before_days" | "repeat_days" | "no_date_days" | "min_balance"; label: string; help: string }[] = [
  { key: "before_days", label: "Days before it is due", help: "0 = no early reminder" },
  { key: "repeat_days", label: "When late, again every (days)", help: "0 = never. Stops after 120 days." },
  { key: "no_date_days", label: "Bills with no due date: remind after (days)", help: "0 = never" },
  { key: "min_balance", label: "Only when they owe at least", help: "Small balances don't use up messages" },
];

export function ReminderSettings({ api, currency, disabled = false }: { api: RemindersApi; currency: string; disabled?: boolean }) {
  const [state, setState] = useState<ReminderState | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.load().then((s) => { setState(s); setDraft(s.settings); }).catch(() => setFailed(true)); }, [api]);
  if (failed) return null;
  if (!state || !draft) return <Card className="shadow-card p-6"><Loader2 className="size-5 animate-spin" /></Card>;
  const save = async () => {
    const next = { ...draft, ...Object.fromEntries(Object.entries(typed).map(([k, v]) => [k, Math.max(0, parseInt(v, 10) || 0)])) } as Settings;
    setBusy(true);
    try {
      const r = await api.save(next);
      if (!r.ok) return void toast.error(failure(r));
      setDraft(next); setTyped({}); toast.success("Reminders saved");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); } finally { setBusy(false); }
  };
  return (
    <Card className="shadow-card p-6 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div><h3 className="font-semibold flex items-center gap-2"><MessageCircle className="size-4 text-primary" /> Automatic payment reminders</h3>
          <p className="text-sm text-muted-foreground">Once a day, customers who owe you get a WhatsApp message from UC Ultra&apos;s number, with your {businessWords().one}&apos;s name and phone in it. Each one sent uses 1 message credit.</p></div>
        <Switch aria-label="Automatic payment reminders" checked={draft.enabled} disabled={disabled} onCheckedChange={(enabled) => setDraft({ ...draft, enabled })} />
      </div>
      <p className="text-sm"><b className="tabular-nums">{state.credits}</b> message credit{state.credits === 1 ? "" : "s"} left.{state.credits < 1 ? " Nothing is sent without credits." : ""} <span className="text-muted-foreground">Contact support to add more.</span></p>
      {!state.available && <p className="text-sm text-amber-700">The WhatsApp sender isn&apos;t set up yet, so nothing goes out for now. Your settings are kept.</p>}
      {draft.enabled && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">{FIELDS.map((f) => (
            <div key={f.key} className="space-y-1.5"><Label htmlFor={`rem-${f.key}`}>{f.label}</Label><Input id={`rem-${f.key}`} type="number" min="0" disabled={disabled} value={typed[f.key] ?? String(draft[f.key])} onChange={(e) => setTyped({ ...typed, [f.key]: e.target.value })} /><p className="text-xs text-muted-foreground">{f.help}</p></div>
          ))}</div>
          <div className="flex items-center justify-between gap-4"><Label htmlFor="rem-due">On the day it is due</Label><Switch id="rem-due" checked={draft.on_due} disabled={disabled} onCheckedChange={(on_due) => setDraft({ ...draft, on_due })} /></div>
          <p className="text-xs text-muted-foreground">To leave one customer out, open Prices and limit on the Customers page.</p>
        </div>
      )}
      {!disabled && <Button onClick={() => void save()} disabled={busy}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Save reminders</Button>}
      {state.recent.length > 0 && <div className="border-t pt-4"><h4 className="text-sm font-medium mb-2">Last sent</h4><ul className="divide-y text-sm">{state.recent.map((r) => (
        <li key={r.id} className="py-1.5 flex flex-wrap justify-between gap-3"><span>{r.name}<span className="text-muted-foreground"> · {fmtDate(r.day)}</span>{r.error && <span className="block text-xs text-destructive">{r.error}</span>}</span><span className="tabular-nums">{formatMoney(r.amount, currency)} <span className={r.status === "failed" ? "text-destructive" : "text-muted-foreground"}>{r.status === "failed" ? "not sent" : r.status}</span></span></li>
      ))}</ul></div>}
    </Card>
  );
}
