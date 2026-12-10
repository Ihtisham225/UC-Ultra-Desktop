"use client";

/**
 * Admin → Notifications: write a message and send it by phone push, email or
 * both, to everyone, all owners, chosen people, the people of chosen stores, or
 * one store type. COPIED VERBATIM to the desktop; each app passes its own `api`.
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Bell, Mail, Search, Send, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  AUDIENCE_LABELS, BROADCAST_STORE_TYPES, CHANNEL_LABELS, audienceSummary,
  type BroadcastAudienceKind, type BroadcastChannels, type BroadcastDto, type BroadcastInput, type BroadcastResult,
} from "@/lib/broadcast";

export interface BroadcastPerson { id: string; name: string; email: string; stores: string }
export interface BroadcastShop { id: string; name: string }

export interface BroadcastApi {
  send: (input: BroadcastInput) => Promise<BroadcastResult>;
  list: () => Promise<BroadcastDto[]>;
  people: () => Promise<BroadcastPerson[]>;
  shops: () => Promise<BroadcastShop[]>;
}

function when(iso: string) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function BroadcastScreen({ api }: { api: BroadcastApi }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [channels, setChannels] = useState<BroadcastChannels>("push");
  const [kind, setKind] = useState<BroadcastAudienceKind>("owners");
  const [storeType, setStoreType] = useState("oil");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<BroadcastPerson[] | null>(null);
  const [shops, setShops] = useState<BroadcastShop[] | null>(null);
  const [history, setHistory] = useState<BroadcastDto[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadHistory = () => api.list().then(setHistory).catch(() => {});
  useEffect(() => {
    void loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The pick lists load only when the audience needs them.
  useEffect(() => {
    setPicked(new Set());
    setQuery("");
    if (kind === "users" && !people) api.people().then(setPeople).catch((e) => toast.error(String(e?.message ?? e)));
    if (kind === "shops" && !shops) api.shops().then(setShops).catch((e) => toast.error(String(e?.message ?? e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list =
      kind === "users"
        ? (people ?? []).map((p) => ({ id: p.id, label: p.name || p.email, sub: [p.email, p.stores].filter(Boolean).join(" · ") }))
        : (shops ?? []).map((s) => ({ id: s.id, label: s.name, sub: "" }));
    return q ? list.filter((o) => `${o.label} ${o.sub}`.toLowerCase().includes(q)) : list;
  }, [kind, people, shops, query]);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const needsPick = kind === "users" || kind === "shops";
  const ready = title.trim() && body.trim() && (!needsPick || picked.size > 0);

  const send = async () => {
    setBusy(true);
    try {
      const res = await api.send({
        title: title.trim(),
        body: body.trim(),
        channels,
        audience: {
          kind,
          ...(kind === "users" ? { user_ids: [...picked] } : {}),
          ...(kind === "shops" ? { shop_ids: [...picked] } : {}),
          ...(kind === "store_type" ? { store_type: storeType } : {}),
        },
      });
      if (!res.ok) {
        toast.error("error" in res ? res.error : "Couldn't send");
        return;
      }
      toast.success(
        `Sent to ${res.recipients} ${res.recipients === 1 ? "person" : "people"}` +
          (channels !== "email" ? ` · ${res.push_devices} phone${res.push_devices === 1 ? "" : "s"}` : "") +
          (channels !== "push" ? " · emails going out now" : ""),
      );
      setTitle("");
      setBody("");
      setPicked(new Set());
      setConfirm(false);
      void loadHistory();
      // Email counts are filled in a few seconds later.
      setTimeout(() => void loadHistory(), 8000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Notifications</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Send your own message to UC Ultra users — as a push to their phones, an email, or both. It also lands in each person's Alerts inbox on the phone.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="rounded-lg border bg-card p-4 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="bc-title">Title</Label>
            <Input id="bc-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. New: discounted prices on the till" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bc-body">Message</Label>
            <Textarea id="bc-body" value={body} maxLength={2000} rows={5} onChange={(e) => setBody(e.target.value)} placeholder="What do you want to tell them?" />
            <div className="text-xs text-muted-foreground text-right">{body.length}/2000 · a phone shows the first ~150 characters</div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Send as</Label>
              <Select value={channels} onValueChange={(v) => setChannels(v as BroadcastChannels)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(CHANNEL_LABELS) as BroadcastChannels[]).map((c) => (
                    <SelectItem key={c} value={c}>{CHANNEL_LABELS[c]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>To</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as BroadcastAudienceKind)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(AUDIENCE_LABELS) as BroadcastAudienceKind[]).map((k) => (
                    <SelectItem key={k} value={k}>{AUDIENCE_LABELS[k]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {kind === "store_type" && (
            <div className="space-y-1.5">
              <Label>Store type</Label>
              <Select value={storeType} onValueChange={setStoreType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {BROADCAST_STORE_TYPES.map((t) => (
                    <SelectItem key={t} value={t} className="capitalize">{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {needsPick && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>{kind === "users" ? "People" : "Stores"} ({picked.size} chosen)</Label>
                {picked.size > 0 && (
                  <button type="button" className="text-xs text-primary hover:underline" onClick={() => setPicked(new Set())}>
                    Clear
                  </button>
                )}
              </div>
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input className="pl-8" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={kind === "users" ? "Search name, email or store" : "Search stores"} />
              </div>
              <div className="max-h-64 overflow-y-auto rounded-md border divide-y">
                {(kind === "users" ? people : shops) === null ? (
                  <div className="p-3 text-sm text-muted-foreground">Loading…</div>
                ) : options.length === 0 ? (
                  <div className="p-3 text-sm text-muted-foreground">Nothing matches.</div>
                ) : (
                  options.slice(0, 300).map((o) => (
                    <label key={o.id} className="flex items-start gap-2.5 p-2.5 cursor-pointer hover:bg-muted/50">
                      <Checkbox checked={picked.has(o.id)} onCheckedChange={() => toggle(o.id)} className="mt-0.5" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium truncate">{o.label}</span>
                        {o.sub && <span className="block text-xs text-muted-foreground truncate">{o.sub}</span>}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <Button disabled={!ready || busy} onClick={() => setConfirm(true)}>
              <Send className="size-4 mr-1.5" /> Send
            </Button>
          </div>
        </div>

        <div className="rounded-lg border bg-card p-4 space-y-3">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Preview on a phone</div>
          <div className="rounded-2xl bg-muted/60 p-3 flex gap-3 items-start">
            <div className="size-9 rounded-lg bg-primary text-primary-foreground grid place-items-center shrink-0"><Bell className="size-4" /></div>
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold truncate">{title || "Title"}</span>
                <span className="text-[11px] text-muted-foreground shrink-0">now</span>
              </div>
              <p className="text-sm text-muted-foreground line-clamp-3 whitespace-pre-line">{body || "Your message appears here."}</p>
            </div>
          </div>

          <div className="pt-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sent before</div>
          {history.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">Nothing sent yet.</div>
          ) : (
            <div className="divide-y">
              {history.map((h) => (
                <div key={h.id} className="py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-medium">{h.title}</div>
                    <div className="text-[11px] text-muted-foreground shrink-0">{when(h.created_at)}</div>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2 whitespace-pre-line">{h.body}</p>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                    <span>{audienceSummary(h.audience)} · {h.recipients} people</span>
                    {h.channels !== "email" && <span className="inline-flex items-center gap-1"><Smartphone className="size-3" />{h.push_devices}</span>}
                    {h.channels !== "push" && (
                      <span className="inline-flex items-center gap-1"><Mail className="size-3" />{h.emails_sent}{h.emails_failed ? ` (${h.emails_failed} failed)` : ""}</span>
                    )}
                    {h.sent_by && <span>by {h.sent_by}</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send this now?</AlertDialogTitle>
            <AlertDialogDescription>
              “{title}” goes to {kind === "users" || kind === "shops" ? `${AUDIENCE_LABELS[kind].toLowerCase()} (${picked.size})` : kind === "store_type" ? `everyone in ${storeType} stores` : AUDIENCE_LABELS[kind].toLowerCase()} as {CHANNEL_LABELS[channels].toLowerCase()}. It can't be taken back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(e) => { e.preventDefault(); void send(); }}>
              {busy ? "Sending…" : "Send"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
