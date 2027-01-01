import { partyNumberLabel } from "@/lib/party-number";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { toast } from "sonner";
import { RowActions } from "@/components/RowActions";
import { BookOpen, Plus, Trash2, Edit2, Download, HandCoins, X, Paperclip, Printer, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useShop } from "@/contexts/ShopContext";
import { usePermissions } from "@/hooks/usePermissions";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { sentToThem, useKhataReason } from "@/components/SharedKhata";
import { useKhataLocks } from "@/lib/khata-api";
import { useConfirm } from "@/components/ConfirmDialog";
import { useDuplicatePartyConfirm } from "@/components/DuplicatePartyDialog";
import { findDuplicatePartiesLocal } from "@/lib/partyDuplicatesLocal";
import { Pagination } from "@/components/Pagination";
import { usePagination } from "@/hooks/usePagination";
import { downloadCsv } from "@/lib/csv";
import { AttachmentsField, AttachmentsDialog, uploadPendingAttachments } from "@/components/AttachmentsField";
import { PartyStatementPrintDialog } from "@/components/PartyStatementPrintDialog";
import { RecordDetailsDialog } from "@/components/RecordDetailsDialog";
import {
  PartyPaymentDialog, emptyPaymentDraft, paymentToDraft, type PaymentDraft,
} from "@/components/PartyPaymentDialog";
import { isMaterialSupplier, lineAmount, DEFAULT_KG_PER_BAG, type WeightUnit } from "@/lib/handicraft";
import { useDaybookHandoff } from "@/hooks/useDaybookHandoff";
import type { DaybookEntryDto } from "@/lib/daybookTypes";
import { rpc } from "@/lib/apiClient";
import type {
  PartyOption, MaterialPurchaseDto, PartyPaymentDto, LedgerResult,
} from "@/lib/handicraftTypes";
import { useAddNew } from "@/hooks/useAddNew";
import { DateInput } from "@/components/DateInput";
import { ALL_DATES, startRange } from "@/lib/default-range";
import { fmtDate } from "@/lib/date-format";

const ALL = "all";

type ItemDraft = {
  colour: string;
  act: string;
  bags: string;
  weight: string;
  rate: string;
  amount: string;
  /** Typed over by hand, so the weight × rate maths stops overwriting it. */
  amountEdited: boolean;
};

type PurchaseDraft = {
  id: string | null;
  supplier_id: string;
  date: string;
  book_number: string;
  city: string;
  bilty_number: string;
  weight_unit: WeightUnit;
  kg_per_bag: string;
  received_by: string;
  notes: string;
  items: ItemDraft[];
};

const emptyItem = (): ItemDraft => ({ colour: "", act: "", bags: "", weight: "", rate: "", amount: "", amountEdited: false });

const num = (s: string) => (s.trim() === "" ? 0 : Number(s)) || 0;

const emptyLedger: LedgerResult = {
  rows: [], opening: 0, debit_total: 0, purchase_total: 0, job_work_total: 0, credit_total: 0, closing: 0,
};

