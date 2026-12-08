import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Globe, ExternalLink, RefreshCw, Store, CheckCircle2, AlertTriangle, Clock, Loader2, Copy, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { fmtDate, fmtDateTime } from "@/lib/date-format";
import { rpc } from "@/lib/apiClient";

/**
 * The shop's store on Zapzetta — the web's /sell-online, on the terminal.
 *
 * Server-side over RPC (module `sellOnline`), with no offline store behind it:
 * the store lives on Zapzetta, so there is nothing a terminal could answer
 * from its own cache. Offline it says so. Keep in step with the web's
 * src/app/(app)/(pro)/sell-online/SellOnlineClient.tsx.
 */

type ZapPlan = { id: string; code: string; name: string; description: string | null; monthly_price: number; yearly_price: number; currency: string };
type PayInfo = { account_number: string | null; account_title: string | null; whatsapp: string | null };
type PlanChoice = { plan_id: string; period: "monthly" | "yearly" };
type LinkableStore = { vendor_id: string; name: string; slug: string; store_url: string; status: "active" | "inactive" };
type StoreChoice = { mode: "create" } | { mode: "link"; vendor_id: string };
type OnlineStatus = {
  status: "waiting" | "active" | "paused" | "expired";
  active_until: string | null;
  plan: { id: string; code: string; name: string } | null;
  period: "monthly" | "yearly" | null;
  open_request: { id: string; kind: string; plan_name: string | null; period: string | null; amount_due: number; currency: string; created_at: string } | null;
  rejected: { reason: string; at: string } | null;
};
interface OnlineStoreState {
  plans: ZapPlan[];
  payment: PayInfo | null;
  online: OnlineStatus | null;
  configured: boolean;
  shop_name: string;
  currency: string;
  suggested_slug: string;
  email_verified: boolean;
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
type ActionResult = {
  ok: boolean; error?: string; suggestion?: string; choose?: LinkableStore[];
  sent?: number; failed?: number; url?: string; to?: string;
};

const getOnlineStoreAction = () => rpc<OnlineStoreState>("getOnlineStoreAction");
const checkStoreSlugAction = (s: string) => rpc<{ available: boolean; problem?: string; suggestion?: string }>("checkStoreSlugAction", s);
const createOnlineStoreAction = (slug: string, choice?: StoreChoice, plan?: PlanChoice) =>
  rpc<ActionResult>("createOnlineStoreAction", slug, choice, plan);
const syncOnlineStoreAction = () => rpc<ActionResult>("syncOnlineStoreAction");
const openStoreEditorAction = (path: string) => rpc<ActionResult>("openStoreEditorAction", path);
const requestOnlinePlanAction = (choice: PlanChoice) => rpc<ActionResult>("requestOnlinePlanAction", choice);
const withdrawOnlineRequestAction = () => rpc<ActionResult>("withdrawOnlineRequestAction");
const sendEmailConfirmationAction = () => rpc<ActionResult>("sendEmailConfirmationAction");

const openOutside = (url: string) => {
  if (window.electronAPI?.openExternal) void window.electronAPI.openExternal(url);
  else window.open(url, "_blank", "noopener");
};

type SlugCheck = { state: "idle" | "checking" | "ok" | "bad"; message?: string; suggestion?: string };

export default function SellOnline() {
  const [data, setData] = useState<OnlineStoreState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await getOnlineStoreAction());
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
      ) : (
        <>
          {data.configured && !data.email_verified && <ConfirmEmailCard onRecheck={reload} />}
          {!data.configured ? (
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
        </>
      )}
    </div>
  );
}

/**
 * Zapzetta finds the owner's account by email and signs them in by it, so the
 * address has to be proven theirs first. The server refuses without it; this
 * just says why and offers the link.
 */
