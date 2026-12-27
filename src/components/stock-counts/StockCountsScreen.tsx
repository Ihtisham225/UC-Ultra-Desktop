
/**
 * Stock count: pick what to count, count it (typing or scanning), post it.
 * ⚠️ COPIED verbatim to the desktop (minus "use client").
 */
import { businessWords } from "@/lib/business-word";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Ban, Check, ListChecks, Loader2, Plus, Printer, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useConfirm } from "@/components/ConfirmDialog";
import { useAddNew } from "@/hooks/useAddNew";
import { useBarcodeWedge } from "@/hooks/useBarcodeWedge";
import { formatMoney } from "@/lib/format";
import { fmtDateTime } from "@/lib/date-format";
import { buildDocHtml, type DocShop } from "@/lib/doc-html";
import { printReceipt } from "@/lib/print-receipt";
import { COUNT_STATUS_LABEL, countSheet, differenceOf, type CountItem, type StockCountDetail, type StockCountDto, type StockCountsApi } from "@/lib/stock-counts";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);
type Can = { create: boolean; post: boolean };

export function StockCountsScreen({ api, shop, can }: { api: StockCountsApi; shop: DocShop & { currency: string }; can: Can }) {
  const [list, setList] = useState<StockCountDto[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const load = useCallback(async () => {
    try { setList(await api.list()); setFailed(null); } catch (e) { setFailed(message(e, "Could not load the counts")); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);
  useAddNew({ "stock-count": can.create && (() => { setOpenId(null); setStarting(true); }) });
  if (openId) return <CountSheet key={openId} api={api} id={openId} shop={shop} can={can} onBack={() => { setOpenId(null); void load(); }} />;
  return (
    <div className="p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="me-auto"><h1 className="text-2xl font-bold tracking-tight">Stock count</h1><p className="text-sm text-muted-foreground">Count what is on the shelf, see what differs, and correct the stock in one go.</p></div>
        {can.create && <Button onClick={() => setStarting(true)}><Plus className="size-4 me-1.5" /> New count</Button>}
      </div>
      <Card className="shadow-card overflow-hidden">
        {failed ? <p className="p-6 text-sm text-destructive">{failed}</p> : !list ? <div className="py-12 flex justify-center"><Loader2 className="size-5 animate-spin" /></div>
          : !list.length ? <div className="p-10 text-center text-sm text-muted-foreground"><ListChecks className="size-7 mx-auto mb-2 opacity-50" />No counts yet. One shelf or one category at a time is easiest.</div> : (
          <ul className="divide-y">{list.map((c) => (
            <li key={c.id}><button type="button" className="w-full text-start flex flex-wrap items-center gap-3 px-4 py-2.5 hover:bg-muted/40" onClick={() => setOpenId(c.id)}>
              <span className="flex-1 min-w-0"><span className="flex flex-wrap items-center gap-2"><span className="font-mono text-sm font-semibold">{c.number}</span><Badge variant="secondary" className={c.status === "open" ? "bg-amber-500/10 text-amber-700" : c.status === "posted" ? "bg-success/10 text-success" : ""}>{COUNT_STATUS_LABEL[c.status]}</Badge><span className="font-medium">{c.title}</span></span>
                <span className="block text-xs text-muted-foreground">{fmtDateTime(c.created_at)} by {c.created_name}{c.posted_at ? ` · posted ${fmtDateTime(c.posted_at)} by ${c.posted_name}` : ""}</span></span>
              <span className="text-sm text-end">{c.result ? <>{c.result.changed} corrected{c.result.value !== null && <span className="block text-xs text-muted-foreground tabular-nums">{formatMoney(c.result.value, shop.currency)}</span>}</> : `${c.counted} counted`}</span>
            </button></li>
          ))}</ul>
        )}
      </Card>
      {starting && <StartDialog api={api} onDone={(id) => { setStarting(false); if (id) setOpenId(id); }} />}
    </div>
  );
}

function StartDialog({ api, onDone }: { api: StockCountsApi; onDone: (id: string | null) => void }) {
  const [options, setOptions] = useState<Awaited<ReturnType<StockCountsApi["options"]>> | null>(null);
  const [category, setCategory] = useState("all");
  const [brand, setBrand] = useState("all");
  const [place, setPlace] = useState("all");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.options().then(setOptions).catch((e) => toast.error(message(e, "Could not load the lists"))); }, [api]);
  const suggested = [
    options?.categories.find((x) => x.id === category)?.name, options?.brands.find((x) => x.id === brand)?.name, options?.locations.find((x) => x.id === place)?.name,
  ].filter(Boolean).join(", ") || `Whole ${businessWords().one}`;
  const start = async () => {
    setBusy(true);
    try {
      const pick = (v: string) => (v === "all" ? null : v);
      const r = await api.start({ title: title.trim() || suggested, scope: { category_id: pick(category), brand_id: pick(brand), location_id: pick(place) } });
      if (!r.ok) return void toast.error(failure(r));
      onDone(r.id);
    } catch (e) { toast.error(message(e, "Could not start the count")); } finally { setBusy(false); }
  };
  const box = (label: string, value: string, set: (v: string) => void, rows: { id: string; name: string }[] = []) => rows.length > 0 && (
    <div className="space-y-1.5"><Label>{label}</Label><Select value={value} onValueChange={set}><SelectTrigger aria-label={label}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All</SelectItem>{rows.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent></Select></div>
  );
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onDone(null); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>What are you counting?</DialogTitle></DialogHeader>
        <div className="space-y-3">
          {box("Category", category, setCategory, options?.categories)}{box("Brand", brand, setBrand, options?.brands)}{box("Shelf or place", place, setPlace, options?.locations)}
          <div className="space-y-1.5"><Label htmlFor="sc-title">Name</Label><Input id="sc-title" value={title} maxLength={120} placeholder={suggested} onChange={(e) => setTitle(e.target.value)} /></div>
          <p className="text-xs text-muted-foreground">You can keep selling. Just don&apos;t sell from a shelf while you are counting it.</p>
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onDone(null)} disabled={busy}>Cancel</Button><Button onClick={() => void start()} disabled={busy}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Start counting</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CountSheet({ api, id, shop, can, onBack }: { api: StockCountsApi; id: string; shop: DocShop & { currency: string }; can: Can; onBack: () => void }) {
  const [data, setData] = useState<StockCountDetail | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState<"all" | "left" | "diff">("all");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [last, setLast] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [zero, setZero] = useState(false);
  const [busy, setBusy] = useState(false);
  const [limit, setLimit] = useState(100);
  const { confirm, dialog } = useConfirm();
  const search = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    try { const d = await api.open(id); if (d) setData(d); else setFailed("That count no longer exists."); } catch (e) { setFailed(message(e, "Could not open the count")); }
  }, [api, id]);
  useEffect(() => { void load(); }, [load]);
  const open = data?.count.status === "open";
  const editable = open && (can.create || can.post);

  const put = async (item: CountItem, change: { counted: number | null } | { add: number }) => {
    try {
      const r = await api.set(id, item.key, change);
      if (!r.ok) return void toast.error(failure(r));
      setData((d) => (d ? { ...d, items: d.items.map((x) => (x.key === item.key ? r.item : x)) } : d));
      setDrafts(({ [item.key]: _gone, ...rest }) => rest);
      setLast(item.key);
    } catch (e) { toast.error(message(e, `${item.name} was not saved. Try again.`)); }
  };
  const byCode = (code: string) => { const c = code.trim().toLowerCase(); return data?.items.find((i) => i.codes.some((x) => x.trim().toLowerCase() === c)); };
  const scan = (code: string) => {
    const hit = byCode(code);
    if (!hit) return void toast.error(`${code} isn't part of this count.`);
    setQuery("");
    void put(hit, { add: 1 });
  };
  useBarcodeWedge({ onScan: scan, enabled: !!editable });
  const commit = (item: CountItem) => {
    const raw = drafts[item.key];
    if (raw === undefined) return;
    const n = raw.trim() === "" ? null : parseFloat(raw);
    if (n === item.counted) return void setDrafts(({ [item.key]: _same, ...rest }) => rest);
    if (n !== null && !(n >= 0)) return void toast.error("That isn't a quantity.");
    void put(item, { counted: n });
  };
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (data?.items ?? []).filter((i) => (only === "all" || (only === "left" ? i.counted === null : !!differenceOf(i))) &&
      words.every((w) => i.name.toLowerCase().includes(w) || i.codes.some((c) => c.toLowerCase().includes(w))));
  }, [data, query, only]);
  if (failed) return <div className="p-6 space-y-3"><p className="text-sm text-destructive">{failed}</p><Button variant="outline" onClick={onBack}>Back</Button></div>;
  if (!data) return <div className="py-16 flex justify-center"><Loader2 className="size-5 animate-spin" /></div>;
  const { count, items } = data;
  const done = items.filter((i) => i.counted !== null).length;
  const differ = items.filter((i) => !!differenceOf(i)).length;
  const books = items.some((i) => i.book !== null);
  const print = (blank: boolean) => void printReceipt("order", buildDocHtml(countSheet(data, blank, shop.currency), shop), "a4");
  const post = async () => {
    setBusy(true);
    try {
      const r = await api.post(id, zero);
      if (!r.ok) return void toast.error(failure(r));
      toast.success(r.changed ? `Stock corrected on ${r.changed} item${r.changed === 1 ? "" : "s"}` : "Posted. Everything matched.");
      setPosting(false); void load();
    } catch (e) { toast.error(message(e, "Could not post the count")); } finally { setBusy(false); }
  };
  const drop = async () => {
    if (!(await confirm({ title: `Drop ${count.number}?`, description: "No stock is changed, and it can't be continued.", confirmLabel: "Drop count" }))) return;
    const r = await api.cancel(id).catch((e) => ({ ok: false as const, error: message(e, "Could not drop it") }));
    if (!r.ok) return void toast.error(failure(r));
    onBack();
  };
  return (
    <div className="p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="icon" aria-label="Back to all counts" onClick={onBack}><ArrowLeft className="size-4 rtl:rotate-180" /></Button>
        <div className="me-auto"><h1 className="text-xl font-bold">{count.title}</h1><p className="text-xs text-muted-foreground">{count.number} · {COUNT_STATUS_LABEL[count.status]} · {done} of {items.length} counted{books ? ` · ${differ} differ` : ""}</p></div>
        <Button variant="outline" size="sm" onClick={() => print(!!open && done === 0)}><Printer className="size-4 me-1.5" />{open && done === 0 ? "Print blank sheet" : "Print"}</Button>
        {open && can.post && <><Button variant="outline" size="sm" onClick={() => void drop()}><Ban className="size-4 me-1.5" />Drop</Button><Button size="sm" onClick={() => { setZero(false); setPosting(true); }}><Check className="size-4 me-1.5" />Finish and post</Button></>}
      </div>
      <Card className="shadow-card overflow-hidden">
        <div className="p-3 border-b flex flex-wrap gap-2">
          <div className="relative flex-1 min-w-52"><Search className="size-4 absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><Input ref={search} className="ps-9" autoFocus placeholder={editable ? "Search, or scan to add one" : "Search"} aria-label="Search this count" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(100); }}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !shown.length || !editable) return;
              e.preventDefault();
              const hit = byCode(query);
              if (hit) return scan(query);
              document.querySelector<HTMLInputElement>(`[data-count="${shown[0].key}"]`)?.focus();
            }} /></div>
          {([["all", "All"], ["left", "Not counted"], ...(books ? [["diff", "Different"]] : [])] as [typeof only, string][]).map(([v, l]) => <Button key={v} size="sm" variant={only === v ? "default" : "outline"} onClick={() => setOnly(v)}>{l}</Button>)}
        </div>
        <ul className="divide-y">{shown.slice(0, limit).map((i) => {
          const d = differenceOf(i);
          return (
            <li key={i.key} className={`flex items-center gap-3 px-4 py-2 text-sm ${last === i.key ? "bg-primary/5" : ""}`}>
              <span className="flex-1 min-w-0">{i.name}{i.counted_name && <span className="block text-xs text-muted-foreground">by {i.counted_name}</span>}</span>
              {i.book !== null && <span className="w-24 text-end text-muted-foreground tabular-nums">App {i.book}</span>}
              {editable ? <Input data-count={i.key} className="w-24 text-end tabular-nums" inputMode="decimal" aria-label={`Counted ${i.name}`} placeholder="—" value={drafts[i.key] ?? (i.counted === null ? "" : String(i.counted))}
                onFocus={(e) => e.currentTarget.select()} onChange={(e) => setDrafts({ ...drafts, [i.key]: e.target.value })} onBlur={() => commit(i)}
                onKeyDown={(e) => { if (e.key !== "Enter") return; e.preventDefault(); e.currentTarget.blur(); setQuery(""); search.current?.focus(); }} />
                : <span className="w-24 text-end font-medium tabular-nums">{i.counted ?? "—"}</span>}
              <span className="w-10 text-xs text-muted-foreground truncate">{i.unit}</span>
              {books && <span className={`w-16 text-end tabular-nums font-medium ${d === null || d === 0 ? "text-muted-foreground" : d < 0 ? "text-destructive" : "text-success"}`}>{d === null ? "" : d === 0 ? "same" : d > 0 ? `+${d}` : d}</span>}
            </li>
          );
        })}</ul>
        {!shown.length && <p className="p-8 text-center text-sm text-muted-foreground">Nothing here.</p>}
        {shown.length > limit && <div className="p-3 text-center border-t"><Button variant="outline" size="sm" onClick={() => setLimit(limit + 200)}>Show more ({shown.length - limit} left)</Button></div>}
      </Card>
      {posting && (
        <Dialog open onOpenChange={(o) => { if (!o && !busy) setPosting(false); }}>
          <DialogContent>
            <DialogHeader><DialogTitle>Post {count.number}?</DialogTitle></DialogHeader>
            <p className="text-sm">{done} counted. Stock changes on the {differ} that differ{books ? "" : " from the app"}. Sales made since each item was counted are kept.</p>
            {done < items.length && <label className="flex items-start gap-2 rounded-lg border p-3 cursor-pointer"><Checkbox className="mt-0.5" checked={zero} onCheckedChange={(v) => setZero(!!v)} /><span className="text-sm">Set the {items.length - done} not counted to zero<span className="block text-xs text-muted-foreground">Only when you looked for everything and these weren&apos;t there. Otherwise they stay as they are.</span></span></label>}
            <DialogFooter><Button variant="outline" onClick={() => setPosting(false)} disabled={busy}>Keep counting</Button><Button onClick={() => void post()} disabled={busy}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Correct the stock</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {dialog}
    </div>
  );
}