export default function MaterialPurchases() {
  const [searchParams] = useSearchParams();
  const { currentShop } = useShop();
  const perms = usePermissions();
  const formatMoney = useFormatMoney();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const { askReason, shared, reasonDialog } = useKhataReason(useKhataLocks(currentShop?.id));
  const { confirmDuplicates, duplicateDialog } = useDuplicatePartyConfirm();

  const canManage = perms.canManagePurchases;
  const currency = currentShop?.currency ?? "PKR";

  const [parties, setParties] = useState<PartyOption[]>([]);
  const [ledger, setLedger] = useState<LedgerResult>(emptyLedger);
  const [purchases, setPurchases] = useState<MaterialPurchaseDto[]>([]);
  const [payments, setPayments] = useState<PartyPaymentDto[]>([]);
  const [loading, setLoading] = useState(true);

  // ?party=… comes from the Parties page, so "open register" lands on that
  // party's own statement.
  const [party, setParty] = useState<string>(searchParams.get("party") ?? ALL);
  const [opening] = useState(() => (searchParams.get("party") ? ALL_DATES : startRange(ALL_DATES)));
  const [from, setFrom] = useState(opening.from);
  const [to, setTo] = useState(opening.to);

  const [purchaseDraft, setPurchaseDraft] = useState<PurchaseDraft | null>(null);
  const [paymentDraft, setPaymentDraft] = useState<PaymentDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [newPartyName, setNewPartyName] = useState("");
  // Photos chosen before the record exists, uploaded once it has an id.
  const [pendingPhotos, setPendingPhotos] = useState<File[]>([]);
  const [photoCounts, setPhotoCounts] = useState<Record<string, number>>({});
  const [viewing, setViewing] = useState<
    { type: "material_purchase" | "party_payment"; id: string; title: string } | null
  >(null);
  const [printing, setPrinting] = useState(false);
  const [viewingPurchase, setViewingPurchase] = useState<MaterialPurchaseDto | null>(null);

  // Today is read after mount: a date in a useState initializer renders
  // differently on the server and hydrates with a mismatch.
  const [today, setToday] = useState("");
  useEffect(() => { setToday(format(new Date(), "yyyy-MM-dd")); }, []);

  const filters = useMemo(
    () => ({ from: from || null, to: to || null, supplier_id: party === ALL ? null : party }),
    [from, to, party],
  );

  const load = useCallback(async () => {
    if (!currentShop) return;
    setLoading(true);
    try {
      const [p, l, pur, pay] = await Promise.all([
        rpc<PartyOption[]>("listPartyOptionsAction"),
        rpc<LedgerResult>("loadRegisterAction", filters),
        rpc<MaterialPurchaseDto[]>("listMaterialPurchasesAction", filters),
        rpc<PartyPaymentDto[]>("listPartyPaymentsAction", { ...filters, kind: "material" }),
      ]);
      setParties(p);
      setLedger(l);
      setPurchases(pur);
      setPayments(pay);
      const [purchasePhotos, paymentPhotos] = await Promise.all([
        rpc<Record<string, number>>("countAttachmentsAction", "material_purchase", pur.map((x) => x.id)),
        rpc<Record<string, number>>("countAttachmentsAction", "party_payment", pay.map((x) => x.id)),
      ]);
      setPhotoCounts({ ...purchasePhotos, ...paymentPhotos });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load the register");
    }
    setLoading(false);
  }, [currentShop, filters]);

  useEffect(() => { load(); }, [load]);

  const partyName = (id: string | null) => parties.find((p) => p.id === id)?.name ?? "—";
  // Material comes from suppliers; a pure processing company never sells yarn,
  // so it stays out of the purchase form. Payments still list everyone.
  const materialSuppliers = parties.filter(isMaterialSupplier);

  const purchasePages = usePagination(purchases, {
    key: "material-purchases",
    defaultSize: 20,
    resetDeps: [party, from, to, purchases.length],
  });
  const paymentPages = usePagination(payments, {
    key: "party-payments",
    defaultSize: 20,
    resetDeps: [party, from, to, payments.length],
  });

  // ------------------------------------------------- from the Roznamcha

  /**
   * A daybook line handed over to be written up properly. The line already
   * says who and how much; the bill's own columns — bilty, rate, book number —
   * are what the clerk still has to fill in.
   */
  const daybook = useDaybookHandoff({
    material_purchase: (e: DaybookEntryDto) => {
      setPendingPhotos([]);
      setPurchaseDraft({
        id: null,
        supplier_id: e.party_id ?? "",
        date: e.date,
        book_number: "",
        city: "",
        bilty_number: "",
        // A line written in kilos is a kg bill; anything else falls back to
        // the pound bill that most yarn comes on.
        weight_unit: e.unit?.trim().toLowerCase() === "kg" ? "kg" : "lb",
        kg_per_bag: String(DEFAULT_KG_PER_BAG),
        received_by: "",
        notes: e.notes ?? "",
        items: [{
          ...emptyItem(),
          colour: e.description ?? "",
          weight: e.quantity ? String(e.quantity) : "",
        }],
      });
    },
    party_payment_material: (e: DaybookEntryDto) => {
      setPaymentDraft({
        ...emptyPaymentDraft(e.date, e.party_id ?? ""),
        amount: String(e.amount),
        note: e.notes ?? "",
      });
    },
  });

  // ---------------------------------------------------------- purchases

  useAddNew({ "material-purchase": canManage && (() => newPurchase()) });

  const newPurchase = () => {
    setPendingPhotos([]);
    setPurchaseDraft({
      id: null,
      supplier_id: party === ALL ? "" : party,
      date: today,
      book_number: "",
      city: "",
      bilty_number: "",
      weight_unit: "lb",
      kg_per_bag: "45",
      received_by: "",
      notes: "",
      items: [emptyItem()],
    });
  };

  const editPurchase = (p: MaterialPurchaseDto) => {
    setPendingPhotos([]);
    setPurchaseDraft({
      id: p.id,
      supplier_id: p.supplier_id ?? "",
      date: p.date,
      book_number: p.book_number ?? "",
      city: p.city ?? "",
      bilty_number: p.bilty_number ?? "",
      weight_unit: p.weight_unit,
      kg_per_bag: String(p.kg_per_bag ?? 45),
      received_by: p.received_by ?? "",
      notes: p.notes ?? "",
      items: p.items.length
        ? p.items.map((it) => ({
            colour: it.colour ?? "",
            act: it.act ?? "",
            bags: String(it.bags || ""),
            weight: String(it.weight || ""),
            rate: String(it.rate || ""),
            amount: String(it.amount || ""),
            amountEdited: true,
          }))
        : [emptyItem()],
    });
  };

  /** Amount follows the bill's weight maths until someone types over it. */
  const setItem = (index: number, patch: Partial<ItemDraft>) => {
    setPurchaseDraft((d) => {
      if (!d) return d;
      const items = d.items.map((it, i) => {
        if (i !== index) return it;
        const next = { ...it, ...patch };
        const touchedMaths = patch.weight !== undefined || patch.rate !== undefined;
        if (patch.amount !== undefined) next.amountEdited = true;
        if (touchedMaths) {
          const computed = lineAmount(
            num(next.weight),
            num(next.rate),
            d.weight_unit,
            num(d.kg_per_bag) || DEFAULT_KG_PER_BAG,
          );
          next.amount = String(computed || "");
          next.amountEdited = false;
        }
        return next;
      });
      return { ...d, items };
    });
  };

  const purchaseTotal = purchaseDraft?.items.reduce((s, it) => s + num(it.amount), 0) ?? 0;

  const savePurchase = async () => {
    if (!purchaseDraft) return;
    if (!purchaseDraft.supplier_id) return toast.error("Choose the party this was bought from.");
    if (!purchaseDraft.date) return toast.error("Pick a date.");
    const items = purchaseDraft.items.filter(
      (it) => it.colour.trim() || it.act.trim() || num(it.weight) || num(it.bags) || num(it.amount),
    );
    if (items.length === 0) return toast.error("Add at least one goods line.");

    const old = purchaseDraft.id ? purchases.find((p) => p.id === purchaseDraft.id) : null;
    const why = old ? await askReason("change", { party_id: old.supplier_id, person: old.supplier_name }) : "";
    if (why === null) return;
    setBusy(true);
    const result = await rpc<{ ok: boolean; error?: string; id?: string; number?: number }>(
      "saveMaterialPurchaseAction",
      purchaseDraft.id,
      {
      supplier_id: purchaseDraft.supplier_id,
      date: purchaseDraft.date,
      book_number: purchaseDraft.book_number || null,
      city: purchaseDraft.city || null,
      bilty_number: purchaseDraft.bilty_number || null,
      weight_unit: purchaseDraft.weight_unit,
      kg_per_bag: num(purchaseDraft.kg_per_bag) || 45,
      received_by: purchaseDraft.received_by || null,
      notes: purchaseDraft.notes || null,
      items: items.map((it) => ({
        colour: it.colour || null,
        act: it.act || null,
        bags: num(it.bags),
        weight: num(it.weight),
        rate: num(it.rate),
        amount: num(it.amount),
      })),
      },
      why,
    );
    if (result.ok && pendingPhotos.length > 0) {
      try {
        await uploadPendingAttachments("material_purchase", result.id, pendingPhotos);
      } catch (e) {
        // The purchase itself is saved — say what didn't make it, don't lose it.
        toast.error(e instanceof Error ? e.message : "Photos could not be attached");
      }
    }
    setBusy(false);
    if (sentToThem(result)) return setPurchaseDraft(null);
    if (!result.ok) return toast.error(result.error ?? "Failed");
    toast.success(purchaseDraft.id ? "Purchase updated" : `Purchase #${result.number} saved`);
    // Point the Roznamcha line at the bill it just became, if it came from one.
    await daybook.link(result.id, `Purchase bill #${result.number}`);
    setPendingPhotos([]);
    setPurchaseDraft(null);
    load();
  };

  const removePurchase = async (p: MaterialPurchaseDto) => {
    const sh = shared(p.supplier_id);
    const why = sh ? await askReason("cancel", { party_id: p.supplier_id, person: p.supplier_name }) : "";
    if (why === null) return;
    const ok = sh || await confirm({
      title: `Delete purchase #${p.number}?`,
      description: `${p.supplier_name} · ${formatMoney(p.total, currency)}. This also removes it from the party's balance.`,
      variant: "destructive",
    });
    if (!ok) return;
    const result = await rpc<{ ok: boolean; error?: string }>("deleteMaterialPurchaseAction", p.id, why);
    if (sentToThem(result)) return;
    if (!result.ok) return toast.error(result.error ?? "Failed");
    toast.success("Purchase deleted");
    load();
  };

  // ----------------------------------------------------------- payments

  const newPayment = () => setPaymentDraft(emptyPaymentDraft(today, party === ALL ? "" : party));

  const editPayment = (p: PartyPaymentDto) => setPaymentDraft(paymentToDraft(p));

  const removePayment = async (p: PartyPaymentDto) => {
    const sh = shared(p.supplier_id);
    const why = sh ? await askReason("cancel", { party_id: p.supplier_id, person: p.supplier_name }) : "";
    if (why === null) return;
    const ok = sh || await confirm({
      title: "Delete this payment?",
      description: `${p.supplier_name} · ${formatMoney(p.amount, currency)} on ${fmtDate(p.date)}.`,
      variant: "destructive",
    });
    if (!ok) return;
    const result = await rpc<{ ok: boolean; error?: string }>("deletePartyPaymentAction", p.id, why);
    if (sentToThem(result)) return;
    if (!result.ok) return toast.error(result.error ?? "Failed");
    toast.success("Payment deleted");
    load();
  };

  const addParty = async (target: "purchase" | "payment") => {
    const name = newPartyName.trim();
    if (!name) return;
    // A party already on the books under this name can simply be picked.
    const matches = await findDuplicatePartiesLocal(currentShop?.id, name);
    const decision = await confirmDuplicates(matches, {
      canUse: (m) => parties.some((p) => p.id === m.id),
      noun: "party",
    });
    if (decision === "cancel") return;
    if (decision !== "create") {
      const id = decision.use.id;
      if (target === "purchase") setPurchaseDraft((d) => (d ? { ...d, supplier_id: id } : d));
      else setPaymentDraft((d) => (d ? { ...d, supplier_id: id } : d));
      setNewPartyName("");
      return;
    }
    const result = await rpc<{ ok: boolean; error?: string; party?: PartyOption }>("quickAddPartyAction", name);
    if (!result.ok) return toast.error(result.error ?? "Failed");
    setParties((prev) => [...prev, result.party].sort((a, b) => a.name.localeCompare(b.name)));
    if (target === "purchase") setPurchaseDraft((d) => (d ? { ...d, supplier_id: result.party.id } : d));
    else setPaymentDraft((d) => (d ? { ...d, supplier_id: result.party.id } : d));
    setNewPartyName("");
    toast.success(`${result.party.name} added`);
  };

  const exportPurchases = () => {
    if (purchases.length === 0) return toast.error("Nothing to export.");
    // One row per goods line, the way the register sheet reads.
    const rows = purchases.flatMap((p) =>
      (p.items.length ? p.items : [null]).map((it) => ({ purchase: p, item: it })),
    );
    downloadCsv(`purchases-${format(new Date(), "yyyy-MM-dd")}`, rows, [
      { header: "Date", value: (r) => r.purchase.date },
      { header: "Bill no.", value: (r) => String(r.purchase.number) },
      { header: "Book no.", value: (r) => r.purchase.book_number ?? "" },
      { header: "Party", value: (r) => r.purchase.supplier_name },
      { header: "City", value: (r) => r.purchase.city ?? "" },
      { header: "Bilty", value: (r) => r.purchase.bilty_number ?? "" },
      { header: "Received by", value: (r) => r.purchase.received_by ?? "" },
      { header: "Colour", value: (r) => r.item?.colour ?? "" },
      { header: "Act", value: (r) => r.item?.act ?? "" },
      { header: "Bags", value: (r) => (r.item?.bags ? String(r.item.bags) : "") },
      { header: "Unit", value: (r) => (r.purchase.weight_unit === "kg" ? "kg" : "lb") },
      { header: "Weight", value: (r) => (r.item?.weight ? String(r.item.weight) : "") },
      { header: "Kg per bag", value: (r) => (r.purchase.weight_unit === "kg" ? String(r.purchase.kg_per_bag) : "") },
      { header: "Rate", value: (r) => (r.item?.rate ? String(r.item.rate) : "") },
      { header: "Amount", value: (r) => String(r.item?.amount ?? r.purchase.total) },
    ]);
    toast.success(`Exported ${rows.length} rows`);
  };


  const partyLabel = party === ALL ? "All parties" : partyName(party);

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <BookOpen className="size-7 text-primary" /> Purchase register
          </h1>
          <p className="text-muted-foreground mt-1">
            Raw material bought and money paid for it, with the balance running down the page — {partyLabel}.
            Making and job work keep their own books.
          </p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={newPayment}>
              <HandCoins className="size-4 mr-2" /> Record payment
            </Button>
            <Button onClick={newPurchase} className="bg-gradient-primary text-primary-foreground hover:opacity-90">
              <Plus className="size-4 mr-2" /> Add purchase
            </Button>
          </div>
        )}
      </header>

      <Card className="shadow-card p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label className="text-xs">Party</Label>
            <Select value={party} onValueChange={setParty}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All parties</SelectItem>
                {parties.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} {partyNumberLabel(p.party_number)}{p.city ? ` — ${p.city}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">From</Label>
            <DateInput value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">To</Label>
            <DateInput value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="flex items-end gap-2">
            {(from || to || party !== ALL) && (
              <Button variant="ghost" onClick={() => { setFrom(""); setTo(""); setParty(ALL); }}>
                <X className="size-4 mr-1.5" /> Clear
              </Button>
            )}
            <Button variant="outline" onClick={() => setPrinting(true)} className="ms-auto">
              <Printer className="size-4 mr-1.5" /> Statement
            </Button>
            <Button variant="outline" onClick={exportPurchases}>
              <Download className="size-4 mr-1.5" /> CSV
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: "Purchases", value: ledger.purchase_total, hint: `${purchases.length} bill${purchases.length === 1 ? "" : "s"}` },
          { label: "Paid", value: ledger.credit_total, hint: `${payments.length} payment${payments.length === 1 ? "" : "s"}` },
          // Still counts each party's carried-over سابقہ رقم, it just doesn't
          // get a tile of its own.
          { label: "Balance", value: ledger.closing, hint: "Owed for material", strong: true },
        ].map((c) => (
          <Card key={c.label} className={`shadow-card p-4 ${c.strong ? "border-primary/40" : ""}`}>
            <div className="text-xs text-muted-foreground">{c.label}</div>
            <div className={`text-xl font-bold mt-1 ${c.strong ? "text-primary" : ""}`}>{formatMoney(c.value, currency)}</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">{c.hint}</div>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="purchases" className="space-y-4">
        <TabsList>
          <TabsTrigger value="purchases">Purchases ({purchases.length})</TabsTrigger>
          <TabsTrigger value="payments">Payments ({payments.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="purchases">
          <Card className="shadow-card overflow-hidden">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>#</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Party</TableHead>
                    <TableHead>City</TableHead>
                    <TableHead>Bilty</TableHead>
                    <TableHead>Book no.</TableHead>
                    <TableHead className="text-end">Lines</TableHead>
                    <TableHead className="text-end">Total</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground py-10">Loading…</TableCell></TableRow>
                  ) : purchases.length === 0 ? (
                    <TableRow><TableCell colSpan={9} className="text-center text-muted-foreground py-10">No purchases in this range.</TableCell></TableRow>
                  ) : (
                    purchasePages.visible.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="text-muted-foreground">{p.number}</TableCell>
                        <TableCell className="whitespace-nowrap">{fmtDate(p.date)}</TableCell>
                        <TableCell className="font-medium">{p.supplier_name}</TableCell>
                        <TableCell>{p.city ?? ""}</TableCell>
                        <TableCell>{p.bilty_number ?? ""}</TableCell>
                        <TableCell>{p.book_number ?? ""}</TableCell>
                        <TableCell className="text-end">{p.items.length}</TableCell>
                        <TableCell className="text-end font-semibold">{formatMoney(p.total, currency)}</TableCell>
                        <TableCell className="text-end whitespace-nowrap">
                          <RowActions
                            actions={[
                              { label: "View details", icon: Eye, onClick: () => setViewingPurchase(p) },
                              { label: "Edit", icon: Edit2, onClick: () => editPurchase(p), hidden: !canManage },
                              {
                                label: photoCounts[p.id] ? `Photos of the bill (${photoCounts[p.id]})` : "Attach the paper bill",
                                icon: Paperclip,
                                onClick: () => setViewing({ type: "material_purchase", id: p.id, title: `Purchase #${p.number} — ${p.supplier_name}` }),
                              },
                              { label: shared(p.supplier_id) ? "Cancel it" : "Delete", icon: Trash2, onClick: () => removePurchase(p), destructive: true, hidden: !canManage },
                            ]}
                          />
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
            <Pagination
              page={purchasePages.page}
              pageSize={purchasePages.pageSize}
              totalItems={purchasePages.totalItems}
              onPageChange={purchasePages.setPage}
              onPageSizeChange={purchasePages.setPageSize}
            />
          </Card>
        </TabsContent>

        <TabsContent value="payments">
          <Card className="shadow-card overflow-hidden">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Party</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Reference</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead className="text-end">Amount</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-10">Loading…</TableCell></TableRow>
                  ) : payments.length === 0 ? (
                    <TableRow><TableCell colSpan={7} className="text-center text-muted-foreground py-10">No payments in this range.</TableCell></TableRow>
                  ) : (
                    paymentPages.visible.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="whitespace-nowrap">{fmtDate(p.date)}</TableCell>
                        <TableCell className="font-medium">{p.supplier_name}</TableCell>
                        <TableCell>{p.method}</TableCell>
                        <TableCell>{p.reference ?? ""}</TableCell>
                        <TableCell className="text-muted-foreground">{p.note ?? ""}</TableCell>
                        <TableCell className="text-end font-semibold text-success">{formatMoney(p.amount, currency)}</TableCell>
                        <TableCell className="text-end whitespace-nowrap">
                          <RowActions
                            actions={[
                              {
                                label: photoCounts[p.id] ? `Photos of the slip (${photoCounts[p.id]})` : "Attach the slip",
                                icon: Paperclip,
                                onClick: () => setViewing({ type: "party_payment", id: p.id, title: `Payment — ${p.supplier_name} · ${fmtDate(p.date)}` }),
                                className: photoCounts[p.id] ? "text-primary" : "",
                              },
                              { label: "Edit", icon: Edit2, onClick: () => editPayment(p), hidden: !canManage },
                              { label: shared(p.supplier_id) ? "Cancel it" : "Delete", icon: Trash2, onClick: () => removePayment(p), destructive: true, hidden: !canManage },
                            ]}
                          />
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
            <Pagination
              page={paymentPages.page}
              pageSize={paymentPages.pageSize}
              totalItems={paymentPages.totalItems}
              onPageChange={paymentPages.setPage}
              onPageSizeChange={paymentPages.setPageSize}
            />
          </Card>
        </TabsContent>
      </Tabs>

      {/* ------------------------------------------------ purchase dialog */}
      {/* Closing without saving gives up any Roznamcha hand-off, so the next
          bill written here is not attributed to that line. */}
      <Dialog
        open={!!purchaseDraft}
        onOpenChange={(o) => { if (!o) { setPurchaseDraft(null); daybook.abandon(); } }}
      >
        <DialogContent data-add-new="material-purchase" className="w-[96vw] sm:max-w-6xl max-h-[90vh] overflow-y-auto overflow-x-hidden">
          <DialogHeader>
            <DialogTitle>{purchaseDraft?.id ? "Edit purchase" : "New purchase"}</DialogTitle>
          </DialogHeader>
          {purchaseDraft && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Party *</Label>
                  <Select
                    value={purchaseDraft.supplier_id}
                    onValueChange={(v) => {
                      const p = parties.find((x) => x.id === v);
                      setPurchaseDraft({
                        ...purchaseDraft,
                        supplier_id: v,
                        city: purchaseDraft.city || p?.city || "",
                      });
                    }}
                  >
                    <SelectTrigger><SelectValue placeholder="Choose a party" /></SelectTrigger>
                    <SelectContent>
                      {materialSuppliers.map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.name} {partyNumberLabel(p.party_number)}{p.city ? ` — ${p.city}` : ""}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="flex gap-1.5 pt-1">
                    <Input
                      value={newPartyName}
                      onChange={(e) => setNewPartyName(e.target.value)}
                      placeholder="Or type a new party name"
                      className="h-8 text-xs"
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addParty("purchase"); } }}
                    />
                    <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => addParty("purchase")}>Add</Button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>Date *</Label>
                  <DateInput value={purchaseDraft.date} onChange={(e) => setPurchaseDraft({ ...purchaseDraft, date: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Book no.</Label>
                  <Input
                    value={purchaseDraft.book_number}
                    onChange={(e) => setPurchaseDraft({ ...purchaseDraft, book_number: e.target.value })}
                    placeholder="Number printed on the paper bill"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>City</Label>
                  <Input value={purchaseDraft.city} onChange={(e) => setPurchaseDraft({ ...purchaseDraft, city: e.target.value })} placeholder="Where it was delivered" />
                </div>
                <div className="space-y-1.5">
                  <Label>Bilty no.</Label>
                  <Input value={purchaseDraft.bilty_number} onChange={(e) => setPurchaseDraft({ ...purchaseDraft, bilty_number: e.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label>Weight in</Label>
                  <Select
                    value={purchaseDraft.weight_unit}
                    onValueChange={(v) => setPurchaseDraft({ ...purchaseDraft, weight_unit: v as WeightUnit })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="lb">Pounds — rate per pound</SelectItem>
                      <SelectItem value="kg">Kilos — rate per bag</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {purchaseDraft.weight_unit === "kg" && (
                  <div className="space-y-1.5">
                    <Label>Kg in a bag</Label>
                    <Input
                      type="number"
                      step="0.001"
                      value={purchaseDraft.kg_per_bag}
                      onChange={(e) => setPurchaseDraft({ ...purchaseDraft, kg_per_bag: e.target.value })}
                    />
                    <p className="text-[11px] text-muted-foreground">45 unless this bill says otherwise.</p>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label>Received by</Label>
                  <Input
                    value={purchaseDraft.received_by}
                    onChange={(e) => setPurchaseDraft({ ...purchaseDraft, received_by: e.target.value })}
                    placeholder="Who took delivery"
                    list="material-received-by"
                  />
                  <datalist id="material-received-by">
                    {Array.from(new Set(purchases.map((x) => x.received_by).filter(Boolean))).map((n) => (
                      <option key={n as string} value={n as string} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                  <Label>Notes</Label>
                  <Input value={purchaseDraft.notes} onChange={(e) => setPurchaseDraft({ ...purchaseDraft, notes: e.target.value })} />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Goods</Label>
                  <Button type="button" size="sm" variant="outline" onClick={() => setPurchaseDraft({ ...purchaseDraft, items: [...purchaseDraft.items, emptyItem()] })}>
                    <Plus className="size-3.5 mr-1.5" /> Add line
                  </Button>
                </div>
                <div className="space-y-2">
                  {purchaseDraft.items.map((it, i) => (
                    <div key={i} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="flex-1 min-w-[140px] space-y-1">
                          <Label className="text-xs">Colour</Label>
                          <Input className="h-9" value={it.colour} onChange={(e) => setItem(i, { colour: e.target.value })} placeholder="RW / BLACK" />
                        </div>
                        <div className="w-[84px] space-y-1">
                          <Label className="text-xs">Act</Label>
                          <Input className="h-9" value={it.act} onChange={(e) => setItem(i, { act: e.target.value })} placeholder="48/2" />
                        </div>
                        <div className="w-[84px] space-y-1">
                          <Label className="text-xs">Bags</Label>
                          <Input className="h-9" type="number" step="0.01" value={it.bags} onChange={(e) => setItem(i, { bags: e.target.value })} />
                        </div>
                        <div className="w-[100px] space-y-1">
                          <Label className="text-xs">{purchaseDraft.weight_unit === "kg" ? "Kg" : "Pounds"}</Label>
                          <Input className="h-9" type="number" step="0.01" value={it.weight} onChange={(e) => setItem(i, { weight: e.target.value })} />
                        </div>
                        <div className="w-[100px] space-y-1">
                          <Label className="text-xs">Rate</Label>
                          <Input className="h-9" type="number" step="0.01" value={it.rate} onChange={(e) => setItem(i, { rate: e.target.value })} />
                        </div>
                        <div className="w-[120px] space-y-1">
                          <Label className="text-xs">Amount</Label>
                          <Input
                            className={`h-9 ${it.amountEdited ? "border-primary" : ""}`}
                            type="number"
                            step="0.01"
                            value={it.amount}
                            onChange={(e) => setItem(i, { amount: e.target.value })}
                          />
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-9 shrink-0"
                          disabled={purchaseDraft.items.length === 1}
                          onClick={() => setPurchaseDraft({ ...purchaseDraft, items: purchaseDraft.items.filter((_, x) => x !== i) })}
                          title="Remove line"
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {purchaseDraft.weight_unit === "kg"
                    ? `Rate is the price of one ${num(purchaseDraft.kg_per_bag) || 45} kg bag, so amount fills in as kg ÷ ${num(purchaseDraft.kg_per_bag) || 45} × rate.`
                    : "Amount fills in as pounds × rate."}{" "}
                  Type over it when the paper says something else — the line turns blue to show it was
                  set by hand.
                </p>
              </div>

              <div className="border-t pt-3">
                <AttachmentsField
                  entityType="material_purchase"
                  entityId={purchaseDraft.id}
                  canEdit={canManage}
                  pending={pendingPhotos}
                  onPendingChange={setPendingPhotos}
                />
              </div>

              <div className="flex items-center justify-between border-t pt-3">
                <span className="text-sm text-muted-foreground">Total</span>
                <span className="text-xl font-bold">{formatMoney(purchaseTotal, currency)}</span>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPurchaseDraft(null)}>Cancel</Button>
            <Button disabled={busy} onClick={savePurchase} className="bg-gradient-primary text-primary-foreground hover:opacity-90">Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <PartyPaymentDialog
        draft={paymentDraft}
        setDraft={setPaymentDraft}
        kind="material"
        parties={materialSuppliers}
        methods={payments.map((x) => x.method)}
        canEdit={canManage}
        onSaved={async (saved) => {
          await daybook.link(saved.id, `Payment #${saved.number}`);
          load();
        }}
        onDismissed={daybook.abandon}
      />

      <RecordDetailsDialog
        open={!!viewingPurchase}
        onClose={() => setViewingPurchase(null)}
        title={`Purchase #${viewingPurchase?.number ?? ""}`}
        subtitle={viewingPurchase ? `${viewingPurchase.supplier_name} · ${fmtDate(viewingPurchase.date)}` : undefined}
        fields={
          viewingPurchase
            ? [
                { label: "Party", value: viewingPurchase.supplier_name },
                { label: "Date", value: viewingPurchase.date },
                { label: "Book no.", value: viewingPurchase.book_number },
                { label: "City", value: viewingPurchase.city },
                { label: "Bilty no.", value: viewingPurchase.bilty_number },
                { label: "Received by", value: viewingPurchase.received_by },
                {
                  label: "Weight in",
                  value:
                    viewingPurchase.weight_unit === "kg"
                      ? `Kilos · rate per ${viewingPurchase.kg_per_bag} kg bag`
                      : "Pounds · rate per pound",
                },
                { label: "Notes", value: viewingPurchase.notes, full: true },
              ]
            : []
        }
        tables={
          viewingPurchase
            ? [
                {
                  title: "Goods",
                  columns: [
                    { header: "Colour" },
                    { header: "Act" },
                    { header: "Bags", align: "end" },
                    { header: viewingPurchase.weight_unit === "kg" ? "Kg" : "Pounds", align: "end" },
                    { header: "Rate", align: "end" },
                    { header: "Amount", align: "end" },
                  ],
                  rows: viewingPurchase.items.map((it) => [
                    it.colour ?? "—",
                    it.act ?? "—",
                    it.bags || "",
                    it.weight || "",
                    it.rate ? formatMoney(it.rate, currency) : "",
                    formatMoney(it.amount, currency),
                  ]),
                  footer: [
                    "Total",
                    "",
                    viewingPurchase.items.reduce((s, it) => s + it.bags, 0) || "",
                    viewingPurchase.items.reduce((s, it) => s + it.weight, 0) || "",
                    "",
                    formatMoney(viewingPurchase.total, currency),
                  ],
                },
              ]
            : []
        }
        totals={
          viewingPurchase
            ? [{ label: "Bill total", value: formatMoney(viewingPurchase.total, currency), strong: true }]
            : []
        }
      />

      <PartyStatementPrintDialog
        open={printing}
        onClose={() => setPrinting(false)}
        ledger={ledger}
        partyName={partyLabel}
        from={from}
        to={to}
      />

      <AttachmentsDialog
        open={!!viewing}
        onClose={() => { setViewing(null); load(); }}
        title={viewing?.title ?? ""}
        entityType={viewing?.type ?? "material_purchase"}
        entityId={viewing?.id ?? null}
        canEdit={canManage}
      />

      {confirmDialog}
      {reasonDialog}
      {duplicateDialog}
    </div>
  );
}