function ConfirmEmailCard({ onRecheck }: { onRecheck: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const res = await sendEmailConfirmationAction();
      if (res.ok) toast.success(`Link sent to ${res.to}. Open it, then press "I've confirmed".`);
      else toast.error(res.error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="border-warning/40 bg-warning/5">
      <CardContent className="py-4 space-y-3">
        <div className="flex items-start gap-2 text-sm">
          <AlertTriangle className="size-4 text-warning shrink-0 mt-0.5" />
          <div>
            <div className="font-medium">Confirm your email first</div>
            <div className="text-muted-foreground">
              Your online store is tied to your email, so we need to know it&apos;s really yours before opening or managing it.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={send} disabled={busy}>
            {busy && <Loader2 className="size-4 animate-spin" />} Send confirmation link
          </Button>
          <Button size="sm" variant="outline" onClick={() => void onRecheck()}>I&apos;ve confirmed</Button>
        </div>
      </CardContent>
    </Card>
  );
}

function CreateCard({ data, onCreated }: { data: OnlineStoreState; onCreated: () => Promise<void> }) {
  const [slug, setSlug] = useState(data.suggested_slug);
  const [check, setCheck] = useState<SlugCheck>({ state: "idle" });
  const [busy, setBusy] = useState(false);
  // The owner already has stores on Zapzetta: which one should this shop use?
  const [existing, setExisting] = useState<LinkableStore[] | null>(null);
  const [plan, setPlan] = useState<PlanChoice | null>(
    data.plans[0] ? { plan_id: data.plans[0].id, period: "monthly" } : null,
  );

  // Checked as the owner types, a moment after they stop.
  useEffect(() => {
    const s = slug.trim().toLowerCase();
    if (!s) return;
    let live = true;
    const timer = setTimeout(async () => {
      setCheck({ state: "checking" });
      const r = await checkStoreSlugAction(s).catch(() => ({ available: false, problem: "Couldn't check right now." }) as Awaited<ReturnType<typeof checkStoreSlugAction>>);
      if (!live) return;
      setCheck(r.available ? { state: "ok" } : { state: "bad", message: r.problem ?? "That address is taken.", suggestion: r.suggestion });
    }, 450);
    return () => { live = false; clearTimeout(timer); };
  }, [slug]);

  const create = async (choice?: StoreChoice) => {
    setBusy(true);
    try {
      const r = await createOnlineStoreAction(slug.trim().toLowerCase(), choice, plan ?? undefined);
      if (!r.ok) {
        if (r.choose) return setExisting(r.choose);
        toast.error(r.error);
        if (r.suggestion) setCheck({ state: "bad", message: r.error, suggestion: r.suggestion });
        return;
      }
      toast.success(
        choice?.mode === "link"
          ? "Your Zapzetta store is now linked to this shop"
          : "Store created. It goes live once your payment is confirmed.",
      );
      setExisting(null);
      await onCreated();
    } finally {
      setBusy(false);
    }
  };

  if (existing) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Store className="size-5 text-primary" /> You already have stores on Zapzetta</CardTitle>
          <CardDescription>
            Use one of them for this shop, or create a new store at <b>{slug}.zapzetta.com</b>. Each branch can have its own store.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {existing.map((st) => (
            <div key={st.vendor_id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
              <div className="min-w-0">
                <div className="font-medium truncate">{st.name}</div>
                <div className="text-xs text-muted-foreground truncate">
                  {st.store_url.replace(/^https:\/\//, "")} · {st.status === "active" ? "Live" : "Not public yet"}
                </div>
              </div>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void create({ mode: "link", vendor_id: st.vendor_id })}>
                Use this store
              </Button>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            Linking keeps that store&apos;s address and whether it is live; its prices switch to {data.currency}.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button disabled={busy} onClick={() => void create({ mode: "create" })}>
              {busy ? <Loader2 className="size-4 me-1.5 animate-spin" /> : <Store className="size-4 me-1.5" />}
              Create a new store instead
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setExisting(null)}>Back</Button>
          </div>
        </CardContent>
      </Card>
    );
  }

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
          <li>Services, made-to-order items and deals are always available to order. Archived items and ones not sold at the till (like raw materials) are never listed.</li>
          <li>Your store goes live once Zapzetta confirms your payment for the plan you pick below.</li>
        </ul>
        {data.plans.length > 0 && <PlanPicker data={data} value={plan} onChange={setPlan} />}
        <Button onClick={() => void create()} disabled={busy || check.state !== "ok"}>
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
      const r = await syncOnlineStoreAction();
      if (!r.ok) return void toast.error(r.error);
      if (r.failed) toast.error(`${r.failed} product${r.failed === 1 ? "" : "s"} couldn't be sent: ${r.error ?? "unknown error"}`);
      else toast.success(`Sent ${r.sent} product${r.sent === 1 ? "" : "s"}`);
      await onChanged();
    } finally {
      setSyncing(false);
    }
  };

  const openEditor = async () => {
    setOpening(true);
    try {
      const r = await openStoreEditorAction("/vendor");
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
    pending: { label: "Waiting for approval", className: "bg-amber-500 hover:bg-amber-500", icon: Clock },
    paused: { label: "Paused", className: "bg-muted-foreground hover:bg-muted-foreground", icon: Clock },
    error: { label: "Needs attention", className: "bg-destructive hover:bg-destructive", icon: AlertTriangle },
  }[store.status];
  // Zapzetta tells "paused" and "plan ended" apart; the link holds both as paused.
  if (store.status === "paused" && data.online?.status === "expired") status.label = "Plan ended";
  if (store.status === "pending" && data.online && !data.online.open_request) status.label = "Not live yet";
  const StatusIcon = status.icon;

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2"><Store className="size-5 text-primary" /> {data.shop_name}</CardTitle>
            <CardDescription className="mt-1 flex items-center gap-1.5 break-all">
              <button type="button" onClick={() => openOutside(store.store_url)} className="text-primary underline-offset-2 hover:underline">{store.store_url}</button>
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
          <OnlinePlanSection data={data} onChanged={onChanged} />

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Stat label="Shown online" value={data.counts.shown} />
            <Stat label="Live on the store" value={data.counts.live} />
            <Stat label="Waiting to send" value={data.counts.queued} />
            <Stat label="Failed" value={data.counts.failing} tone={data.counts.failing ? "bad" : undefined} />
          </div>
          {data.counts.not_listable > 0 && (
            <p className="text-xs text-muted-foreground">
              {data.counts.not_listable} product{data.counts.not_listable === 1 ? " is" : "s are"} marked Show online but can&apos;t be listed
              (archived, or not sold at the till).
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

function money(amount: number, currency: string) {
  return `${currency} ${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

/** The plan + period choice for the online store, with what it costs. */
function PlanPicker({
  data,
  value,
  onChange,
}: {
  data: OnlineStoreState;
  value: PlanChoice | null;
  onChange: (v: PlanChoice) => void;
}) {
  const period = value?.period ?? "monthly";
  return (
    <div className="space-y-2">
      <Label>Plan</Label>
      <div className="inline-flex rounded-md border p-0.5 text-sm">
        {(["monthly", "yearly"] as const).map((p) => (
          <button
            key={p}
            type="button"
            className={`px-3 py-1 rounded ${period === p ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
            onClick={() => value && onChange({ ...value, period: p })}
          >
            {p === "monthly" ? "Monthly" : "Yearly"}
          </button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {data.plans.map((p) => {
          const chosen = value?.plan_id === p.id;
          const price = period === "yearly" ? p.yearly_price : p.monthly_price;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onChange({ plan_id: p.id, period })}
              className={`text-start rounded-lg border p-3 transition ${chosen ? "border-primary ring-2 ring-primary/30" : "hover:border-primary/50"}`}
            >
              <div className="font-medium">{p.name}</div>
              <div className="text-sm">
                {money(price, p.currency)} <span className="text-muted-foreground">/ {period === "yearly" ? "year" : "month"}</span>
              </div>
              {p.description && <div className="text-xs text-muted-foreground mt-1">{p.description}</div>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Where the store stands with Zapzetta's billing: waiting for the payment to
 * be confirmed, live until a date, or stopped — with the way forward for each.
 */
function OnlinePlanSection({ data, onChanged }: { data: OnlineStoreState; onChanged: () => Promise<void> }) {
  const online = data.online;
  const [plan, setPlan] = useState<PlanChoice | null>(
    online?.plan
      ? { plan_id: online.plan.id, period: online.period === "yearly" ? "yearly" : "monthly" }
      : data.plans[0]
        ? { plan_id: data.plans[0].id, period: "monthly" }
        : null,
  );
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);

  if (!online) {
    return (
      <p className="text-sm rounded-md border p-3 text-muted-foreground">
        Couldn&apos;t reach Zapzetta to check the store&apos;s plan right now.
        {data.store?.status !== "active" && " Your products wait here and are sent once it is live."}
      </p>
    );
  }

  const request = async () => {
    if (!plan) return;
    setBusy(true);
    try {
      const r = await requestOnlinePlanAction(plan);
      if (!r.ok) return void toast.error(r.error);
      toast.success("Payment request sent. Pay and send the receipt so it can be confirmed.");
      setPicking(false);
      await onChanged();
    } finally {
      setBusy(false);
    }
  };
  const withdraw = async () => {
    setBusy(true);
    try {
      const r = await withdrawOnlineRequestAction();
      if (!r.ok) return void toast.error(r.error);
      toast.success("Request withdrawn");
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  const req = online.open_request;
  const pay = data.payment;
  const picker = (
    <div className="space-y-3">
      <PlanPicker data={data} value={plan} onChange={setPlan} />
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={request} disabled={busy || !plan}>
          {busy && <Loader2 className="size-4 animate-spin" />} Send payment request
        </Button>
        {picking && <Button size="sm" variant="ghost" onClick={() => setPicking(false)}>Cancel</Button>}
      </div>
    </div>
  );

  if (req) {
    return (
      <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2 text-sm">
        <div className="font-medium">
          Waiting for your payment to be confirmed — {req.plan_name} ({req.period}), {money(req.amount_due, req.currency)}
        </div>
        <p>Your products wait here and go up the moment the store is approved.</p>
        {pay?.account_number ? (
          <p>
            Pay by EasyPaisa to <b>{pay.account_number}</b>
            {pay.account_title && <> ({pay.account_title})</>}
            {pay.whatsapp ? (
              <>, then send the receipt on{" "}
                <button type="button" className="underline" onClick={() => openOutside(`https://wa.me/${pay.whatsapp!.replace(/\D/g, "")}`)}>WhatsApp</button>.
              </>
            ) : (
              "."
            )}
          </p>
        ) : (
          <p>Contact support for how to pay.</p>
        )}
        <Button size="sm" variant="outline" onClick={withdraw} disabled={busy}>Withdraw request</Button>
      </div>
    );
  }

  if (online.status === "active") {
    return (
      <div className="text-sm text-muted-foreground space-y-2">
        <p>
          {online.plan ? `${online.plan.name} plan` : "Online store"}
          {online.active_until ? `, paid until ${fmtDate(online.active_until)}.` : "."}{" "}
          {!picking && (
            <button type="button" className="underline" onClick={() => setPicking(true)}>Renew or change plan</button>
          )}
        </p>
        {picking && picker}
      </div>
    );
  }

  return (
    <div className="rounded-md border p-3 space-y-3 text-sm">
      {online.rejected && (
        <p className="text-destructive">
          Your last payment request wasn&apos;t approved{online.rejected.reason ? `: ${online.rejected.reason}` : "."}
        </p>
      )}
      <p className="text-muted-foreground">
        {online.status === "paused"
          ? "The store is paused, so customers can't see it. Your products stay in step and come back when it resumes."
          : online.status === "expired"
            ? "The online store's plan has ended, so customers can't see it. Renew to bring it back."
            : "Pick a plan and send a payment request. The store goes live once the payment is confirmed."}
      </p>
      {online.status !== "paused" && (data.plans.length > 0 ? picker : <p className="text-muted-foreground">No plans are available right now. Please contact support.</p>)}
    </div>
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
