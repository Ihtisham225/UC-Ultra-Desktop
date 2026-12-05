import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Globe, ExternalLink, RefreshCw, Store, CheckCircle2, AlertTriangle, Clock, Loader2, Copy, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { rpc } from "@/lib/apiClient";
import { fmtDate, fmtDateTime } from "@/lib/date-format";

/**
 * The shop's store on Zapzetta — the web's /sell-online, on the terminal.
 *
 * Server-side over RPC (module `sellOnline`), with no offline store behind it:
 * the store lives on Zapzetta, so there is nothing a terminal could answer
 * from its own cache. Offline it says so.
 */

interface OnlineStoreState {
  configured: boolean;
  shop_name: string;
  currency: string;
  suggested_slug: string;
  store: null | {
    slug: string;
    store_url: string;
    status: "pending" | "active" | "paused" | "error";
    addon_until: string | null;
    last_sync_at: string | null;
    last_error: string | null;
  };
  counts: { shown: number; not_listable: number; live: number; queued: number; failing: number };
  failures: { product: string; error: string }[];
}

// The desktop compiles with strict: false, so results are one loose shape.
type ActionResult = { ok: boolean; error?: string; suggestion?: string; sent?: number; failed?: number; url?: string };
type SlugCheck = { state: "idle" | "checking" | "ok" | "bad"; message?: string; suggestion?: string };

const openOutside = (url: string) => {
  if (window.electronAPI?.openExternal) void window.electronAPI.openExternal(url);
  else window.open(url, "_blank", "noopener");
};

export default function SellOnline() {
  const [data, setData] = useState<OnlineStoreState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await rpc<OnlineStoreState>("getOnlineStoreAction"));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the online store.");
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Globe className="size-6 text-primary" /> Sell online
        </h1>
        <p className="text-sm text-muted-foreground">
          Your own online store on Zapzetta, with the products, prices, photos and stock from this app — kept in step as you sell.
        </p>
      </div>
      {error && !data ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground flex items-start gap-2">
            <WifiOff className="size-4 mt-0.5 shrink-0" />
            <span>
              The online store needs a connection to ucultra.com. {error}{" "}
              <button type="button" className="underline" onClick={() => void reload()}>Try again</button>
            </span>
          </CardContent>
        </Card>
      ) : !data ? (
        <Card><CardContent className="py-6 text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Loading…</CardContent></Card>
      ) : !data.configured ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            The online store isn&apos;t available on this server yet. Please contact support.
          </CardContent>
        </Card>
      ) : data.store ? (
        <StoreCard data={data} onChanged={reload} />
      ) : (
        <CreateCard data={data} onCreated={reload} />
      )}
    </div>
  );
}

