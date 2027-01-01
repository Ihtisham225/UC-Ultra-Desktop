import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useShop } from "@/contexts/ShopContext";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, ArrowUpDown, CheckCircle2, Copy, Gift, Globe, MessageCircle, Pause, Play, Printer, RotateCcw, Search, Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { printHtmlPage } from "@/lib/print-receipt";
import { whatsappHref, type SupportContact } from "@/lib/support-contact";
import { MAX_PAUSE_DAYS, PAUSE_DAYS_PER_YEAR, REFUND_WINDOW_DAYS, STATUS_LABEL, daysLeft, type BillingPeriod } from "@/lib/billing-rules";
import { PAYMENT_KIND_LABEL, buildSubscriptionReceiptHtml } from "@/lib/subscription-receipt";
import type { BillingOp, OpResult, PaymentRow, PublicPlan, RemoteAccount, RequestRow, SubscriptionAccount } from "@/lib/billing-account-types";
import { billingOpAction, getBillingPageAction, getOnlineAccountsAction, onlineBillingAction } from "@/lib/billingApi";
import type { BillingPage } from "@/lib/billingTypes";

/** The refusal's words. `in` (not `ok`) narrows the union — the desktop copy compiles with strict: false. */
const errorOf = (r: OpResult) => ("error" in r && r.error) || "Couldn't do that";

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—";
const money = (n: number, c = "PKR") => `${c === "PKR" ? "Rs" : c} ${Math.round(n).toLocaleString()}`;

const STATUS_TONE: Record<string, string> = {
  trial: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  active: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  cancelled: "bg-orange-500/10 text-orange-700 dark:text-orange-400",
  paused: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  expired: "bg-destructive/10 text-destructive",
};

