import { businessWords } from "@/lib/business-word";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useLandingParams } from "@/hooks/useLandingParams";
import { DateRangeFilter } from "@/components/DateRangeFilter";
import { printDocumentA4 } from "@/lib/printA4";
import { useLocalStore } from "@/hooks/useLocalStore";
import { derivePaidAmount } from "@/lib/ledger";
import { pushNow, syncNow } from "@/lib/syncEngine";
import { isOnline, withinDeadline } from "@/lib/connectivity";

import { rpc } from "@/lib/apiClient";
import { v4 as uuid } from "uuid";
import { upsertLocal, deleteLocal, notifyChange, getById, bulkUpsertLocal } from "@/lib/localDb";
import { groupPaymentParts } from "@/lib/payment-parts";
import { allocateSettlement, counterpartGroups, groupLedgers, increaseTarget, oppositeDirection, splitOverpayment, type LedgerGroup } from "@/lib/ledger-groups";
import { useShop } from "@/contexts/ShopContext";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RowActions } from "@/components/RowActions";
import { ArrowDownLeft, ArrowUpRight, Pencil, Plus, Trash2, Wallet, Eye, TrendingUp, TrendingDown, MessageCircle, Upload, Printer, ReceiptText, BookOpen, HandCoins } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { buildLedgerStatementHtml } from "@/lib/ledger-statement";
import { CustomerTypeBadge, CustomerTypeSelect } from "@/components/CustomerType";
import { useCustomerTypes } from "@/hooks/useCustomerTypes";
import { matchesCustomerType, type CustomerTypeFilter } from "@/lib/customer-type";
import { ImportDebtsDialog } from "@/components/ImportDebtsDialog";
import { buildLedgerMessage } from "@/lib/debt-reminder";
import { openWhatsApp } from "@/lib/whatsapp-open";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "sonner";
import { Pagination } from "@/components/Pagination";
import { usePagination } from "@/hooks/usePagination";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DetailsDialog } from "@/components/DetailsDialog";
import { CorrectEntryDialog, KhataRequestsCard, SharedBadge, type EntryToCorrect } from "@/components/SharedKhata";
import { useKhataLocks } from "@/lib/khata-api";
import { entryLocked } from "@/lib/khata-requests";
import { LedgerDetails } from "@/components/LedgerDetails";
import { PageTip } from "@/components/PageTip";
import { AccountPicker } from "@/components/AccountPicker";
import { PaymentReceiptDialog } from "@/components/PaymentReceiptDialog";
import { PurchaseReceiptDialog } from "@/components/PurchaseReceiptDialog";
import type { PurchaseSlip } from "@/lib/purchase-receipt";
import { PersonLedgerDialog } from "@/components/PersonLedgerDialog";
import { EditLedgerEntryDialog, type EditableLedgerEntry, type LedgerEntryEdit } from "@/components/EditLedgerEntryDialog";
import type { PaymentReceiptDto } from "@/lib/payment-receipt";
import { Checkbox } from "@/components/ui/checkbox";
import { LedgerPersonPicker, type LedgerPerson } from "@/components/LedgerPersonPicker";
import { useAddNew } from "@/hooks/useAddNew";
import { useDaybookHandoff } from "@/hooks/useDaybookHandoff";
import type { DaybookEntryDto } from "@/lib/daybookTypes";
import { DateInput } from "@/components/DateInput";
import { ALL_DATES, startRange } from "@/lib/default-range";
import { fmtDate, fmtDateTime } from "@/lib/date-format";
import { partyNumberLabel, partyNumberMatches } from "@/lib/party-number";
import { areaOf } from "@/lib/party-location";
import { QuickCollectDialog } from "@/components/QuickCollectDialog";
import type { CollectEntry, CollectPerson, CollectResult } from "@/lib/quick-collect";
import { sideOf } from "@/lib/quick-collect";
import { PhoneInput } from "@/components/PhoneInput";
import { searchText } from "@/lib/phone";

/** Longest a payment waits for its receipt number before the slip opens. */
const RECEIPT_WAIT_MS = 6_000;
/** Longest a server-side change waits for this till's rows to upload first. */
const UPLOAD_WAIT_MS = 15_000;

type Direction = "owed_to_me" | "i_owe";
type Status = "open" | "settled";

interface Debt {
  id: string;
  shop_id: string;
  created_by: string;
  direction: Direction;
  person_name: string;
  party_id: string | null;
  /** Their ID in this shop — joined from the party row, not stored here. */
  party_number?: number | null;
  /** Where they are (lib/party-location). */
  area?: string;
  phone: string | null;
  amount: number;
  paid_amount: number;
  currency: string | null;
  due_date: string | null;
  status: Status;
  notes: string | null;
  settled_at: string | null;
  created_at: string;
  updated_at: string;
  /** The bill this row was raised by, when it came from a sale or a purchase. */
  sale_id?: string | null;
  purchase_id?: string | null;
  /** An overpayment's excess row: the account its cash went through. */
  advance_account_id?: string | null;
}

type Group = LedgerGroup<Debt>;
type EntryKind = "payment" | "increase";

interface DebtPayment {
  id: string;
  debt_id: string;
  shop_id: string;
  amount: number;
  /** Written off alongside the cash — clears balance but was never collected. */
  discount?: number;
  payment_date: string;
  notes: string | null;
  created_by: string;
  created_at: string;
  kind: EntryKind;
  account_id?: string | null;
  /** The cheque this entry came from — it moves only with the cheque. */
  cheque_id?: string | null;
  /** The receipt it was given on — shared by every bill one payment covered. */
  receipt_id?: string | null;
  /** Set when a return or a purchase wrote this entry — it can't be edited here. */
  sale_return_id?: string | null;
  supplier_return_id?: string | null;
  purchase_id?: string | null;
}

/** A synced payment_receipts row (numbers may arrive as strings) → the slip's shape. */
function toReceiptDto(r: Record<string, unknown>): PaymentReceiptDto {
  return {
    id: String(r.id),
    receipt_number: (r.receipt_number as string | null) ?? null,
    person_name: String(r.person_name ?? ""),
    phone: (r.phone as string | null) ?? null,
    direction: r.direction === "i_owe" ? "i_owe" : "owed_to_me",
    amount: Number(r.amount ?? 0),
    discount: Number(r.discount ?? 0),
    method: (r.method as string | null) ?? null,
    balance_before: Number(r.balance_before ?? 0),
    balance_after: Number(r.balance_after ?? 0),
    payment_date: String(r.payment_date ?? "").slice(0, 10),
    notes: (r.notes as string | null) ?? null,
    created_at: String(r.created_at ?? new Date().toISOString()),
  };
}

const empty = {
  direction: "owed_to_me" as Direction,
  person_name: "",
  phone: "",
  amount: "",
  due_date: "",
  notes: "",
  /** The money account the amount went out of / came into; "" = none moved. */
  account_id: "",
};

const emptyPayment = {
  kind: "payment" as EntryKind,
  amount: "",
  // Written off at the same time — the customer asks for something off to
  // settle and the shop agrees. It clears the balance exactly as cash does,
  // so it is recorded apart from the amount rather than folded into it.
  discount: "",
  payment_date: new Date().toISOString().slice(0, 10),
  notes: "",
  /** Paid by a post-dated cheque instead of cash / an account. */
  byCheque: false,
  cheque_number: "",
  bank_name: "",
  cheque_date: "",
};

const getRemainingAmount = (debt: Pick<Debt, "amount" | "paid_amount">) =>
  Math.max(Number(debt.amount) - Number(debt.paid_amount ?? 0), 0);

/** How one khata row is named inside a person's account. */
const billLabel = (d: Pick<Debt, "sale_id" | "purchase_id" | "notes">, billNo: Map<string, string>) =>
  d.sale_id
    ? `Bill ${billNo.get(d.sale_id) ?? ""}`.trim()
    : d.purchase_id
      ? `Purchase ${billNo.get(d.purchase_id) ?? ""}`.trim()
      : d.notes?.trim() || "Ledger entry";