function CreateCard({ data, onCreated }: { data: OnlineStoreState; onCreated: () => Promise<void> }) {
  const [slug, setSlug] = useState(data.suggested_slug);
  const [check, setCheck] = useState<SlugCheck>({ state: "idle" });
  const [busy, setBusy] = useState(false);

  // Checked as the owner types, a moment after they stop.
  useEffect(() => {
    const s = slug.trim().toLowerCase();
    if (!s) return;
    let live = true;
    const timer = setTimeout(async () => {
      setCheck({ state: "checking" });
      const r = await rpc<{ available: boolean; problem?: string; suggestion?: string }>("checkStoreSlugAction", s)
        .catch(() => ({ available: false, problem: "Couldn't check right now." }) as { available: boolean; problem?: string; suggestion?: string });
      if (!live) return;
      setCheck(r.available ? { state: "ok" } : { state: "bad", message: r.problem ?? "That address is taken.", suggestion: r.suggestion });
    }, 450);
    return () => { live = false; clearTimeout(timer); };
  }, [slug]);

  const create = async () => {
    setBusy(true);
    try {
      const r = await rpc<ActionResult>("createOnlineStoreAction", slug.trim().toLowerCase());
      if (!r.ok) {
        toast.error(r.error ?? "Couldn't create the store.");
        if (r.suggestion) setCheck({ state: "bad", message: r.error, suggestion: r.suggestion });
        return;
      }
      toast.success("Your online store is ready");
      await onCreated();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't create the store.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Store className="size-5 text-primary" /> Open your online store</CardTitle>
        <CardDescription>
          Pick the address customers will visit. Prices are in {data.currency}, the same as this shop.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="storeSlug">Store address</Label>
          <div className="flex items-center rounded-md border focus-within:ring-2 focus-within:ring-ring">
            <span className="ps-3 text-sm text-muted-foreground">https://</span>
            <Input
              id="storeSlug"
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
              className="border-0 shadow-none focus-visible:ring-0 px-1"
              maxLength={50}
              autoComplete="off"
            />
            <span className="pe-3 text-sm text-muted-foreground whitespace-nowrap">.zapzetta.com</span>
          </div>
          <div className="text-xs min-h-4">
            {check.state === "checking" && <span className="text-muted-foreground flex items-center gap-1"><Loader2 className="size-3 animate-spin" /> Checking…</span>}
            {check.state === "ok" && <span className="text-emerald-600 flex items-center gap-1"><CheckCircle2 className="size-3" /> Available</span>}
            {check.state === "bad" && (
              <span className="text-destructive">
                {check.message}
                {check.suggestion && (
                  <> — <button type="button" className="underline" onClick={() => setSlug(check.suggestion!)}>use {check.suggestion}</button></>
                )}
              </span>
            )}
          </div>
        </div>
        <ul className="text-sm text-muted-foreground list-disc ps-5 space-y-1">
          <li>Nothing is listed until you switch <b>Show online</b> on for a product (on its form, or select several on Products).</li>
          <li>Services, made-to-order items, deals and items not sold at the till are never listed.</li>
          <li>Your store goes public once the online store add-on is turned on for your plan.</li>
        </ul>
        <Button onClick={create} disabled={busy || check.state !== "ok"}>
          {busy ? <Loader2 className="size-4 me-1.5 animate-spin" /> : <Store className="size-4 me-1.5" />}
          Create my online store
        </Button>
      </CardContent>
    </Card>
  );
}

function StoreCard({ data, onChanged }: { data: OnlineStoreState; onChanged: () => Promise<void> }) {
  const store = data.store!;
  const [syncing, setSyncing] = useState(false);
  const [opening, setOpening] = useState(false);

  const sync = async () => {
    setSyncing(true);
    try {
      const r = await rpc<ActionResult>("syncOnlineStoreAction");
      if (!r.ok) return void toast.error(r.error ?? "Couldn't sync.");
      if (r.failed) toast.error(`${r.failed} product${r.failed === 1 ? "" : "s"} couldn't be sent: ${r.error ?? "unknown error"}`);
      else toast.success(`Sent ${r.sent ?? 0} product${r.sent === 1 ? "" : "s"}`);
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't sync.");
    } finally {
      setSyncing(false);
    }
  };

  // The editor opens in the computer's browser: the sign-in link is used once,
  // and the store editor is a website, not part of this app.
  const openEditor = async () => {
    setOpening(true);
    try {
      const r = await rpc<ActionResult>("openStoreEditorAction", "/vendor");
      if (!r.ok || !r.url) return void toast.error(r.error ?? "Couldn't open the store editor.");
      openOutside(r.url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't open the store editor.");
    } finally {
      setOpening(false);
    }
  };

  const status = {
    active: { label: "Live", className: "bg-emerald-600 hover:bg-emerald-600", icon: CheckCircle2 },
    pending: { label: "Waiting for activation", className: "bg-amber-500 hover:bg-amber-500", icon: Clock },
    paused: { label: "Paused", className: "bg-muted-foreground hover:bg-muted-foreground", icon: Clock },
    error: { label: "Needs attention", className: "bg-destructive hover:bg-destructive", icon: AlertTriangle },
  }[store.status];
  const StatusIcon = status.icon;

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2"><Store className="size-5 text-primary" /> {data.shop_name}</CardTitle>
            <CardDescription className="mt-1 flex items-center gap-1.5 break-all">
              <button type="button" onClick={() => openOutside(store.store_url)} className="text-primary underline-offset-2 hover:underline text-start">
                {store.store_url}
              </button>
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground"
                aria-label="Copy the store link"
                onClick={() => { void navigator.clipboard.writeText(store.store_url); toast.success("Link copied"); }}
              >
                <Copy className="size-3.5" />
              </button>
            </CardDescription>
          </div>
          <Badge className={status.className}><StatusIcon className="size-3 me-1" /> {status.label}</Badge>
        </CardHeader>
        <CardContent className="space-y-4">
          {store.status === "pending" && (
            <p className="text-sm rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3">
              Your store is set up and your products are being sent to it. It goes public once the online store add-on
              is turned on — see <Link to="/billing" className="underline">Billing</Link> or contact support.
            </p>
          )}
          {store.status === "paused" && (
            <p className="text-sm rounded-md border p-3 text-muted-foreground">
              The online store add-on is off, so customers can&apos;t see the store. Your products stay in step and come back when it is turned on again.
            </p>
          )}
          {store.status === "active" && store.addon_until && (
            <p className="text-sm text-muted-foreground">Online store add-on paid until {fmtDate(store.addon_until)}.</p>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat label="Shown online" value={data.counts.shown} />
            <Stat label="Live on the store" value={data.counts.live} />
            <Stat label="Waiting to send" value={data.counts.queued} />
            <Stat label="Failed" value={data.counts.failing} tone={data.counts.failing ? "bad" : undefined} />
          </div>
          {data.counts.not_listable > 0 && (
            <p className="text-xs text-muted-foreground">
              {data.counts.not_listable} product{data.counts.not_listable === 1 ? " is" : "s are"} marked Show online but can&apos;t be listed
              (archived, a service, made to order, a deal, or not sold at the till).
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Last sent: {store.last_sync_at ? fmtDateTime(store.last_sync_at) : "not yet"}
            {store.last_error && <span className="text-destructive"> · Last problem: {store.last_error}</span>}
          </p>

          <div className="flex flex-wrap gap-2">
            <Button onClick={openEditor} disabled={opening}>
              {opening ? <Loader2 className="size-4 me-1.5 animate-spin" /> : <ExternalLink className="size-4 me-1.5" />}
              Open my store editor
            </Button>
            <Button variant="outline" asChild>
              <Link to="/products"><Globe className="size-4 me-1.5" /> Choose products to show</Link>
            </Button>
            <Button variant="outline" onClick={sync} disabled={syncing}>
              <RefreshCw className={`size-4 me-1.5 ${syncing ? "animate-spin" : ""}`} /> Sync now
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Price, stock, SKU, barcode, unit, main photo, category, brand and variants come from this app and can&apos;t be changed on Zapzetta.
            The description, extra photos and the store&apos;s look are yours to edit there. Cost prices are never sent.
          </p>
        </CardContent>
      </Card>

      {data.failures.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><AlertTriangle className="size-4 text-destructive" /> Not sent yet</CardTitle>
            <CardDescription>These are retried automatically. Sync now tries them straight away.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="text-sm divide-y">
              {data.failures.map((f, i) => (
                <li key={i} className="py-2">
                  <div className="font-medium">{f.product}</div>
                  <div className="text-xs text-muted-foreground">{f.error}</div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "bad" }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-xl font-semibold ${tone === "bad" ? "text-destructive" : ""}`}>{value.toLocaleString()}</div>
    </div>
  );
}