function StatusPill({ status, label }: { status: string; label?: string }) {
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${STATUS_TONE[status] ?? "bg-muted"}`}>
      {label ?? STATUS_LABEL[status as keyof typeof STATUS_LABEL] ?? status}
    </span>
  );
}

type View = "subscriptions" | "details" | "payments" | "pay";

/**
 * One subscription on the page: a branch's UC Ultra plan, or its Zapzetta
 * online store (read live from Zapzetta). `shopId` is always the UC Ultra
 * branch — Zapzetta's changes go through it.
 */
type Acct = { key: string; shopId: string; branchName: string; account: SubscriptionAccount; href: string };

const isOnline = (a: Acct) => a.account.product === "zapzetta";
const titleOf = (a: Acct) => (isOnline(a) ? `Online store · ${a.account.subscription.plan.name}` : a.account.subscription.plan.name);
const subtitleOf = (a: Acct) => (isOnline(a) ? (a.account.address ?? a.branchName) : a.branchName);

/** Send an owner change to whichever app owns the subscription. */
function runOp(a: Acct, op: BillingOp): Promise<OpResult> {
  return isOnline(a) ? onlineBillingAction(a.shopId, op) : billingOpAction(a.shopId, op);
}

/**
 * Billing, in four screens sharing one load: every subscription as a list,
 * one subscription's details, every payment and refund, and how to pay. Each
 * branch's UC Ultra plan is billed here; its online store is billed on
 * Zapzetta and read live from there, with the same buttons.
 */
export default function BillingClient({ view, shopId, product, contact }: {
  view: View;
  shopId?: string;
  product?: "ucultra" | "zapzetta";
  contact: SupportContact;
}) {
  const { user } = useAuth();
  const [data, setData] = useState<BillingPage | null>(null);
  const [remote, setRemote] = useState<Record<string, RemoteAccount> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    // Zapzetta's half is fetched alongside, so a slow or unreachable Zapzetta
    // never holds up the branch's own plan.
    getOnlineAccountsAction().then(setRemote).catch(() => setRemote({}));
    try {
      setData(await getBillingPageAction());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const accts = useMemo<Acct[]>(() => {
    if (!data) return [];
    const out: Acct[] = [];
    for (const b of data.branches) {
      out.push({ key: `uc:${b.shop_id}`, shopId: b.shop_id, branchName: b.shop_name, account: b, href: `/billing/${b.shop_id}` });
      const r = remote?.[b.shop_id];
      if (r?.state === "ok") out.push({ key: `zz:${b.shop_id}`, shopId: b.shop_id, branchName: b.shop_name, account: r.account, href: `/billing/${b.shop_id}/online` });
    }
    return out;
  }, [data, remote]);

  const email = user?.email ?? "";
  let body: ReactNode = null;
  if (data && data.branches.length === 0) {
    body = (
      <div className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">
        Only a store&apos;s owner can see and manage its subscription. Ask the owner of this store.
      </div>
    );
  } else if (data) {
    if (view === "subscriptions") body = <SubscriptionList data={data} accts={accts} remote={remote} />;
    else if (view === "payments") body = <PaymentsView accts={accts} email={email} contact={contact} onChange={load} />;
    else if (view === "pay") body = <HowToPay accts={accts} contact={contact} email={email} onChange={load} />;
    else {
      const key = `${product === "zapzetta" ? "zz" : "uc"}:${shopId}`;
      const a = accts.find((x) => x.key === key);
      const r = product === "zapzetta" && shopId ? remote?.[shopId] : undefined;
      body = a ? (
        <Details acct={a} contact={contact} email={email} onChange={load} />
      ) : product === "zapzetta" && !remote ? (
        <div className="text-sm text-muted-foreground py-10">Asking Zapzetta…</div>
      ) : r && r.state !== "ok" ? (
        <RemoteProblem r={r} />
      ) : (
        <div className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">
          This subscription isn&apos;t one of yours. <Link to="/billing" className="underline">Back to subscriptions</Link>
        </div>
      );
    }
  }

  return (
    <div className="space-y-6">
      {error && <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">{error}</div>}
      {!data && !error && <div className="text-sm text-muted-foreground py-10">Loading…</div>}
      {body}
    </div>
  );
}

function RemoteProblem({ r }: { r: Exclude<RemoteAccount, { state: "ok" }> }) {
  return (
    <div className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground space-y-2">
      {r.state === "unconfirmed" ? (
        <p>Confirm your email (Settings → Sign-in methods) to see and manage your online store&apos;s plan here.</p>
      ) : r.state === "not_owner" ? (
        <p>This online store&apos;s plan is managed by its owner on Zapzetta, and your email isn&apos;t an owner there.</p>
      ) : (
        <p>Couldn&apos;t reach Zapzetta right now. Your UC Ultra plan isn&apos;t affected — try again in a moment.</p>
      )}
      <Link to="/billing" className="underline">Back to subscriptions</Link>
    </div>
  );
}

// ── Subscriptions list ──────────────────────────────────────────────────────

type ListRow = {
  key: string;
  name: string;
  sub: string;
  online: boolean;
  status: string;
  statusLabel: string;
  price: string;
  dateLabel: string;
  date: string | null;
  href: string;
  note?: string;
  /** Rows whose page works on the open branch (Sell online): switch first. */
  switchTo?: string;
};

const ONLINE_LABEL: Record<string, string> = {
  active: "Active",
  pending: "Waiting for approval",
  paused: "Not live",
  error: "Needs attention",
};
const ONLINE_TONE: Record<string, string> = { active: "active", pending: "trial", paused: "expired", error: "expired" };

function renewalPrice(sub: SubscriptionAccount["subscription"]) {
  if (sub.status === "trial" || sub.status === "expired") return "—";
  const per = sub.period ?? "monthly";
  const amt = sub.price ?? (per === "yearly" ? sub.plan.yearly_price : sub.plan.monthly_price);
  return `${money(amt, sub.plan.currency)} / ${per === "yearly" ? "year" : "month"}`;
}

function dateLabelFor(sub: SubscriptionAccount["subscription"]) {
  switch (sub.status) {
    case "trial": return "Trial ends";
    case "active": return "Paid until";
    case "cancelled": return "Ends";
    case "paused": return "Paused until";
    default: return "Ended";
  }
}

function SubscriptionList({ data, accts, remote }: { data: BillingPage; accts: Acct[]; remote: Record<string, RemoteAccount> | null }) {
  const { setCurrentShopId } = useShop();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ by: "name" | "date"; dir: 1 | -1 }>({ by: "date", dir: 1 });
  const rows = useMemo(() => {
    const out: ListRow[] = accts.map((a) => {
      const s = a.account.subscription;
      return {
        key: a.key,
        name: titleOf(a),
        sub: subtitleOf(a),
        online: isOnline(a),
        status: s.status,
        statusLabel: STATUS_LABEL[s.status as keyof typeof STATUS_LABEL] ?? s.status,
        price: renewalPrice(s),
        dateLabel: dateLabelFor(s),
        date: s.status === "paused" ? s.pause_until : s.access_ends_at,
        href: a.href,
      };
    });
    // Stores Zapzetta didn't answer for (yet): show what UC Ultra knows.
    for (const b of data.branches) {
      const o = b.online_store;
      if (!o || remote?.[b.shop_id]?.state === "ok") continue;
      const r = remote?.[b.shop_id];
      out.push({
        key: `zz:${b.shop_id}`,
        name: "Online store",
        sub: o.slug ? `${o.slug}.zapzetta.com` : b.shop_name,
        online: true,
        status: ONLINE_TONE[o.status] ?? "expired",
        statusLabel: ONLINE_LABEL[o.status] ?? o.status,
        price: "Billed on Zapzetta",
        dateLabel: o.status === "active" ? "Paid until" : "",
        date: o.status === "active" ? o.addon_until : null,
        href: "/sell-online",
        switchTo: b.shop_id,
        note: !remote ? "Asking Zapzetta…" : r?.state === "unconfirmed" ? "Confirm your email to manage it here" : r?.state === "not_owner" ? "Managed by the store's owner on Zapzetta" : r?.state === "unreachable" ? "Couldn't reach Zapzetta right now" : undefined,
      });
    }
    const needle = q.trim().toLowerCase();
    const shown = needle ? out.filter((r) => `${r.name} ${r.sub} ${r.statusLabel}`.toLowerCase().includes(needle)) : out;
    return [...shown].sort((x, y) => {
      if (sort.by === "name") return x.name.localeCompare(y.name) * sort.dir;
      const dx = x.date ? Date.parse(x.date) : Infinity, dy = y.date ? Date.parse(y.date) : Infinity;
      return (dx - dy) * sort.dir;
    });
  }, [data, accts, remote, q, sort]);

  const toggle = (by: "name" | "date") => setSort((s) => ({ by, dir: s.by === by ? (s.dir === 1 ? -1 : 1) : 1 }));

  return (
    <>
      <div className="rounded-2xl border bg-card overflow-hidden">
        <div className="p-4 border-b">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="ps-9 rounded-full" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="text-start font-medium px-5 py-3">
                  <button className="inline-flex items-center gap-1" onClick={() => toggle("name")}>Subscription <ArrowUpDown className="size-3.5" /></button>
                </th>
                <th className="text-start font-medium px-5 py-3">Status</th>
                <th className="text-start font-medium px-5 py-3">Renewal price</th>
                <th className="text-start font-medium px-5 py-3">
                  <button className="inline-flex items-center gap-1" onClick={() => toggle("date")}>Billing date <ArrowUpDown className="size-3.5" /></button>
                </th>
                <th className="px-5 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-b last:border-0">
                  <td className="px-5 py-4">
                    <div className="font-semibold flex items-center gap-1.5">
                      {r.online && <Globe className="size-3.5 text-muted-foreground" />}
                      {r.name}
                    </div>
                    <div className="text-muted-foreground">{r.sub}</div>
                    {r.note && <div className="text-xs text-muted-foreground mt-0.5">{r.note}</div>}
                  </td>
                  <td className="px-5 py-4"><StatusPill status={r.status} label={r.statusLabel} /></td>
                  <td className="px-5 py-4 whitespace-nowrap">{r.price}</td>
                  <td className="px-5 py-4 whitespace-nowrap">
                    {r.dateLabel && <div className="text-xs text-muted-foreground">{r.dateLabel}</div>}
                    {day(r.date)}
                  </td>
                  <td className="px-5 py-4 text-end">
                    {r.switchTo && r.switchTo !== data.current_shop_id ? (
                      // Sell online works on the open branch: switch to this one first.
                      <Button size="sm" onClick={async () => {
                        try {
                          await setCurrentShopId(r.switchTo!);
                          navigate(r.href);
                        } catch (e) {
                          toast.error((e as Error).message);
                        }
                      }}>Manage</Button>
                    ) : (
                      <Button asChild size="sm"><Link to={r.href}>Manage</Link></Button>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr><td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">Nothing matches.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <PolicyNote />
    </>
  );
}

function PolicyNote() {
  return (
    <p className="text-xs text-muted-foreground">
      Refunds: the first payment for a plan, within {REFUND_WINDOW_DAYS} days, once a year. See our{" "}
      <Link to="/refund-policy" className="underline">Refund Policy</Link> and <Link to="/terms" className="underline">Terms</Link>.
    </p>
  );
}

// ── One subscription ────────────────────────────────────────────────────────

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-4 border-b last:border-0">
      <div className="text-muted-foreground">{label}</div>
      <div className="text-end">{children}</div>
    </div>
  );
}

function Details({ acct: a, contact, email, onChange }: { acct: Acct; contact: SupportContact; email: string; onChange: () => void }) {
  const b = a.account;
  const sub = b.subscription;
  const online = isOnline(a);
  const [choose, setChoose] = useState(false);
  const [pause, setPause] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = b.requests.find((r) => r.status === "pending" && r.kind !== "refund");
  const left = daysLeft(sub.access_ends_at ? new Date(sub.access_ends_at) : null, new Date());
  const per = sub.period ?? "monthly";
  const renewAmount = sub.price ?? (per === "yearly" ? sub.plan.yearly_price : sub.plan.monthly_price);
  const closes = online ? "Your online store goes offline" : "The paid screens close";

  const run = async (op: BillingOp, done: string) => {
    setBusy(true);
    try {
      const r = await runOp(a, op);
      if (!r.ok) toast.error(errorOf(r));
      else { toast.success(done); onChange(); }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const banner = (() => {
    switch (sub.status) {
      case "trial":
        return { tone: "amber", icon: Gift, title: `Free trial — ${left} day${left === 1 ? "" : "s"} left`, text: `Ends on ${day(sub.access_ends_at)}. Choose a plan to keep it going after that.`, action: "Choose a plan" };
      case "active":
        return { tone: "emerald", icon: CheckCircle2, title: "Your plan is active", text: `Paid until ${day(sub.access_ends_at)} (${left} day${left === 1 ? "" : "s"} left). Renewing for ${per === "yearly" ? "1 year" : "1 month"} costs ${money(renewAmount, sub.plan.currency)} and adds it after your paid time.`, action: "Renew" };
      case "cancelled":
        return { tone: "orange", icon: AlertTriangle, title: "Cancelled — ends at period end", text: `Everything stays open until ${day(sub.access_ends_at)}. You can undo this until then.`, action: null };
      case "paused":
        return { tone: "sky", icon: Pause, title: "Paused", text: `Until ${day(sub.pause_until)}. ${sub.paused_days_left ?? 0} paid day${sub.paused_days_left === 1 ? "" : "s"} are kept and added back when it resumes.`, action: null };
      default:
        return { tone: "red", icon: AlertTriangle, title: "Not active", text: `${closes}. Your data is kept — renew to open it again.`, action: "Renew" };
    }
  })();
  const TONES: Record<string, string> = {
    amber: "bg-amber-500/10", emerald: "bg-emerald-500/10", orange: "bg-orange-500/10", sky: "bg-sky-500/10", red: "bg-destructive/10",
  };
  const ICON_TONES: Record<string, string> = {
    amber: "text-amber-600", emerald: "text-emerald-600", orange: "text-orange-600", sky: "text-sky-600", red: "text-destructive",
  };
  const BannerIcon = banner.icon;
  const myPayments = b.payments.slice(0, 5).map((p) => ({ p, a }));

  return (
    <>
      <div>
        <Button asChild variant="ghost" size="sm" className="mb-2 -ms-2">
          <Link to="/billing"><ArrowLeft className="size-4 me-1 rtl-flip" /> Subscriptions</Link>
        </Button>
        <h2 className="text-2xl font-bold">Subscription details</h2>
      </div>

      <div className="rounded-2xl border bg-card p-6 space-y-5 max-w-3xl">
        <div>
          <div className="text-xl font-semibold flex items-center gap-2">{online && <Globe className="size-5 text-muted-foreground" />}{titleOf(a)}</div>
          <div className="text-muted-foreground">{online ? `${a.branchName} · ${subtitleOf(a)} · billed on Zapzetta` : a.branchName}</div>
        </div>

        <div className={`rounded-2xl p-5 flex gap-3 ${TONES[banner.tone]}`}>
          <BannerIcon className={`size-6 shrink-0 ${ICON_TONES[banner.tone]}`} />
          <div className="space-y-3">
            <div>
              <div className="font-semibold">{banner.title}</div>
              <div className="text-sm mt-1">{banner.text}</div>
            </div>
            {banner.action && !pending && (
              <Button onClick={() => setChoose(true)} disabled={busy} className="rounded-full">{banner.action}</Button>
            )}
            {sub.status === "paused" && (
              <Button variant="outline" className="rounded-full" disabled={busy} onClick={() => run({ op: "resume" }, "Resumed")}>
                <Play className="size-4 me-1.5" /> Resume now
              </Button>
            )}
            {sub.status === "cancelled" && (
              <Button variant="outline" className="rounded-full" disabled={busy} onClick={() => run({ op: "undo_cancel" }, "Cancellation undone")}>
                <RotateCcw className="size-4 me-1.5" /> Undo cancel
              </Button>
            )}
          </div>
        </div>

        {pending && (
          <PendingPayment request={pending} acct={a} contact={contact} email={email} busy={busy}
            onWithdraw={() => run({ op: "withdraw", request_id: pending.id }, "Request withdrawn")} />
        )}
        {b.requests.filter((r) => r.status === "rejected").slice(0, 1).map((r) => (
          <div key={r.id} className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
            Your last request ({day(r.created_at)}) wasn&apos;t approved: {r.decision_note}
          </div>
        ))}
        {b.requests.filter((r) => r.kind === "refund" && r.status === "pending").map((r) => (
          <div key={r.id} className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm flex items-center justify-between gap-2">
            <span>Refund of {money(r.amount_due ?? 0)} requested on {day(r.created_at)} — waiting for us.</span>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => run({ op: "withdraw", request_id: r.id }, "Refund request withdrawn")}>Withdraw</Button>
          </div>
        ))}

        <div>
          <DetailRow label="Status"><StatusPill status={sub.status} /></DetailRow>
          <DetailRow label={dateLabelFor(sub)}>{day(sub.status === "paused" ? sub.pause_until : sub.access_ends_at)}</DetailRow>
          <DetailRow label="Renewal price">{renewalPrice(sub)}</DetailRow>
          <DetailRow label="Subscription ID">
            <button
              className="inline-flex items-center gap-1.5 font-mono text-sm"
              onClick={() => navigator.clipboard.writeText(sub.id).then(() => toast.success("Copied"))}
            >
              <Copy className="size-3.5" /> {sub.id.slice(0, 8).toUpperCase()}
            </button>
          </DetailRow>
          <DetailRow label="Billing period">
            <span className="inline-flex items-center gap-3">
              {sub.period ? (sub.period === "yearly" ? "1 year" : "1 month") : "—"}
              {sub.status !== "paused" && !pending && (
                <Button size="sm" variant="outline" className="rounded-full" onClick={() => setChoose(true)}>Change</Button>
              )}
            </span>
          </DetailRow>
          {sub.pending_plan && (
            <DetailRow label="Next plan">
              <span className="inline-flex items-center gap-3">
                {sub.pending_plan.name}, when this period ends
                <button className="underline text-muted-foreground text-sm" disabled={busy}
                  onClick={() => run({ op: "downgrade", plan_id: null }, "Kept your current plan")}>Keep current</button>
              </span>
            </DetailRow>
          )}
          {b.limits.filter((l) => sub.plan.limits[l.key] != null).map((l) => (
            <DetailRow key={l.key} label={l.label}>
              <span className="tabular-nums">{b.usage[l.key] ?? 0} of {sub.plan.limits[l.key]} used</span>
            </DetailRow>
          ))}
        </div>

        {sub.status !== "paused" && !pending && (
          <p className="text-sm text-muted-foreground">
            Need more? <button className="text-primary underline-offset-2 hover:underline" onClick={() => setChoose(true)}>Upgrade to a higher plan.</button>
          </p>
        )}

        <div className="flex flex-wrap gap-2 pt-2">
          {sub.status === "active" && (
            <Button variant="outline" className="rounded-full" disabled={busy || !b.can_pause.ok} title={b.can_pause.reason ?? undefined} onClick={() => setPause(true)}>
              <Pause className="size-4 me-1.5" /> Pause subscription
            </Button>
          )}
          {sub.status === "active" && (
            <Button variant="outline" className="rounded-full text-destructive hover:text-destructive" disabled={busy} onClick={() => {
              if (confirm(`Cancel? Everything keeps working until ${day(sub.access_ends_at)}; then ${closes.toLowerCase()}. Your data is never deleted.`))
                run({ op: "cancel" }, "Cancelled at period end");
            }}>
              Cancel subscription
            </Button>
          )}
          {online && (
            <Button asChild variant="ghost" className="rounded-full">
              <Link to="/sell-online">Store settings</Link>
            </Button>
          )}
          {sub.status === "active" && !b.can_pause.ok && b.can_pause.reason && (
            <p className="text-xs text-muted-foreground w-full">Pause: {b.can_pause.reason}</p>
          )}
        </div>
      </div>

      {b.payments.length > 0 && (
        <div className="max-w-3xl">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-semibold">Recent payments</h2>
            <Link to="/billing/payments" className="text-sm text-primary">All payments</Link>
          </div>
          <PaymentTable rows={myPayments} email={email} contact={contact} />
        </div>
      )}

      {choose && <ChoosePlanDialog acct={a} onClose={() => setChoose(false)} onDone={() => { setChoose(false); onChange(); }} />}
      {pause && <PauseDialog acct={a} onClose={() => setPause(false)} onDone={() => { setPause(false); onChange(); }} />}
    </>
  );
}

function PendingPayment({ request: r, acct: a, contact, email, busy, onWithdraw }: {
  request: RequestRow;
  acct: Acct;
  contact: SupportContact;
  email: string;
  busy: boolean;
  onWithdraw: () => void;
}) {
  const pay = a.account.pay_to;
  const what = r.kind === "upgrade" ? `upgrade to ${r.plan_name}` : r.kind === "renew" ? `renew ${r.plan_name} (${r.period})` : `start ${r.plan_name} (${r.period})`;
  const forWhat = isOnline(a) ? `my online store ${a.account.address ?? ""}`.trim() : "my store";
  const msg = `Assalam o Alaikum, I want to ${what} for ${forWhat}.\nStore: ${a.branchName}\nEmail: ${email}\nAmount: ${money(r.amount_due ?? 0)}\nI have sent the payment to ${isOnline(a) ? "EasyPaisa" : "Raast ID"} ${pay.account_number ?? ""}. Receipt attached.`;
  const wa = whatsappHref(pay.whatsapp || contact.whatsapp, msg);
  return (
    <div className="rounded-xl border-2 border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-semibold">Waiting for your payment — {money(r.amount_due ?? 0)}</div>
          <div className="text-sm text-muted-foreground">
            To {what}{isOnline(a) ? " (online store)" : ""} for {a.branchName}. Requested {day(r.created_at)}. Nothing changes until we confirm the money.
          </div>
        </div>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onWithdraw}>Withdraw</Button>
      </div>
      {pay.account_number ? (
        <ol className="text-sm list-decimal list-inside space-y-1">
          <li>Send <strong>{money(r.amount_due ?? 0)}</strong> {isOnline(a) ? "by EasyPaisa to" : "to Raast ID"}{" "}
            <span className="font-mono">{pay.account_number}</span>
            <button className="mx-1 align-middle" onClick={() => navigator.clipboard.writeText(pay.account_number!).then(() => toast.success("Copied"))}><Copy className="inline size-3.5" /></button>
            {pay.account_title ? `(${pay.account_title}).` : ""}</li>
          <li>Send us the receipt on WhatsApp — the message is written for you.</li>
        </ol>
      ) : (
        <p className="text-sm">Contact support on WhatsApp for how to pay.</p>
      )}
      {wa && (
        <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white">
          <a href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle className="size-4 mr-1.5" /> Send receipt on WhatsApp</a>
        </Button>
      )}
    </div>
  );
}

// ── Payments and refunds ────────────────────────────────────────────────────

type PayRow = { p: PaymentRow; a: Acct };

function PaymentTable({ rows, email, contact, onRefund }: {
  rows: PayRow[];
  email: string;
  contact: SupportContact;
  onRefund?: (r: PayRow) => void;
}) {
  const print = ({ p, a }: PayRow) =>
    printHtmlPage(buildSubscriptionReceiptHtml({
      ...p,
      shop_name: isOnline(a) ? `${a.branchName} — online store` : a.branchName,
      owner_email: email || null,
      issuer: { name: isOnline(a) ? "Zapzetta" : contact.companyName, email: contact.email, phone: contact.whatsapp },
    }));
  return (
    <div className="overflow-x-auto rounded-2xl border bg-card">
      <table className="w-full text-sm">
        <thead className="text-muted-foreground">
          <tr className="border-b">
            <th className="text-start font-medium px-5 py-3">Receipt</th>
            <th className="text-start font-medium px-5 py-3">Subscription</th>
            <th className="text-start font-medium px-5 py-3">Covers</th>
            <th className="text-start font-medium px-5 py-3">Paid at</th>
            <th className="text-end font-medium px-5 py-3">Amount</th>
            <th className="px-5 py-3" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.a.key}:${r.p.id}`} className="border-b last:border-0">
              <td className="px-5 py-4 font-mono text-xs font-semibold whitespace-nowrap">{r.p.receipt_number}</td>
              <td className="px-5 py-4">
                <div className="flex items-center gap-1.5">
                  {isOnline(r.a) && <Globe className="size-3.5 text-muted-foreground" />}
                  {PAYMENT_KIND_LABEL[r.p.kind] ?? r.p.kind} · {r.p.plan_name}
                </div>
                <div className="text-muted-foreground">{isOnline(r.a) ? `${r.a.branchName} · online store` : r.a.branchName}</div>
              </td>
              <td className="px-5 py-4 whitespace-nowrap text-muted-foreground">{day(r.p.period_start)} – {day(r.p.period_end)}</td>
              <td className="px-5 py-4 whitespace-nowrap">{day(r.p.approved_at)}</td>
              <td className="px-5 py-4 text-end tabular-nums whitespace-nowrap">
                {money(r.p.amount, r.p.currency)}
                {r.p.refunded_at && <div className="text-xs text-destructive">Refunded {day(r.p.refunded_at)}</div>}
              </td>
              <td className="px-5 py-4 text-end whitespace-nowrap">
                {onRefund && r.p.refundable && <Button size="sm" variant="ghost" onClick={() => onRefund(r)}>Refund</Button>}
                <Button size="sm" variant="ghost" title="Print receipt" onClick={() => print(r)}><Printer className="size-4" /></Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PaymentsView({ accts, email, contact, onChange }: { accts: Acct[]; email: string; contact: SupportContact; onChange: () => void }) {
  const [tab, setTab] = useState<"payments" | "refunds">("payments");
  const [q, setQ] = useState("");
  const [refundFor, setRefundFor] = useState<PayRow | null>(null);
  const needle = q.trim().toLowerCase();
  const match = (text: string) => !needle || text.toLowerCase().includes(needle);

  const payments: PayRow[] = accts
    .flatMap((a) => a.account.payments.map((p) => ({ p, a })))
    .filter(({ p, a }) => match(`${p.receipt_number} ${p.plan_name} ${a.branchName} ${subtitleOf(a)} ${p.reference ?? ""}`))
    .sort((x, y) => Date.parse(y.p.approved_at) - Date.parse(x.p.approved_at));

  const refunds = accts
    .flatMap((a) => [
      ...a.account.payments.filter((p) => p.refunded_at).map((p) => ({
        key: `${a.key}:${p.id}`, a, date: p.refunded_at!, what: `${p.plan_name} — ${p.receipt_number}`,
        amount: p.refund_amount ?? p.amount, currency: p.currency, status: "Refunded", tone: "active",
      })),
      ...a.account.requests.filter((r) => r.kind === "refund" && r.status !== "approved").map((r) => ({
        key: `${a.key}:${r.id}`, a, date: r.created_at, what: r.plan_name ?? "Refund", amount: r.amount_due ?? 0, currency: "PKR",
        status: r.status === "pending" ? "Waiting" : r.status === "rejected" ? `Not approved${r.decision_note ? `: ${r.decision_note}` : ""}` : r.status,
        tone: r.status === "pending" ? "trial" : "expired",
      })),
    ])
    .filter((r) => match(`${r.what} ${r.a.branchName}`))
    .sort((x, y) => Date.parse(y.date) - Date.parse(x.date));

  return (
    <>
      <div className="rounded-2xl border bg-card overflow-hidden">
        <div className="flex gap-6 border-b px-5">
          {(["payments", "refunds"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`py-3 text-sm border-b-2 -mb-px ${tab === t ? "border-primary text-primary font-semibold" : "border-transparent text-muted-foreground"}`}>
              {t === "payments" ? "Payment history" : "Refund history"}
            </button>
          ))}
        </div>
        <div className="p-4">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by receipt, plan or branch" className="ps-9 rounded-full" />
          </div>
        </div>
      </div>

      {tab === "payments" && (
        payments.length
          ? <PaymentTable rows={payments} email={email} contact={contact} onRefund={(r) => setRefundFor(r)} />
          : <Empty text={needle ? "Nothing matches." : "No payments yet."} />
      )}
      {tab === "refunds" && (
        refunds.length ? (
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b">
                  <th className="text-start font-medium px-5 py-3">Date</th>
                  <th className="text-start font-medium px-5 py-3">For</th>
                  <th className="text-start font-medium px-5 py-3">Status</th>
                  <th className="text-end font-medium px-5 py-3">Amount</th>
                </tr>
              </thead>
              <tbody>
                {refunds.map((r) => (
                  <tr key={r.key} className="border-b last:border-0">
                    <td className="px-5 py-4 whitespace-nowrap">{day(r.date)}</td>
                    <td className="px-5 py-4"><div>{r.what}</div><div className="text-muted-foreground">{isOnline(r.a) ? `${r.a.branchName} · online store` : r.a.branchName}</div></td>
                    <td className="px-5 py-4"><StatusPill status={r.tone} label={r.status} /></td>
                    <td className="px-5 py-4 text-end tabular-nums">{money(r.amount, r.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty text="No refunds." />
      )}
      <PolicyNote />
      {refundFor && (
        <RefundDialog row={refundFor} onClose={() => setRefundFor(null)}
          onDone={() => { setRefundFor(null); onChange(); }} />
      )}
    </>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-2xl border bg-card p-10 text-center text-sm text-muted-foreground">{text}</div>;
}

// ── How to pay ──────────────────────────────────────────────────────────────

function HowToPay({ accts, contact, email, onChange }: { accts: Acct[]; contact: SupportContact; email: string; onChange: () => void }) {
  const waiting = accts.flatMap((a) =>
    a.account.requests.filter((r) => r.status === "pending" && r.kind !== "refund").map((r) => ({ r, a })),
  );
  const total = waiting.reduce((s, { r }) => s + (r.amount_due ?? 0), 0);
  const pay = accts.find((a) => !isOnline(a))?.account.pay_to ?? { account_number: null, account_title: null, whatsapp: contact.whatsapp };
  const [busy, setBusy] = useState(false);
  return (
    <>
      <div className="flex justify-end -mb-2">
        <div className="rounded-full border bg-card px-4 py-2 text-sm flex items-center gap-2">
          <Wallet className="size-4" /> Waiting to be paid: <strong className="tabular-nums">{money(total)}</strong>
        </div>
      </div>

      <div className="rounded-2xl border bg-card p-5 flex items-center gap-3">
        <CheckCircle2 className="size-6 text-emerald-600 shrink-0" />
        <div className="text-sm">
          You pay by <strong>Raast</strong> and send us the receipt on WhatsApp. Nothing is charged automatically —
          a plan only starts or renews when you ask and we confirm the money.
        </div>
      </div>

      {pay.account_number && (
        <div className="rounded-2xl border bg-card overflow-hidden">
          <div className="px-5 py-4 border-b font-semibold">Payment method</div>
          <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-lg bg-emerald-600 text-white grid place-items-center font-bold text-xs">Raast</div>
              <div>
                <div className="font-mono font-semibold">{pay.account_number}</div>
                <div className="text-sm text-muted-foreground">Raast ID{pay.account_title ? ` · ${pay.account_title}` : ""}</div>
              </div>
            </div>
            <Button variant="outline" className="rounded-full" onClick={() => navigator.clipboard.writeText(pay.account_number!).then(() => toast.success("Number copied"))}>
              <Copy className="size-4 me-1.5" /> Copy number
            </Button>
          </div>
          {(pay.whatsapp || contact.whatsapp) && (
            <div className="px-5 py-4 border-t flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-lg bg-[#25D366] text-white grid place-items-center"><MessageCircle className="size-5" /></div>
                <div>
                  <div className="font-semibold">Send the receipt</div>
                  <div className="text-sm text-muted-foreground">WhatsApp {pay.whatsapp || contact.whatsapp}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="rounded-2xl border bg-card p-5">
        <div className="font-semibold mb-3">Steps</div>
        <ol className="text-sm list-decimal ps-5 space-y-1.5">
          <li>Open the subscription on <Link to="/billing" className="underline">Subscriptions</Link> and press Renew or Choose a plan. That tells us how much to expect.</li>
          <li>Send the amount by Raast{pay.account_number ? <> to Raast ID <span className="font-mono">{pay.account_number}</span></> : null}.</li>
          <li>Send the receipt on WhatsApp — the message is written for you on the request.</li>
          <li>We confirm the money and your plan starts. You get a numbered receipt in Payment history.</li>
        </ol>
        <p className="text-xs text-muted-foreground mt-3">An online store is billed by Zapzetta; its request shows the account to pay there.</p>
      </div>

      {waiting.length > 0 && (
        <div className="space-y-3">
          <h2 className="font-semibold">Waiting for your payment</h2>
          {waiting.map(({ r, a }) => (
            <PendingPayment key={`${a.key}:${r.id}`} request={r} acct={a} contact={contact} email={email} busy={busy}
              onWithdraw={async () => {
                setBusy(true);
                const res = await runOp(a, { op: "withdraw", request_id: r.id });
                setBusy(false);
                if (!res.ok) toast.error(errorOf(res)); else { toast.success("Request withdrawn"); onChange(); }
              }} />
          ))}
        </div>
      )}
    </>
  );
}

function ChoosePlanDialog({ acct: a, onClose, onDone }: { acct: Acct; onClose: () => void; onDone: () => void }) {
  const sub = a.account.subscription;
  const plans = a.account.plans;
  const paidUp = sub.status === "active" || sub.status === "cancelled";
  const [period, setPeriod] = useState<BillingPeriod>((sub.period as BillingPeriod) ?? "monthly");
  const [busy, setBusy] = useState(false);
  // Include the current plan even if it was hidden later, so a renewal is always possible.
  const list = useMemo(() => {
    const has = plans.some((p) => p.id === sub.plan.id);
    return has ? plans : [{ ...sub.plan, description: null } as PublicPlan, ...plans];
  }, [plans, sub.plan]);
  const curPrice = (p: { monthly_price: number; yearly_price: number }) => (period === "yearly" ? p.yearly_price : p.monthly_price);
  // Upgrades and downgrades are judged in the period already paid for.
  const subPeriod: BillingPeriod = (sub.period as BillingPeriod) ?? "monthly";
  const inSubPeriod = (p: { monthly_price: number; yearly_price: number }) => (subPeriod === "yearly" ? p.yearly_price : p.monthly_price);
  const currentBase = sub.price ?? inSubPeriod(sub.plan);
  const isCheaper = (plan: PublicPlan) => paidUp && plan.id !== sub.plan.id && inSubPeriod(plan) < currentBase;

  const pick = async (plan: PublicPlan) => {
    setBusy(true);
    try {
      const cheaper = isCheaper(plan);
      const r = await runOp(a, cheaper ? { op: "downgrade", plan_id: plan.id } : { op: "request_payment", plan_id: plan.id, period });
      if (!r.ok) return toast.error(errorOf(r));
      toast.success(cheaper ? `Moves to ${plan.name} when this period ends` : "Request sent — pay and send the receipt");
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Choose a plan for {isOnline(a) ? `${a.branchName}'s online store` : a.branchName}</DialogTitle>
          <DialogDescription>
            {paidUp
              ? "Renewing adds a period after your paid time. A dearer plan starts now — you pay only the difference for the days left. A cheaper one starts when this period ends."
              : "Your plan starts as soon as we confirm the payment."}
            {paidUp && " An upgrade is charged for the period you're on now."}
          </DialogDescription>
        </DialogHeader>
        <div className="inline-flex rounded-lg border p-0.5 self-start">
          {(["monthly", "yearly"] as const).map((p) => (
            <button key={p} onClick={() => setPeriod(p)}
              className={`px-3 py-1 text-sm rounded-md ${period === p ? "bg-primary text-primary-foreground" : ""}`}>
              {p === "monthly" ? "Monthly" : "Yearly"}
            </button>
          ))}
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          {list.map((plan) => {
            const current = plan.id === sub.plan.id;
            const cheaper = isCheaper(plan);
            const label = current ? (paidUp ? "Renew" : "Choose") : cheaper ? "Switch at period end" : paidUp ? "Upgrade" : "Choose";
            return (
              <div key={plan.id} className={`rounded-xl border-2 p-4 ${current ? "border-primary" : ""}`}>
                <div className="flex items-center justify-between">
                  <div className="font-semibold">{plan.name}</div>
                  {current && <span className="text-xs text-primary font-semibold">Current</span>}
                </div>
                <div className="text-2xl font-bold mt-1">{money(curPrice(plan), plan.currency)}<span className="text-sm font-normal text-muted-foreground"> / {period === "yearly" ? "year" : "month"}</span></div>
                {plan.description && <p className="text-sm text-muted-foreground mt-1">{plan.description}</p>}
                {Object.entries(plan.limits).filter(([, v]) => v != null).length > 0 && (
                  <ul className="text-xs text-muted-foreground mt-2 space-y-0.5">
                    {Object.entries(plan.limits).filter(([, v]) => v != null).map(([k, v]) => <li key={k}>Up to {v} {k}</li>)}
                  </ul>
                )}
                <Button className="w-full mt-3" variant={current ? "default" : "outline"} disabled={busy} onClick={() => pick(plan)}>{label}</Button>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PauseDialog({ acct: a, onClose, onDone }: { acct: Acct; onClose: () => void; onDone: () => void }) {
  const [days, setDays] = useState("14");
  const [busy, setBusy] = useState(false);
  const leftThisYear = Math.max(0, PAUSE_DAYS_PER_YEAR - a.account.pause_days_used);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await runOp(a, { op: "pause", days: Math.round(Number(days)) });
      if (!r.ok) return toast.error(errorOf(r));
      toast.success("Paused");
      onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pause {isOnline(a) ? `${a.branchName}'s online store` : a.branchName}</DialogTitle>
          <DialogDescription>
            {isOnline(a)
              ? "The store goes offline while paused, and the paid days you have left are added back when it resumes. Products and orders are kept."
              : "The paid screens close while paused, and the paid days you have left are added back when it resumes. The till keeps your data."}{" "}
            Up to {MAX_PAUSE_DAYS} days at a time, {PAUSE_DAYS_PER_YEAR} a year — {leftThisYear} left this year.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label>Days</Label>
          <Input type="number" min={1} max={Math.min(MAX_PAUSE_DAYS, leftThisYear)} value={days} onChange={(e) => setDays(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Back</Button>
          <Button onClick={submit} disabled={busy}>Pause</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RefundDialog({ row: { p, a }, onClose, onDone }: { row: PayRow; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      const r = await runOp(a, { op: "refund", payment_id: p.id, reason });
      if (!r.ok) return toast.error(errorOf(r));
      toast.success("Refund requested");
      onDone();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request a refund of {money(p.amount, p.currency)}</DialogTitle>
          <DialogDescription>
            Once refunded, this subscription ends straight away (your data is kept). Each subscription can have one refund a year.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label>Why? (optional)</Label>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Back</Button>
          <Button variant="destructive" onClick={submit} disabled={busy}>Request refund</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