export default function Debts() {
  const { currentShop } = useShop();
  const navigate = useNavigate();

  // A bill on a person's ledger: a sale opens on Sales (read from the local
  // store, so it works offline); a purchase voucher is built on the server.
  const [voucher, setVoucher] = useState<PurchaseSlip | null>(null);
  const openBill = async (b: { sale_id: string | null; purchase_id: string | null }) => {
    if (b.sale_id) {
      navigate(`/sales?sale=${b.sale_id}`);
    } else if (b.purchase_id) {
      const slip = await rpc<PurchaseSlip | null>("getPurchaseReceiptAction", b.purchase_id).catch(() => null);
      if (!slip) {
        toast.error(navigator.onLine ? "This purchase could not be opened — it may have been deleted." : "Opening a purchase needs a connection.");
        return;
      }
      setVoucher(slip);
    }
  };
  const { user } = useAuth();
  const perms = usePermissions();
  const formatMoney = useFormatMoney();
  const canManage = perms.can("debts", "create") || perms.can("debts", "edit");

  const { data: rawDebts, loading: debtsLoading } = useLocalStore<Debt>("debts", currentShop?.id);
  const { data: allPayments } = useLocalStore<DebtPayment>("debt_payments", currentShop?.id);
  // Only to name the account each settlement went through in the details log.
  const { data: moneyAccounts } = useLocalStore<{ id: string; name: string }>("money_accounts", currentShop?.id);

  /**
   * ⚠️ paid_amount is DERIVED, not read. The stored column is the server's
   * figure and lags any settlement taken offline, so it is recomputed here
   * with the server's own rule — cash plus written-off discount, kind
   * "payment" only — and the two therefore always agree once the push lands.
   */
  const { data: parties } = useLocalStore<{ id: string; party_number?: number | null; city?: string | null; address?: string | null }>("suppliers", currentShop?.id);
  const items: Debt[] = useMemo(() => {
    const partyOf = new Map(parties.map((p) => [p.id, p]));
    const byDebt = new Map<string, DebtPayment[]>();
    for (const p of allPayments) {
      const arr = byDebt.get(p.debt_id) ?? [];
      arr.push(p);
      byDebt.set(p.debt_id, arr);
    }
    return [...rawDebts]
      .map((d) => ({
        ...d,
        party_number: d.party_id ? partyOf.get(d.party_id)?.party_number ?? null : null,
        area: d.party_id && partyOf.has(d.party_id) ? areaOf(partyOf.get(d.party_id)!) : "",
        paid_amount: derivePaidAmount(byDebt.get(d.id) ?? []),
      }))
      .sort(
        (a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime(),
      );
  }, [rawDebts, allPayments, parties]);
  const loading = debtsLoading;
  // Khatas the person sees in their own app: corrected there, never edited or deleted.
  const locks = useKhataLocks(currentShop?.id);
  const lockedRow = (d: { party_id?: string | null; created_at?: string | null }) => entryLocked(locks, d.party_id, d.created_at);
  const [correcting, setCorrecting] = useState<EntryToCorrect | null>(null);
  const [filter, setFilter] = useState<"all" | Direction>("all");
  /** Cloth shops: only wholesale or only retail customers. */
  const [kind, setKind] = useState<CustomerTypeFilter>("all");
  const { on: typed, typeOf } = useCustomerTypes();
  const [search, setSearch] = useState("");
  // Global search lands here with `?q=<name>`: search the ledger for them.
  useLandingParams(["q"] as const, ({ q }) => {
    // Looked up by name: their account shows whenever it last moved.
    if (q) { setSearch(q); setRange(ALL_DATES); }
  });
  /** Accounts with an entry or a payment in these days; both empty = everything. */
  const [range, setRange] = useState<{ from: string; to: string }>(() => startRange(ALL_DATES));

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Debt | null>(null);
  const [form, setForm] = useState({ ...empty });
  /** Who the ledger is against, when it was picked rather than typed. */
  const [person, setPerson] = useState<LedgerPerson | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  /**
   * One account per person. Every unpaid bill still has its own khata row (so
   * editing or voiding that bill reverses exactly its share), but a customer
   * with two unpaid bills is ONE ledger on this screen, not two.
   */
  const groups = useMemo(
    () => groupLedgers(items).sort((a, b) => b.latest_at.localeCompare(a.latest_at)),
    [items],
  );

  /**
   * Each bill's number, for naming it inside the account. Looked up by id
   * rather than loading every sale and purchase into this page.
   */
  const [billNo, setBillNo] = useState<Map<string, string>>(new Map());
  const billIds = useMemo(
    () =>
      items
        .map((d) => (d.sale_id ? `sales:${d.sale_id}` : d.purchase_id ? `purchases:${d.purchase_id}` : ""))
        .filter(Boolean)
        .sort()
        .join(","),
    [items],
  );
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const next = new Map<string, string>();
      for (const ref of billIds ? billIds.split(",") : []) {
        const [table, id] = ref.split(":");
        const row = await getById<{ receipt_number?: string | null; reference_number?: string | null }>(table, id);
        const no = table === "sales" ? row?.receipt_number : row?.reference_number;
        if (no) next.set(id, no);
      }
      if (!cancelled) setBillNo(next);
    })();
    return () => { cancelled = true; };
  }, [billIds]);

  const [paymentsOpen, setPaymentsOpen] = useState(false);
  // Held by ledger key, not by value: the open dialog's balance has to follow
  // the derived list, so recording a payment updates it without a refetch.
  const [payKey, setPayKey] = useState<string | null>(null);
  const selectedGroup = useMemo(() => groups.find((g) => g.key === payKey) ?? null, [groups, payKey]);
  /** The same person's account facing the other way — its history belongs here too. */
  const otherSides = useMemo(
    () => (selectedGroup ? counterpartGroups(groups, selectedGroup) : []),
    [groups, selectedGroup],
  );
  const payments: DebtPayment[] = useMemo(() => {
    // ⚠️ Display only: both sides' entries, so a supplier whose old "to receive"
    // account a purchase settled still shows that history. Nothing that moves
    // a balance reads this list.
    const ids = new Set([...(selectedGroup ? [selectedGroup] : []), ...otherSides].flatMap((g) => g.debts.map((d) => d.id)));
    return allPayments
      .filter((p) => ids.has(p.debt_id))
      // Newest first, like every other history.
      .sort(
        (a, b) =>
          String(b.payment_date ?? "").localeCompare(String(a.payment_date ?? "")) ||
          String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")),
      );
  }, [allPayments, selectedGroup, otherSides]);
  const [payAccountId, setPayAccountId] = useState<string | null>(null);
  const [paymentForm, setPaymentForm] = useState({ ...emptyPayment });
  const [paymentSaving, setPaymentSaving] = useState(false);
  /** The receipt on screen — straight after a payment, or a reprint. */
  const [receipt, setReceipt] = useState<PaymentReceiptDto | null>(null);
  const [confirmPaymentDeleteId, setConfirmPaymentDeleteId] = useState<string | null>(null);
  const [editEntry, setEditEntry] = useState<EditableLedgerEntry | null>(null);
  const [detailsKey, setDetailsKey] = useState<string | null>(null);
  // One person's whole account as a single statement (lib/person-ledger) —
  // every bill and payment, both directions, one running balance. Read from
  // the local store, so it works offline.
  const [ledgerKey, setLedgerKey] = useState<string | null>(null);
  const detailsGroup = useMemo(() => groups.find((g) => g.key === detailsKey) ?? null, [groups, detailsKey]);
  const [importOpen, setImportOpen] = useState(false);
  /** Bulk payments: many people on one sheet, receiving or paying. */
  const [collectOpen, setCollectOpen] = useState(false);

  const cur = currentShop?.currency ?? "USD";

  /** Open WhatsApp (owner's own) with a pre-filled reminder for everything the person owes. */
  /**
   * WhatsApp is offered on EVERY ledger. With no phone on file it asks for one
   * first — saved onto the ledger and, if it has none, the person's record —
   * then opens the chat. Saving goes through the server, so it needs a connection.
   */
  const [phoneFor, setPhoneFor] = useState<Group | null>(null);
  const [phoneDraft, setPhoneDraft] = useState("");
  const [savingPhone, setSavingPhone] = useState(false);

  const openChat = (g: Group, phone: string) => {
    const message = buildLedgerMessage({
      direction: g.direction,
      personName: g.person_name,
      shopName: currentShop?.name ?? "our shop",
      balance: g.remaining,
      currency: g.currency ?? cur,
      dueDate: g.due_date,
      formatMoney,
    });
    if (!openWhatsApp(phone, message)) toast.error("This phone number looks invalid for WhatsApp.");
  };

  const sendReminder = (g: Group) => {
    if (g.phone) return openChat(g, g.phone);
    setPhoneDraft("");
    setPhoneFor(g);
  };

  const savePhoneAndSend = async () => {
    if (!phoneFor) return;
    if (!isOnline()) return toast.error("Saving a phone number needs a working connection — try again once the line is back.");
    setSavingPhone(true);
    try {
      // The rows may only exist on this till so far — push them first, but
      // never wait on a slow line for more than a moment.
      await withinDeadline(pushNow().catch(() => {}), UPLOAD_WAIT_MS);
      const res = (await rpc("setLedgerPhoneAction", phoneFor.debts.map((d) => d.id), phoneDraft)) as {
        ok: boolean;
        error?: string;
        phone?: string;
      };
      if (!res.ok || !res.phone) return toast.error(res.error ?? "Could not save the phone number.");
      const g = phoneFor;
      setPhoneFor(null);
      toast.success(`Phone saved for ${g.person_name}`);
      void pushNow().catch(() => {});
      openChat(g, res.phone);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the phone number.");
    } finally {
      setSavingPhone(false);
    }
  };

  /** Several bills: the pencil/bin can't know which one, so open the list of them. */
  const pickBill = (g: Group, what: "edit" | "delete") => {
    setDetailsKey(g.key);
    toast.info(`${g.person_name} has ${g.debts.length} bills — pick the one to ${what} below.`);
  };

  /**
   * The khata reads from the local store, so it works with no connection.
   *
   * ⚠️ `paid_amount` on the row is the SERVER's figure and lags a settlement
   * taken offline, so it is recomputed here from the local payments using the
   * server's own rule — cash plus written-off discount, kind "payment" only.
   * Trusting the stored column would show a balance that ignores money the
   * shop just took.
   */
  const load = async () => {
    return items;
  };


  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentShop?.id]);

  const filtered = useMemo(() => {
    // Every account is listed: open ones first, settled ones after them with a
    // badge, still fully usable (add more, receive, print, message).
    const rank = (g: Group) => (g.status === "open" ? 0 : 1);
    return groups.filter((g) => {
      if (filter !== "all" && g.direction !== filter) return false;
      if (typed && !matchesCustomerType(kind, typeOf(g.party_id))) return false;
      // A row is touched when it's written (created_at) and again whenever a
      // payment lands on it (updated_at) — either in the range keeps the account.
      if (range.from || range.to) {
        const inRange = (iso: string | null | undefined) => {
          if (!iso) return false;
          const d = new Date(iso);
          const dayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          return (!range.from || dayStr >= range.from) && (!range.to || dayStr <= range.to);
        };
        if (!g.debts.some((d) => inRange(d.created_at) || inRange((d as { updated_at?: string | null }).updated_at))) return false;
      }
      if (search) {
        const s = searchText(search);
        const hit =
          partyNumberMatches(g.debts[0]?.party_number, s) ||
          g.person_name.toLowerCase().includes(s) ||
          (g.phone ?? "").toLowerCase().includes(s) ||
          g.debts.some(
            (d) =>
              (d.notes ?? "").toLowerCase().includes(s) ||
              (d.phone ?? "").toLowerCase().includes(s) ||
              ((d.sale_id && billNo.get(d.sale_id)) || (d.purchase_id && billNo.get(d.purchase_id)) || "")
                .toLowerCase()
                .includes(s),
          );
        if (!hit) return false;
      }
      return true;
    }).sort((a, b) => rank(a) - rank(b));
  }, [groups, filter, search, billNo, range, typed, kind, typeOf]);

  // The tiles follow the list: the receive/pay filter, the dates and the search
  // all narrow them, so searching one person shows what THAT person owes.
  const totals = useMemo(() => {
    let owedToMe = 0;
    let iOwe = 0;
    filtered.forEach((g) => {
      g.debts.forEach((d) => {
        const remaining = getRemainingAmount(d);
        if (remaining <= 0) return;
        if (d.direction === "owed_to_me") owedToMe += remaining;
        else iOwe += remaining;
      });
    });
    return { owedToMe, iOwe, net: owedToMe - iOwe };
  }, [filtered]);

  const { page, pageSize, setPage, setPageSize, visible, totalItems } = usePagination(filtered, {
    key: "debts",
    resetDeps: [filter, search, range],
  });

  const selectedRemaining = selectedGroup?.remaining ?? 0;

  useAddNew({ "ledger-entry": canManage && (() => startCreate()) });

  const startCreate = () => {
    setEditing(null);
    setForm({ ...empty });
    setOpen(true);
  };

  const startEdit = (d: Debt) => {
    setEditing(d);
    setPerson(
      d.party_id
        ? {
            id: d.party_id, name: d.person_name, phone: d.phone,
            source: "party" as const, role_label: "Party",
            // Only what the row itself remembers; the picker replaces this
            // with the real flags the moment another person is chosen.
            is_customer: false, is_supplier: false, is_maker: false, is_processor: false,
          }
        : null,
    );
    setForm({
      direction: d.direction,
      person_name: d.person_name,
      phone: d.phone ?? "",
      amount: String(d.amount),
      due_date: d.due_date ?? "",
      notes: d.notes ?? "",
      account_id: d.advance_account_id ?? "",
    });
    setOpen(true);
  };

  const ledgerGroup = ledgerKey ? groups.find((g) => g.key === ledgerKey) ?? null : null;
  /** A person's rows (both directions) and entries, shaped for the statement. */
  const statementOf = useCallback((g: Group | null) => {
    const debts = (g ? [g, ...counterpartGroups(groups, g)].flatMap((x) => x.debts) : []).map((d) => ({
      ...d,
      amount: Number(d.amount),
      bill_number: d.sale_id ? billNo.get(d.sale_id) ?? null : d.purchase_id ? billNo.get(d.purchase_id) ?? null : null,
      account_name: d.advance_account_id ? (moneyAccounts.find((a) => a.id === d.advance_account_id)?.name ?? null) : null,
    }));
    const ids = new Set(debts.map((d) => d.id));
    const payments = allPayments
      .filter((p) => ids.has(p.debt_id))
      .map((p) => ({
        ...p,
        amount: Number(p.amount),
        discount: Number(p.discount ?? 0),
        payment_date: String(p.payment_date ?? "").slice(0, 10),
        created_at: p.created_at ?? "",
        notes: p.notes ?? null,
        account_name: p.account_id ? (moneyAccounts.find((a) => a.id === p.account_id)?.name ?? null) : null,
      }));
    return { debts, payments };
  }, [groups, billNo, moneyAccounts, allPayments]);
  const { debts: ledgerDebts, payments: ledgerPayments } = useMemo(() => statementOf(ledgerGroup), [statementOf, ledgerGroup]);
  const detailsStatement = useMemo(() => statementOf(detailsGroup), [statementOf, detailsGroup]);

  const openPaymentsDialog = (g: Group) => {
    setPayKey(g.key);
    setPaymentsOpen(true);
    setPaymentForm({
      ...emptyPayment,
      amount: g.paid > 0 ? String(g.remaining || "") : "",
    });
  };

  // ── Roznamcha hand-off: a line of the day raised as a ledger record ──────
  const lineText = (e: DaybookEntryDto) =>
    [e.kind === "material" && (e.quantity || e.description)
      ? `${e.quantity ? `${Number(Number(e.quantity).toFixed(3))}${e.unit ? ` ${e.unit}` : ""} ` : ""}${e.description ?? ""}`.trim()
      : null, e.notes].filter(Boolean).join(" — ");

  /** A new khata row: whoever TOOK money or goods owes the shop; whoever GAVE is owed. */
  const openEntryFromLine = (e: DaybookEntryDto) => {
    startCreate();
    setForm({
      ...empty,
      direction: e.direction === "out" ? "owed_to_me" : "i_owe",
      person_name: e.party_name,
      amount: e.amount ? String(e.amount) : "",
      notes: lineText(e),
    });
    setPerson(
      e.party_id
        ? {
            id: e.party_id, name: e.party_name, phone: null, source: "party" as const, role_label: "Party",
            is_customer: false, is_supplier: false, is_maker: false, is_processor: false,
          }
        : null,
    );
  };

  /** A payment on their existing account, the amount filled in. */
  const openPaymentFromLine = (e: DaybookEntryDto, direction: Direction) => {
    const name = e.party_name.trim().toLowerCase();
    const group = groups.find(
      (g) => g.direction === direction && g.remaining > 0 &&
        (e.party_id ? g.party_id === e.party_id : g.person_name.trim().toLowerCase() === name),
    );
    if (!group) {
      toast.info(`${e.party_name} has nothing open on the ledger that way — opening a new entry instead.`);
      openEntryFromLine(e);
      return;
    }
    openPaymentsDialog(group);
    setPaymentForm({ ...emptyPayment, amount: e.amount ? String(Math.min(Number(e.amount), group.remaining)) : "", notes: lineText(e) });
  };

  // ── From a customer's or supplier's page: "Ledger" opens their account ───
  // `#/debts?party=<id>&name=<name>&role=customer|supplier`. With an account,
  // its payments dialog opens; with none, a new entry for them. Read once the
  // local store has loaded, then cleared through the router — ⚠️ on this
  // HashRouter, history.replaceState would drop the hash (see useDaybookHandoff).
  const [partyParams, setPartyParams] = useSearchParams();
  const partyHandoff = useRef(false);
  useEffect(() => {
    if (partyHandoff.current || debtsLoading) return;
    const partyId = partyParams.get("party");
    if (!partyId) return;
    partyHandoff.current = true;
    const name = partyParams.get("name") ?? "";
    const role = partyParams.get("role") === "supplier" ? "supplier" : "customer";
    setPartyParams((p) => { const n = new URLSearchParams(p); for (const k of ["party", "name", "role"]) n.delete(k); return n; }, { replace: true });

    const theirs = groups.filter((g) => g.party_id === partyId);
    if (name) setSearch(name);
    setRange(ALL_DATES);
    // Their open account first; the one facing the way their role usually runs breaks a tie.
    const usual: Direction = role === "supplier" ? "i_owe" : "owed_to_me";
    const pick = [...theirs].sort((a, b) =>
      Number(b.remaining > 0) - Number(a.remaining > 0) || Number(b.direction === usual) - Number(a.direction === usual),
    )[0];
    if (pick) {
      openPaymentsDialog(pick);
      return;
    }
    startCreate();
    setForm({ ...empty, direction: usual, person_name: name });
    setPerson({
      id: partyId, name, phone: null, source: "party", role_label: role === "supplier" ? "Supplier" : "Customer",
      is_customer: role === "customer", is_supplier: role === "supplier", is_maker: false, is_processor: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debtsLoading, partyParams]);

  const daybook = useDaybookHandoff({
    ledger_entry: openEntryFromLine,
    ledger_payment_in: (e) => openPaymentFromLine(e, "owed_to_me"),
    ledger_payment_out: (e) => openPaymentFromLine(e, "i_owe"),
  });

  const save = async () => {
    if (!currentShop || !user) return;
    if (!form.person_name.trim()) return toast.error("Name is required");
    const amt = Number(form.amount);
    if (!Number.isFinite(amt) || amt <= 0) return toast.error("Amount must be greater than 0");
    if (editing && amt < Number(editing.paid_amount ?? 0)) {
      return toast.error("Amount cannot be less than the amount already paid");
    }
    setSaving(true);

    const payload = {
      direction: form.direction,
      person_name: form.person_name.trim(),
      // Only parties can be linked; a customer ledger keeps the name snapshot.
      party_id: person?.source === "party" ? person.id : null,
      phone: form.phone.trim() || null,
      amount: amt,
      due_date: form.due_date || null,
      notes: form.notes.trim() || null,
      // The money that opened the entry: the server books it into this
      // account when the row is pushed (and rebuilds it when it changes). A
      // bill's row keeps the bill's money, so it never carries one.
      ...(editing && (editing.sale_id || editing.purchase_id) ? {} : { advance_account_id: form.account_id || null }),
    };
    // Written locally and queued: the khata has to work with no line. `debts`
    // is last-write-wins on the server, so an edit made offline lands cleanly.
    // ⚠️ paid_amount is never written from here — the server derives it from
    // the settlements, and sending a stale figure would move a balance nobody
    // touched.
    const now = new Date().toISOString();
    const newId = editing ? null : uuid();
    try {
      // ⚠️ paid_amount, status and settled_at are DERIVED on the server and
      // must never travel from here. `debts` is last-write-wins, so pushing
      // the figure shown on screen would overwrite the server's — and this
      // terminal may not have pulled every settlement yet, which would book a
      // balance that is quietly too low.
      const { paid_amount: _p, status: _s, settled_at: _st, ...editable } = (editing ?? {}) as Debt & {
        settled_at?: string | null;
      };
      void _p; void _s; void _st;
      await upsertLocal(
        "debts",
        editing
          ? { ...editable, ...payload, updated_at: now }
          : {
              id: newId,
              shop_id: currentShop.id,
              created_by: user.id,
              ...payload,
              currency: currentShop.currency ?? null,
              status: "open",
              paid_amount: 0,
              created_at: now,
              updated_at: now,
            },
        true,
      );
      notifyChange("debts");
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setSaving(false);
    }
    void pushNow().catch(() => {});
    toast.success(editing ? "Ledger entry updated" : "Ledger entry added");
    if (newId && daybook.entry) void daybook.link(newId, `Ledger entry — ${payload.person_name}`);
    setOpen(false);
    await load();
  };

  /**
   * One person's payment, written to this till: the receipt, the overpaid
   * excess (if any) and one settlement row per bill, oldest first — the same
   * split the server makes online. Used by a single payment and by the Bulk
   * payments sheet, so the two can't drift apart.
   *
   * The money account and the recalculated balance are the server's job when
   * these rows are pushed; the terminal only records that the money came in, so
   * the counter can take payment with no connection.
   */
  const writePayment = async (a: {
    group: LedgerGroup<Debt>;
    amount: number;
    discount: number;
    account_id: string | null;
    payment_date: string;
    notes: string | null;
    receipt_id: string;
    /** When it was taken; receipts are numbered in this order. */
    now: string;
  }) => {
    if (!currentShop || !user) throw new Error("No store is open");
    const { group, amount, discount, now } = a;
    const remaining = group.remaining;
    // Cash beyond what is owed opens a row the other way (see splitOverpayment).
    const { settle, excess } = splitOverpayment(remaining, amount, discount);
    const parts = settle + discount > 0
      ? allocateSettlement(
          group.debts.map((d) => ({ id: d.id, created_at: d.created_at, remaining: getRemainingAmount(d) })),
          settle,
          discount,
        )
      : [];
    // The receipt the customer walks away with — one per payment, however many
    // bills it covers. The server gives it its number when it lands.
    const holder = group.debts[group.debts.length - 1];
    const account = a.account_id
      ? await getById<{ name?: string }>("money_accounts", a.account_id).catch(() => null)
      : null;
    await upsertLocal(
      "payment_receipts",
      {
        id: a.receipt_id,
        shop_id: currentShop.id,
        receipt_number: null,
        party_id: holder.party_id ?? null,
        person_name: group.person_name,
        phone: holder.phone ?? null,
        direction: group.direction,
        amount,
        discount,
        account_id: a.account_id,
        method: account?.name ?? null,
        balance_before: Math.round(remaining * 100) / 100,
        balance_after: Math.round((remaining - amount - discount) * 100) / 100,
        payment_date: a.payment_date,
        notes: a.notes,
        created_by: user.id,
        created_at: now,
        updated_at: now,
      },
      true,
    );
    // The overpaid excess: a khata row facing the other way. Its money is
    // booked by the server when the row is pushed (advance_account_id), the
    // same as online — the terminal never writes account rows itself.
    if (excess > 0) {
      await upsertLocal(
        "debts",
        {
          id: uuid(),
          shop_id: currentShop.id,
          created_by: user.id,
          direction: oppositeDirection(group.direction as Direction),
          person_name: holder.person_name,
          phone: holder.phone ?? null,
          party_id: holder.party_id ?? null,
          amount: excess,
          paid_amount: 0,
          currency: currentShop.currency ?? null,
          status: "open",
          advance_account_id: a.account_id,
          due_date: null,
          notes: `Paid ${currentShop.currency ?? ""} ${excess.toLocaleString()} more than was owed on ${fmtDate(a.payment_date)}`.replace("  ", " ") +
            (a.notes ? ` — ${a.notes}` : ""),
          created_at: now,
          updated_at: now,
        },
        true,
      );
      notifyChange("debts");
    }
    for (const part of parts) {
      await upsertLocal(
        "debt_payments",
        {
          id: uuid(),
          shop_id: currentShop.id,
          debt_id: part.debt_id,
          created_by: user.id,
          kind: "payment",
          amount: part.amount,
          discount: part.discount,
          payment_date: a.payment_date,
          account_id: a.account_id,
          notes: a.notes,
          receipt_id: a.receipt_id,
          created_at: now,
        },
        true,
      );
    }
  };

  /** Every account, to receive and to pay, for the Bulk payments sheet. */
  const collectPeople = useMemo<CollectPerson[]>(
    () => groups.map((g) => ({
      key: g.key, side: sideOf(g.direction), name: g.person_name, phone: g.phone, party_number: g.debts[0]?.party_number ?? null,
      area: g.debts.find((d) => d.area)?.area ?? "", remaining: g.remaining,
    })),
    [groups],
  );

  /** The sheet's payments, written here at once and uploaded together — so it works offline too. */
  const saveCollected = async (entries: CollectEntry[], sheet: { payment_date: string; notes: string | null }): Promise<CollectResult[]> => {
    const byKey = new Map(groups.map((g) => [g.key, g]));
    const at = Date.now();
    const results: CollectResult[] = [];
    for (const [i, e] of entries.entries()) {
      const group = byKey.get(e.key);
      try {
        if (!group) throw new Error("This ledger is no longer on this till. Refresh and try again.");
        await writePayment({
          group, amount: e.amount, discount: e.discount, account_id: e.account_id, ...sheet,
          receipt_id: e.request_id, now: new Date(at + i).toISOString(),
        });
        results.push({ key: e.key, ok: true, receipt_id: e.request_id });
      } catch (err) {
        results.push({ key: e.key, ok: false, error: err instanceof Error ? err.message : "Could not be saved" });
      }
    }
    notifyChange("debt_payments");
    void pushNow().catch(() => {});
    return results;
  };

  const savePayment = async () => {
    if (!currentShop || !user || !selectedGroup) return;
    // A cheque settles the khata now; its money reaches an account only when it
    // clears. Cheques live on the server, so this path needs a connection.
    if (paymentForm.kind === "payment" && paymentForm.byCheque) {
      const amt = Number(paymentForm.amount || 0);
      if (!paymentForm.cheque_number.trim()) return toast.error("Enter the cheque number");
      if (!paymentForm.cheque_date) return toast.error("Enter the date on the cheque");
      if (!(amt > 0)) return toast.error("Amount must be greater than 0");
      if (!isOnline()) return toast.error("Recording a cheque needs a working connection — cheques are kept on the server. A cash or bank payment can be recorded offline.");
      setPaymentSaving(true);
      try {
        // The server must hold every khata row this cheque is spread over.
        await withinDeadline(pushNow().catch(() => {}), UPLOAD_WAIT_MS);
        const res = await rpc<{ ok: boolean; error?: string; receipt?: PaymentReceiptDto; rows?: { debts: Record<string, unknown>[]; debt_payments: Record<string, unknown>[] } }>("takeChequeAction", {
          debt_ids: selectedGroup.debts.map((d) => d.id),
          cheque_number: paymentForm.cheque_number.trim(),
          bank_name: paymentForm.bank_name.trim() || null,
          cheque_date: paymentForm.cheque_date,
          amount: amt,
          notes: paymentForm.notes.trim() || null,
        });
        if (!res.ok) return toast.error(res.error ?? "Failed");
        // ⚠️ Write the settlement rows the server just made straight into the
        // local store. Waiting for the pull alone lost them: a background pull
        // landing mid-transaction took a watermark past their timestamp, and
        // the ledger on this till never showed the cheque.
        if (res.rows) {
          await bulkUpsertLocal("debts", res.rows.debts);
          await bulkUpsertLocal("debt_payments", res.rows.debt_payments);
        }
        void pushNow().catch(() => {});
        notifyChange("debt_payments");
        notifyChange("debts");
        if (res.receipt) setReceipt(res.receipt);
      } catch (e) {
        return toast.error(e instanceof Error ? e.message : "Failed");
      } finally {
        setPaymentSaving(false);
      }
      toast.success("Cheque recorded — it's on the Cheques page until it clears");
      if (daybook.entry) void daybook.link(selectedGroup.debts[0].id, `Cheque ${paymentForm.cheque_number.trim()} — ${selectedGroup.person_name}`);
      setPaymentForm({ ...emptyPayment });
      return;
    }
    const amount = Number(paymentForm.amount || 0);
    const discount = paymentForm.kind === "payment" ? Number(paymentForm.discount || 0) : 0;
    const remaining = selectedGroup.remaining;
    if (!Number.isFinite(amount) || amount < 0) return toast.error("Amount can't be negative");
    if (!Number.isFinite(discount) || discount < 0) return toast.error("Discount can't be negative");
    if (paymentForm.kind === "increase" && amount <= 0) {
      return toast.error("Amount must be greater than 0");
    }
    // A settlement can be all cash, all discount, or a mix — what matters is
    // that the two together clear something and never more than is owed.
    if (paymentForm.kind === "payment" && amount + discount <= 0) {
      return toast.error("Enter an amount, a discount, or both");
    }
    // Paying more than is owed is fine — the rest goes on their account the
    // other way (see splitOverpayment). Only a discount can't exceed it.
    if (paymentForm.kind === "payment" && discount > remaining + 0.001) {
      return toast.error("The discount can't be more than the remaining balance");
    }

    const target = paymentForm.kind === "increase" ? increaseTarget(selectedGroup.debts, (d: Debt) => getRemainingAmount(d)) : null;
    if (paymentForm.kind === "increase" && !target) return toast.error("This ledger has no bills");

    setPaymentSaving(true);
    let receiptId: string | null = null;
    try {
      const now = new Date().toISOString();
      const notes = paymentForm.notes.trim() || null;
      if (!target) {
        const id = uuid();
        await writePayment({
          group: selectedGroup, amount, discount, account_id: payAccountId || null,
          payment_date: paymentForm.payment_date, notes, receipt_id: id, now,
        });
        receiptId = id;
      } else {
        await upsertLocal(
          "debt_payments",
          {
            id: uuid(),
            shop_id: currentShop.id,
            debt_id: target.id,
            created_by: user.id,
            kind: "increase",
            amount,
            discount: 0,
            payment_date: paymentForm.payment_date,
            account_id: payAccountId || null,
            notes,
            receipt_id: null,
            created_at: now,
          },
          true,
        );
        // An 'increase' raises the principal; mirror it locally so the balance
        // on screen is right before the push confirms it.
        await upsertLocal("debts", { ...target, amount: Number(target.amount) + amount, updated_at: now }, false);
      }
      notifyChange("debt_payments");
      if (paymentForm.kind === "increase") notifyChange("debts");
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setPaymentSaving(false);
    }
    if (receiptId) {
      // ⚠️ Resolve the number FIRST, then open the slip: printing a receipt
      // that says "Pending sync" when the number was a second away puts a slip
      // in the customer's hand the books will never match. Offline, it opens
      // pending and can be reprinted from the history once it syncs.
      //
      // ⚠️ But only for a few seconds. It used to wait on a full sync with no
      // limit, so on a weak line the counter sat on the payment for minutes.
      // The payment is already saved here; if the number isn't back in time
      // the slip opens "Pending sync" and the number drops in once it lands.
      const upload = pushNow().catch(() => {});
      if (isOnline()) await withinDeadline(upload, RECEIPT_WAIT_MS);
      const fresh = await getById<Record<string, unknown>>("payment_receipts", receiptId).catch(() => null);
      if (fresh) setReceipt(toReceiptDto(fresh));
      if (!fresh?.receipt_number) {
        const id = receiptId;
        void upload.then(async () => {
          const again = await getById<Record<string, unknown>>("payment_receipts", id).catch(() => null);
          if (again?.receipt_number) setReceipt((prev) => (prev && prev.id === id ? toReceiptDto(again) : prev));
        });
      }
    } else {
      void pushNow().catch(() => {});
    }

    toast.success(paymentForm.kind === "payment" ? "Payment recorded" : "Debt increased");
    if (daybook.entry) void daybook.link(selectedGroup.debts[0].id, `Ledger payment — ${selectedGroup.person_name}`);
    setPaymentForm({ ...emptyPayment });
  };

  const remove = async (id: string) => {
    try {
      // The settlements go with it: the server cascades on delete, and locally
      // they would otherwise be orphaned rows still counted into a balance.
      for (const pay of allPayments.filter((p) => p.debt_id === id)) {
        await deleteLocal("debt_payments", pay.id, false);
      }
      await deleteLocal("debts", id, true);
      notifyChange("debts");
      notifyChange("debt_payments");
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : "Failed");
    }
    void pushNow().catch(() => {});
    toast.success("Ledger entry deleted");
    setConfirmId(null);
  };

  /** Reprint from the local copy — works offline, and carries the number once synced. */
  const openReceipt = async (id: string) => {
    const read = () => getById<Record<string, unknown>>("payment_receipts", id).catch(() => null);
    let r = await read();
    // Just taken and not numbered yet: give the upload a moment, so the slip
    // isn't printed without the number the books will know it by.
    if (r && !r.receipt_number && isOnline()) {
      await withinDeadline(pushNow().catch(() => {}), RECEIPT_WAIT_MS);
      r = await read();
    }
    if (!r) return toast.error("That receipt hasn't reached this till yet — try again after a sync");
    setReceipt(toReceiptDto(r));
  };

  const removePayment = async (id: string) => {
    try {
      // The khata's paid figure is recomputed on the server once this delete
      // is pushed; locally it falls out of the derived sum straight away.
      // A payment spread over several bills is one row — and goes as one.
      const ids = groupPaymentParts(payments).find((r) => r.ids.includes(id))?.ids ?? [id];
      for (const partId of ids) await deleteLocal("debt_payments", partId, true);
      notifyChange("debt_payments");
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : "Failed");
    }
    void pushNow().catch(() => {});
    toast.success("Payment deleted");
    setConfirmPaymentDeleteId(null);
  };

  /**
   * Correct a payment typed with the wrong figures. The server replaces the
   * whole payment and rebuilds its money line and receipt, so this needs a
   * connection — the same rule as editing a bill.
   */
  const saveEntryEdit = async (values: LedgerEntryEdit): Promise<string | null> => {
    if (!editEntry) return null;
    if (!isOnline()) return "Editing an entry needs a working connection — try again once the line is back.";
    // The server must hold the payment first — it may have been taken offline.
    await withinDeadline(pushNow().catch(() => {}), UPLOAD_WAIT_MS);
    const res = await rpc<{
      ok: boolean;
      error?: string;
      removed_payment_ids?: string[];
      rows?: { debts: Record<string, unknown>[]; debt_payments: Record<string, unknown>[] };
    }>("updateLedgerEntryAction", { payment_id: editEntry.id, ...values });
    if (!res.ok) return res.error ?? "Failed to update entry";
    // Apply what the server wrote at once rather than waiting on the pull:
    // the old settlements go, the new ones (and any advance row) arrive.
    for (const id of res.removed_payment_ids ?? []) await deleteLocal("debt_payments", id, false);
    if (res.rows) {
      await bulkUpsertLocal("debts", res.rows.debts);
      await bulkUpsertLocal("debt_payments", res.rows.debt_payments);
    }
    notifyChange("debt_payments");
    notifyChange("debts");
    void pushNow().catch(() => {});
    toast.success("Entry updated — balance and account adjusted");
    setEditEntry(null);
    return null;
  };

  /** Why an entry can't be edited here, or null when it can. */
  const editBlock = (p: DebtPayment): string | null =>
    p.cheque_id ? "Part of a cheque — change it on the Cheques page"
      : p.sale_return_id || p.supplier_return_id ? "Came from a return — edit or delete the return"
      : p.purchase_id ? "Came from a purchase — edit the purchase"
      : null;

  /**
   * Print an A4 statement — one account, or every account. Goes through a
   * hidden iframe so the sheet is the document, without the app's chrome
   * around it; the browser's print dialog is also how it becomes a PDF.
   */
  const printStatements = async (ids?: string[]) => {
    if (!currentShop) return;
    // Built from the local store rather than fetched: every figure on the
    // sheet is already here, and a shop settling up with someone at the
    // counter should not need the line to be up to hand them their statement.
    // One sheet per PERSON, not per khata row — the same merge the server's
    // statement action makes.
    const wanted = ids ? items.filter((d) => ids.includes(d.id)) : items;
    const ledgers = groupLedgers(wanted)
      .sort((a, b) => a.person_name.localeCompare(b.person_name))
      .map((g) => ({
        person_name: g.person_name,
        phone: g.phone,
        direction: g.direction,
        amount: g.amount,
        paid_amount: g.paid,
        notes: g.debts.length === 1 ? g.debts[0].notes : null,
        // Every bill and entry, so the sheet prints the same dated history as
        // the account dialog (personLedgerLog) rather than one opening lump.
        bills: g.debts.map((d) => ({
          id: d.id,
          amount: Number(d.amount ?? 0),
          created_at: d.created_at,
          label: billLabel(d, billNo),
          notes: d.sale_id || d.purchase_id ? d.notes : null,
        })),
        payments: allPayments
          .filter((pay) => g.debts.some((d) => d.id === pay.debt_id))
          .map((pay) => ({
            id: pay.id,
            debt_id: pay.debt_id,
            payment_date: String(pay.payment_date ?? "").slice(0, 10),
            created_at: pay.created_at ?? null,
            amount: Number(pay.amount ?? 0),
            discount: Number(pay.discount ?? 0),
            kind: String(pay.kind ?? "payment"),
            notes: pay.notes ?? null,
            account_name: pay.account_id ? (moneyAccounts.find((a) => a.id === pay.account_id)?.name ?? null) : null,
            // Folds one payment's parts (several bills) into one statement line.
            receipt_id: (pay as { receipt_id?: string | null }).receipt_id ?? null,
          })),
      }));
    if (ledgers.length === 0) return toast.error("Nothing to print.");

    const html = buildLedgerStatementHtml({
      shop: { name: currentShop.name, phone: currentShop.phone, address: currentShop.address },
      ledgers,
      currency: cur,
      subtitle: ledgers.length === 1 ? undefined : `${ledgers.length} accounts`,
    });

    // A4 fixed, whatever the printer's default paper (lib/printA4).
    try {
      await printDocumentA4(html, ledgers.length === 1 ? `statement-${ledgers[0].person_name}` : "ledger-statements");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not open the print view.");
    }
  };

  /** A correction or an answer was written on the server: bring its rows down. */
  const khataChanged = () => { void syncNow().catch(() => {}); };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Ledger (Khata)</h1>
          <p className="text-sm text-muted-foreground">Track money you will receive and money you need to pay.</p>
        </div>
        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <Printer className="size-4 mr-2" /> Print
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {/* Printing "all" from the filtered list would silently drop
                    the settled accounts, since the list opens on Open. */}
                <DropdownMenuItem onClick={() => void printStatements()}>
                  Every account ({groups.length})
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void printStatements(filtered.flatMap((g) => g.debts.map((d) => d.id)))}>
                  Just this list ({filtered.length})
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <Upload className="size-4 mr-2" /> Import
            </Button>
            {perms.can("debts", "create") && (
              <Button variant="outline" onClick={() => setCollectOpen(true)}>
                <HandCoins className="size-4 mr-2" /> Bulk payments
              </Button>
            )}
            <Button onClick={startCreate}>
              <Plus className="size-4 mr-2" /> Add debt
            </Button>
          </div>
        )}
      </div>

      <PageTip id="debts.intro" title="Two directions: to receive, and to pay">
        Use <b>To receive</b> when a customer owes you (these are also created automatically from credit sales at POS).
        Use <b>To pay</b> for money your {businessWords().one} owes a supplier or anyone else. Each person has one ledger: a new unpaid bill
        adds to it, and a payment clears their oldest bill first. Once fully paid, the ledger is marked <b>settled</b>.
      </PageTip>



      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
            <ArrowDownLeft className="size-4 text-success" /> To receive
          </div>
          <div className="text-lg sm:text-2xl font-bold mt-1 tabular-nums break-words leading-tight">{formatMoney(totals.owedToMe, cur)}</div>
          <div className="text-xs text-muted-foreground mt-1">Open remaining balance</div>
        </Card>
        <Card className="p-4">
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
            <ArrowUpRight className="size-4 text-destructive" /> To pay
          </div>
          <div className="text-lg sm:text-2xl font-bold mt-1 tabular-nums break-words leading-tight">{formatMoney(totals.iOwe, cur)}</div>
          <div className="text-xs text-muted-foreground mt-1">Open remaining balance</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">Net balance</div>
          <div
            className={
              "text-lg sm:text-2xl font-bold mt-1 tabular-nums break-words leading-tight " +
              (totals.net >= 0 ? "text-success" : "text-destructive")
            }
          >
            {formatMoney(totals.net, cur)}
          </div>
          <div className="text-xs text-muted-foreground mt-1">Based on unpaid amounts only</div>
        </Card>
      </div>

      <KhataRequestsCard
        currency={cur}
        canAnswer={canManage}
        onChanged={khataChanged}
        onOpen={(r) => {
          const theirs = groups.filter((g) => g.party_id === r.party_id);
          const g = theirs.find((x) => x.direction === "owed_to_me") ?? theirs[0];
          if (g) setLedgerKey(g.key); else toast.error("Nothing is on their ledger any more.");
        }}
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={filter} onValueChange={(v) => setFilter(v as "all" | Direction)}>
              <SelectTrigger className="w-44 h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All directions</SelectItem>
                <SelectItem value="owed_to_me">To receive</SelectItem>
                <SelectItem value="i_owe">To pay</SelectItem>
              </SelectContent>
            </Select>
            <CustomerTypeSelect value={kind} onChange={setKind} />
            <Input
              placeholder="Search name, ID, phone, bill #, notes…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-56"
            />
          </div>
          <div className="w-full">
            <DateRangeFilter from={range.from} to={range.to} onChange={setRange} />
            {(range.from || range.to) && (
              <p className="text-xs text-muted-foreground mt-1">
                Showing accounts with an entry or a payment in these dates. Balances are the full balance.
              </p>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead className="text-right">Total &amp; paid</TableHead>
                <TableHead className="text-right">Remaining</TableHead>
                <TableHead>Due</TableHead>
                <TableHead className="w-0"><span className="sr-only">Actions</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={5} className="text-center py-10 text-muted-foreground">Loading…</TableCell></TableRow>
              ) : visible.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center py-10 text-muted-foreground">No debts to show.</TableCell></TableRow>
              ) : visible.map((g) => {
                const money = (n: number) => formatMoney(n, g.currency ?? cur);
                const only = g.debts.length === 1 ? g.debts[0] : null;

                return (
                  <TableRow key={g.key}>
                    <TableCell>
                      <div className="font-medium flex items-center gap-2">
                        <button
                          type="button"
                          className="text-left hover:underline underline-offset-2"
                          title="Open this ledger"
                          onClick={() => setLedgerKey(g.key)}
                        >
                          {g.person_name}
                        </button>
                        {g.debts[0]?.party_number ? <span className="text-xs font-normal tabular-nums text-muted-foreground">{partyNumberLabel(g.debts[0].party_number)}</span> : null}
                        <CustomerTypeBadge partyId={g.party_id} />
                        {locks.some((l) => l.party_id === g.party_id) && <SharedBadge />}
                        {g.status === "settled" && (
                          <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-medium uppercase tracking-wide">Settled</Badge>
                        )}
                      </div>
                      {g.phone && <div className="text-xs text-muted-foreground">{g.phone}</div>}
                      {g.debts.length > 1 && (
                        <div className="text-xs text-muted-foreground">{g.debts.length} bills</div>
                      )}
                    </TableCell>
                    {/* Total with how much of it is paid as a thin bar, and the
                        remaining amount coloured by direction — green is money
                        coming in, red is money going out — instead of a pill. */}
                    <TableCell className="text-right">
                      <div className="tabular-nums">{money(g.amount)}</div>
                      <div className="mt-1 ms-auto h-1 w-24 rounded-full bg-muted overflow-hidden" title={`${money(g.paid)} paid`}>
                        <div
                          className={`h-full ${g.direction === "owed_to_me" ? "bg-success" : "bg-destructive"}`}
                          style={{ width: `${g.amount > 0 ? Math.min(100, (g.paid / g.amount) * 100) : 0}%` }}
                        />
                      </div>
                      <div className="text-[11px] text-muted-foreground tabular-nums mt-0.5">{money(g.paid)} paid</div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div
                        className={`tabular-nums font-semibold ${g.remaining <= 0 ? "text-muted-foreground" : g.direction === "owed_to_me" ? "text-success" : "text-destructive"}`}
                      >
                        {money(g.remaining)}
                      </div>
                      <div className="text-[11px] text-muted-foreground inline-flex items-center gap-0.5">
                        {g.direction === "owed_to_me"
                          ? <><ArrowDownLeft className="size-3" /> to receive</>
                          : <><ArrowUpRight className="size-3" /> to pay</>}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">{g.due_date ? fmtDate(g.due_date) : null}</TableCell>

                    <TableCell className="text-right">
                      {canManage && (
                        <RowActions
                          actions={[
                            { label: "View ledger", icon: BookOpen, onClick: () => setLedgerKey(g.key) },
                            { label: "Payments", icon: Wallet, onClick: () => openPaymentsDialog(g) },
                            {
                              label: g.phone ? "Message on WhatsApp" : "Message on WhatsApp (add a phone first)",
                              icon: MessageCircle,
                              onClick: () => sendReminder(g),
                              className: "text-success",
                            },
                            { label: "Details", icon: Eye, onClick: () => setDetailsKey(g.key) },
                            { label: "Print statement", icon: Printer, onClick: () => void printStatements(g.debts.map((d) => d.id)) },
                            // With several bills one pencil can't say which, so it opens the bills to pick.
                            { label: "Edit", icon: Pencil, onClick: () => (only ? startEdit(only) : pickBill(g, "edit")), hidden: g.debts.every(lockedRow) },
                            { label: "Correct an entry", icon: Pencil, onClick: () => setLedgerKey(g.key), hidden: !g.debts.every(lockedRow) },
                            { label: "Delete", icon: Trash2, onClick: () => (only ? setConfirmId(only.id) : pickBill(g, "delete")), destructive: true, hidden: g.debts.every(lockedRow) },
                          ]}
                        />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={totalItems}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
        />
      </Card>

      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) daybook.abandon(); }}>
        <DialogContent data-add-new="ledger-entry">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit debt" : "Add debt"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={form.direction} onValueChange={(v) => setForm({ ...form, direction: v as Direction })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="owed_to_me">I will receive money</SelectItem>
                  <SelectItem value="i_owe">I will pay money</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Person</Label>
              <LedgerPersonPicker
                value={person}
                onChange={(p) => {
                  setPerson(p);
                  if (p) setForm((f) => ({ ...f, person_name: p.name, phone: p.phone ?? "" }));
                }}
              />
              <p className="text-[11px] text-muted-foreground">
                Customers and every kind of party are in this list. Use + to add someone new.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Name on the ledger</Label>
                <Input value={form.person_name} onChange={(e) => setForm({ ...form, person_name: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Phone (optional)</Label>
                <PhoneInput value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Amount ({cur})</Label>
                <Input type="number" inputMode="decimal" min="0" step="0.01"
                  value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
                {editing && Number(editing.paid_amount ?? 0) > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Already paid: {formatMoney(editing.paid_amount, editing.currency ?? cur)}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label>Due date (optional)</Label>
                <DateInput value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
              </div>
            </div>
            {!(editing && (editing.sale_id || editing.purchase_id)) && (
              <div className="space-y-1">
                <AccountPicker
                  key={editing?.id ?? "new"}
                  value={form.account_id}
                  onChange={(v) => setForm((f) => ({ ...f, account_id: v ?? "" }))}
                  autoDefault={false}
                  warnNone={false}
                  label={form.direction === "owed_to_me"
                    ? "Paid out of (leave empty if no money was paid)"
                    : "Received into (leave empty if no money was received)"}
                />
                <p className="text-xs text-muted-foreground">
                  Choose an account only if this money actually left or came into it — it moves that account's balance.
                </p>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Notes (optional)</Label>
              <Textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setOpen(false); daybook.abandon(); }}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? "Saving…" : editing ? "Update" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={paymentsOpen}
        onOpenChange={(nextOpen) => {
          setPaymentsOpen(nextOpen);
          if (!nextOpen) daybook.abandon();
          if (!nextOpen) {
            setPayKey(null);
            setPaymentForm({ ...emptyPayment });
          }
        }}
      >
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Payments{selectedGroup ? ` · ${selectedGroup.person_name}` : ""}</DialogTitle>
          </DialogHeader>

          {selectedGroup && (
            // min-w-0: the dialog is a grid, and without it the entries table
            // (wider now it names each bill) stretches the dialog past its edge.
            <div className="space-y-4 py-2 min-w-0">
              <div className="grid gap-3 sm:grid-cols-3">
                <Card className="p-3">
                  <div className="text-xs text-muted-foreground">Total debt</div>
                  <div className="mt-1 font-semibold tabular-nums">{formatMoney(selectedGroup.amount, selectedGroup.currency ?? cur)}</div>
                </Card>
                <Card className="p-3">
                  <div className="text-xs text-muted-foreground">Paid</div>
                  <div className="mt-1 font-semibold tabular-nums">{formatMoney(selectedGroup.paid, selectedGroup.currency ?? cur)}</div>
                </Card>
                <Card className="p-3">
                  <div className="text-xs text-muted-foreground">Remaining</div>
                  <div className="mt-1 font-semibold tabular-nums">{formatMoney(selectedRemaining, selectedGroup.currency ?? cur)}</div>
                </Card>
              </div>

              {canManage && (
                <div className="rounded-md border p-4 space-y-3">
                  <div className="space-y-1.5">
                    <Label>Entry type</Label>
                    <RadioGroup
                      value={paymentForm.kind}
                      onValueChange={(v) => {
                        // An added debt moves money only when an account is
                        // chosen on purpose, so it starts with none — the
                        // drawer default would take cash out for credit goods.
                        if (v === "increase") setPayAccountId(null);
                        setPaymentForm({ ...paymentForm, kind: v as EntryKind });
                      }}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                    >
                      <label
                        htmlFor="kind-payment"
                        className={
                          "flex items-start gap-2 rounded-md border p-3 cursor-pointer transition-colors " +
                          (paymentForm.kind === "payment" ? "border-primary bg-primary/5" : "hover:bg-muted/50")
                        }
                      >
                        <RadioGroupItem value="payment" id="kind-payment" className="mt-0.5" />
                        <div className="space-y-0.5">
                          <div className="text-sm font-medium flex items-center gap-1.5">
                            <TrendingDown className="size-4 text-success" />
                            {selectedGroup.direction === "owed_to_me" ? "Receive payment" : "Make payment"}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {selectedGroup.debts.length > 1
                              ? "Reduces the remaining balance, oldest bill first."
                              : "Reduces the remaining balance."}
                          </div>
                        </div>
                      </label>
                      <label
                        htmlFor="kind-increase"
                        className={
                          "flex items-start gap-2 rounded-md border p-3 cursor-pointer transition-colors " +
                          (paymentForm.kind === "increase" ? "border-primary bg-primary/5" : "hover:bg-muted/50")
                        }
                      >
                        <RadioGroupItem value="increase" id="kind-increase" className="mt-0.5" />
                        <div className="space-y-0.5">
                          <div className="text-sm font-medium flex items-center gap-1.5">
                            <TrendingUp className="size-4 text-destructive" />
                            Add more debt
                          </div>
                          <div className="text-xs text-muted-foreground">Increases the total owed.</div>
                        </div>
                      </label>
                    </RadioGroup>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Amount</Label>
                      <Input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="0.01"
                        value={paymentForm.amount}
                        onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                      />
                    </div>
                    {paymentForm.kind === "payment" && paymentForm.byCheque &&
                      Number(paymentForm.amount || 0) > selectedRemaining + 0.001 && (
                      <p className="sm:col-span-2 text-xs rounded-md border border-primary/30 bg-primary/5 p-2">
                        {formatMoney(Number(paymentForm.amount || 0) - selectedRemaining, selectedGroup.currency ?? cur)}{" "}
                        more than is owed —{" "}
                        {selectedGroup.direction === "owed_to_me"
                          ? `the balance is cleared and the ${businessWords().one} will owe ${selectedGroup.person_name} the rest once the cheque clears.`
                          : `the balance is cleared and ${selectedGroup.person_name} will owe the ${businessWords().one} the rest once the cheque clears.`}
                      </p>
                    )}
                    {paymentForm.kind === "payment" && !paymentForm.byCheque &&
                      Number(paymentForm.amount || 0) + Number(paymentForm.discount || 0) > selectedRemaining + 0.001 && (
                      <p className="sm:col-span-2 text-xs rounded-md border border-primary/30 bg-primary/5 p-2">
                        {formatMoney(Math.max(0, Number(paymentForm.amount || 0) - Math.max(0, selectedRemaining - Number(paymentForm.discount || 0))), selectedGroup.currency ?? cur)}{" "}
                        more than is owed —{" "}
                        {selectedGroup.direction === "owed_to_me"
                          ? `the balance is cleared and the ${businessWords().one} will owe ${selectedGroup.person_name} the rest.`
                          : `the balance is cleared and ${selectedGroup.person_name} will owe the ${businessWords().one} the rest.`}
                      </p>
                    )}
                    {/* Settling often comes with "take something off" — that
                        clears the balance like cash but was never collected,
                        so it is recorded apart from the amount. */}
                    {paymentForm.kind === "payment" && (
                      <div className="space-y-1.5">
                        <Label>Discount given</Label>
                        <Input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          value={paymentForm.discount}
                          onChange={(e) => setPaymentForm({ ...paymentForm, discount: e.target.value })}
                        />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label>Date</Label>
                      <DateInput
                        value={paymentForm.payment_date}
                        onChange={(e) => setPaymentForm({ ...paymentForm, payment_date: e.target.value })}
                      />
                    </div>
                  </div>
                  {paymentForm.kind === "payment" && currentShop?.cheques_enabled && (
                    <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
                      <Checkbox
                        checked={paymentForm.byCheque}
                        onCheckedChange={(v) => setPaymentForm({ ...paymentForm, byCheque: !!v })}
                      />
                      Paid by cheque
                      <span className="text-xs text-muted-foreground">— comes off the balance now; money reaches the bank when it clears</span>
                    </label>
                  )}
                  {paymentForm.kind === "payment" && paymentForm.byCheque && currentShop?.cheques_enabled ? (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1.5">
                        <Label>Cheque number</Label>
                        <Input value={paymentForm.cheque_number} onChange={(e) => setPaymentForm({ ...paymentForm, cheque_number: e.target.value })} />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Bank</Label>
                        <Input value={paymentForm.bank_name} onChange={(e) => setPaymentForm({ ...paymentForm, bank_name: e.target.value })} placeholder="e.g. HBL" />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Cheque date</Label>
                        <DateInput value={paymentForm.cheque_date} onChange={(e) => setPaymentForm({ ...paymentForm, cheque_date: e.target.value })} />
                      </div>
                    </div>
                  ) : paymentForm.kind === "increase" ? (
                    <AccountPicker
                      key="increase"
                      value={payAccountId}
                      onChange={setPayAccountId}
                      autoDefault={false}
                      warnNone={false}
                      label={selectedGroup.direction === "owed_to_me"
                        ? "Paid out of (leave empty if no money was paid)"
                        : "Received into (leave empty if no money was received)"}
                    />
                  ) : (
                    <AccountPicker key="payment" value={payAccountId} onChange={setPayAccountId} label="Money in / out of" />
                  )}
                  <div className="space-y-1.5">
                    <Label>Notes (optional)</Label>
                    <Input
                      value={paymentForm.notes}
                      onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                      placeholder="Cash, bank transfer, note…"
                    />
                  </div>
                  <div className="flex justify-end">
                    {/* data-enter-submit: this sits outside the dialog's footer, so without it
                        Enter on the last box (notes) found nothing to press. */}
                    <Button onClick={savePayment} disabled={paymentSaving} className="w-full sm:w-auto" data-enter-submit>
                      {paymentSaving ? "Saving…" : paymentForm.kind === "payment" ? "Record payment" : "Add debt"}
                    </Button>
                  </div>
                </div>
              )}

              {otherSides.length > 0 && (
                <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
                  {otherSides.map((o) => (
                    <div key={o.key}>
                      {selectedGroup.person_name} also has a{" "}
                      <span className="font-medium">{o.direction === "owed_to_me" ? "To receive" : "To pay"}</span> account
                      {" "}({o.status === "settled" ? "settled" : `${formatMoney(o.remaining, o.currency ?? cur)} left`}).
                      {" "}Its entries are listed below too, marked with their side, so the whole history with them is in one place.
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-md border overflow-auto max-h-[50vh]">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      {(selectedGroup.debts.length > 1 || otherSides.length > 0) && <TableHead>Bill</TableHead>}
                      <TableHead>Notes</TableHead>
                      <TableHead className="text-right">Discount</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      {/* Pinned, so no long note can push edit and delete out of sight. */}
                      <TableHead className="text-right md:sticky md:end-0 md:z-10 md:bg-background">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payments.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">No entries recorded yet.</TableCell>
                      </TableRow>
                    ) : groupPaymentParts(payments).map((payment) => {
                      const isIncrease = payment.kind === "increase";
                      const allBills = [selectedGroup, ...otherSides].flatMap((g) => g.debts);
                      const bill = allBills.find((d) => d.id === payment.debt_id);
                      const spread = payment.debt_ids.length;
                      const payLocked = entryLocked(locks, (bill ?? selectedGroup).party_id, payment.created_at ? String(payment.created_at) : null);
                      return (
                        <TableRow key={payment.id}>
                          <TableCell className="whitespace-nowrap">{String(payment.payment_date ?? "").slice(0, 10)}</TableCell>
                          <TableCell>
                            {isIncrease ? (
                              <Badge variant="outline" className="text-destructive border-destructive/40">
                                <TrendingUp className="size-3 mr-1" /> Added debt
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-success border-success/40">
                                <TrendingDown className="size-3 mr-1" /> Payment
                              </Badge>
                            )}
                          </TableCell>
                          {(selectedGroup.debts.length > 1 || otherSides.length > 0) && (
                            // Two lines at most: an entry made by hand is labelled with its whole note.
                            <TableCell className="text-sm md:min-w-32 md:max-w-56 break-words">
                              {spread > 1 ? (
                                <span title={payment.debt_ids.map((id) => { const b = allBills.find((d) => d.id === id); return b ? billLabel(b, billNo) : ""; }).filter(Boolean).join(", ")}>
                                  Spread over {spread} bills
                                </span>
                              ) : bill ? <span className="md:line-clamp-2" title={billLabel(bill, billNo)}>{billLabel(bill, billNo)}</span> : "—"}
                              {bill && bill.direction !== selectedGroup.direction && (
                                <Badge variant="secondary" className="ml-2 text-[10px]">
                                  {bill.direction === "owed_to_me" ? "To receive" : "To pay"}
                                </Badge>
                              )}
                            </TableCell>
                          )}
                          <TableCell className="text-sm text-muted-foreground md:min-w-32 break-words">{payment.notes ?? "—"}</TableCell>
                          <TableCell className="text-right tabular-nums text-warning">
                            {Number(payment.discount ?? 0) > 0 ? formatMoney(Number(payment.discount), cur) : "—"}
                          </TableCell>
                          <TableCell className={"text-right tabular-nums whitespace-nowrap font-medium " + (isIncrease ? "text-destructive" : "text-success")}>
                            {isIncrease ? "+" : "−"}{formatMoney(payment.amount, selectedGroup.currency ?? cur)}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap md:sticky md:end-0 md:bg-background">
                            {payment.receipt_id && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-8"
                                onClick={() => void openReceipt(payment.receipt_id!)}
                                title="Receipt"
                              >
                                <ReceiptText className="size-4" />
                              </Button>
                            )}
                            {canManage && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-8"
                                disabled={!!editBlock(payment)}
                                title={editBlock(payment) ?? (payLocked ? "Correct entry" : "Edit entry")}
                                onClick={() => payLocked ? setCorrecting({
                                  key: payment.receipt_id && !isIncrease ? `r-${payment.receipt_id}` : `p-${payment.id}`,
                                  title: isIncrease ? "More debt added" : "Payment", date: String(payment.payment_date).slice(0, 10),
                                  amount: Math.round((Number(payment.amount) + Number(payment.discount ?? 0)) * 100) / 100,
                                  moreHelpsStore: ((bill?.direction ?? selectedGroup.direction) === "owed_to_me") === isIncrease,
                                  account_id: payment.account_id ?? null,
                                }) : setEditEntry({
                                  id: payment.id,
                                  kind: payment.kind,
                                  amount: payment.amount,
                                  discount: payment.discount,
                                  payment_date: String(payment.payment_date).slice(0, 10),
                                  account_id: payment.account_id ?? null,
                                  notes: payment.notes,
                                  spread: payment.debt_ids.length,
                                })}
                              >
                                <Pencil className="size-4" />
                              </Button>
                            )}
                            {canManage && !payLocked && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-8 text-destructive"
                                onClick={() => setConfirmPaymentDeleteId(payment.id)}
                                disabled={!!payment.cheque_id}
                                title={payment.cheque_id ? "Part of a cheque — clear or bounce it on the Cheques page" : "Delete entry"}
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {detailsGroup && (
        <DetailsDialog
          open={!!detailsGroup}
          onClose={() => setDetailsKey(null)}
          title={detailsGroup.person_name}
          subtitle={detailsGroup.direction === "owed_to_me" ? "To receive" : "To pay"}
          rows={[
            { label: "Type", value: detailsGroup.direction === "owed_to_me" ? "I will receive money" : "I will pay money" },
            { label: "Status", value: detailsGroup.status === "settled" ? "Settled" : "Open" },
            { label: "Phone", value: detailsGroup.phone ?? "—" },
            { label: "Due date", value: detailsGroup.due_date ?? "—" },
            { label: "Total amount", value: formatMoney(detailsGroup.amount, detailsGroup.currency ?? cur) },
            { label: "Paid", value: formatMoney(detailsGroup.paid, detailsGroup.currency ?? cur) },
            { label: "Remaining", value: formatMoney(detailsGroup.remaining, detailsGroup.currency ?? cur) },
            { label: "Since", value: fmtDateTime(detailsGroup.debts[0].created_at) },
          ]}
          wide
        >
          <LedgerDetails
            key={detailsGroup.key}
            bills={detailsGroup.debts.map((d) => ({
              id: d.id,
              label: billLabel(d, billNo),
              note: d.sale_id || d.purchase_id ? d.notes ?? null : null,
              created_at: d.created_at,
              amount: Number(d.amount),
              paid: Number(d.paid_amount ?? 0),
            }))}
            debts={detailsStatement.debts}
            payments={detailsStatement.payments}
            side={detailsGroup.direction === "i_owe" ? "payable" : "receivable"}
            currency={detailsGroup.currency ?? cur}
            onEdit={canManage ? (id) => { const d = detailsGroup.debts.find((x) => x.id === id); if (d) startEdit(d); } : undefined}
            onDelete={canManage ? setConfirmId : undefined}
            onOpenBill={(b) => void openBill(b)}
            locks={locks}
            person={detailsGroup.person_name}
            canCorrect={perms.can("debts", "edit")}
            onChanged={khataChanged}
          />
        </DetailsDialog>
      )}

      <Dialog open={!!phoneFor} onOpenChange={(v) => { if (!v) setPhoneFor(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add a phone number first</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {phoneFor?.person_name} has no phone number yet. Add one to message them on WhatsApp — it is saved for next time.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="ledger-phone">Phone (WhatsApp)</Label>
            <PhoneInput
              id="ledger-phone"
              autoFocus
              value={phoneDraft}
              onChange={(e) => setPhoneDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void savePhoneAndSend(); } }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPhoneFor(null)}>Cancel</Button>
            <Button onClick={() => void savePhoneAndSend()} disabled={savingPhone || !phoneDraft.trim()}>
              <MessageCircle className="size-4 mr-2" /> {savingPhone ? "Saving…" : "Save & open WhatsApp"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!confirmId}
        onOpenChange={(v) => !v && setConfirmId(null)}
        title="Delete this bill from the ledger?"
        description="This action cannot be undone."
        variant="destructive"
        onConfirm={() => { if (confirmId) void remove(confirmId); }}
      />

      <ConfirmDialog
        open={!!confirmPaymentDeleteId}
        onOpenChange={(v) => !v && setConfirmPaymentDeleteId(null)}
        title="Delete payment?"
        description="The debt balance will be recalculated automatically."
        variant="destructive"
        onConfirm={() => { if (confirmPaymentDeleteId) void removePayment(confirmPaymentDeleteId); }}
      />

      <EditLedgerEntryDialog entry={editEntry} onClose={() => setEditEntry(null)} onSave={saveEntryEdit} />

      <PersonLedgerDialog
        open={!!ledgerGroup}
        onClose={() => setLedgerKey(null)}
        name={ledgerGroup?.person_name ?? ""}
        phone={ledgerGroup?.phone ?? null}
        currency={ledgerGroup?.currency ?? currentShop?.currency ?? "PKR"}
        side={ledgerGroup?.direction === "i_owe" ? "payable" : "receivable"}
        debts={ledgerDebts}
        payments={ledgerPayments}
        onRecordPayment={canManage && ledgerGroup ? () => { const g = ledgerGroup; setLedgerKey(null); openPaymentsDialog(g); } : undefined}
        onPrint={ledgerGroup ? () => void printStatements(ledgerDebts.map((d) => d.id)) : undefined}
        onOpenBill={(b) => void openBill(b)}
        locks={locks}
        canCorrect={perms.can("debts", "edit")}
        onChanged={khataChanged}
      />
      <CorrectEntryDialog
        entry={correcting}
        person={selectedGroup?.person_name ?? ""}
        live={!!locks.find((l) => l.party_id === selectedGroup?.party_id)?.live}
        currency={selectedGroup?.currency ?? cur}
        onClose={() => setCorrecting(null)}
        onDone={() => { setCorrecting(null); khataChanged(); }}
      />

      <PurchaseReceiptDialog slip={voucher} onClose={() => setVoucher(null)} />

      <QuickCollectDialog
        open={collectOpen}
        onClose={() => setCollectOpen(false)}
        people={collectPeople}
        initialSide={sideOf(filter)}
        formatMoney={(n) => formatMoney(n, currentShop?.currency)}
        save={saveCollected}
        onOpenReceipt={(id) => void openReceipt(id)}
      />

      <PaymentReceiptDialog
        receipt={receipt}
        shop={currentShop ? {
          name: currentShop.name,
          address: currentShop.address ?? null,
          phone: currentShop.phone ?? null,
          currency: currentShop.currency ?? "PKR",
          receipt_header: currentShop.receipt_header ?? null,
          receipt_footer: currentShop.receipt_footer ?? null,
          logo_url: currentShop.logo_url ?? null,
          options: currentShop.receipt_slips?.payment,
        } : null}
        onClose={() => setReceipt(null)}
      />

      <ImportDebtsDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => void load()}
      />
    </div>
  );
}
