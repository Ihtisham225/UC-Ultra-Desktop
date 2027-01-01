import { Switch } from "@/components/ui/switch";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLandingParams } from "@/hooks/useLandingParams";
import { useTranslation } from "react-i18next";
import { rpc } from "@/lib/apiClient";
import { useShop } from "@/contexts/ShopContext";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RowActions } from "@/components/RowActions";
import { Plus, Trash2, Wallet, Eye, Edit2, Tags, Archive, ArchiveRestore } from "lucide-react";
import { toast } from "sonner";
import { DetailsDialog } from "@/components/DetailsDialog";
import { useConfirm } from "@/components/ConfirmDialog";
import { Pagination } from "@/components/Pagination";
import { SCROLL_BATCH } from "@/hooks/usePagination";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { format } from "date-fns";
import { AccountPicker } from "@/components/AccountPicker";
import { useDaybookHandoff } from "@/hooks/useDaybookHandoff";
import { useAddNew } from "@/hooks/useAddNew";
import { DateInput } from "@/components/DateInput";
import { startRange } from "@/lib/default-range";
import { presetRange } from "@/lib/analytics-window";
import { DateRangeFilter } from "@/components/DateRangeFilter";
import { fmtDate } from "@/lib/date-format";


interface Category { id: string; name: string; color: string; is_archived?: boolean; in_profit_loss?: boolean; }
interface Expense {
  id: string;
  amount: number;
  paid_to: string | null;
  description: string | null;
  expense_date: string;
  payment_method: string;
  category_id: string | null;
  category?: Category | null;
}

export default function Expenses() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { currentShop } = useShop();
  const formatMoney = useFormatMoney();
  const [categories, setCategories] = useState<Category[]>([]);
  // Managing the list of headings the shop spends under. Seeded on onboarding
  // and by the import, but every trade has its own, so it has to be editable.
  const [catsOpen, setCatsOpen] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [newCatInProfit, setNewCatInProfit] = useState(true);
  const [catEditId, setCatEditId] = useState<string | null>(null);
  const [catEditName, setCatEditName] = useState("");
  const [catBusy, setCatBusy] = useState(false);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  // Infinite scroll: `page` counts the batches of SCROLL_BATCH shown so far.
  const pageSize = SCROLL_BATCH;
  const setPageSize = (_n: number) => { setPage(1); };
  const [filterCat, setFilterCat] = useState<string>("all");
  const [rangeTotals, setRangeTotals] = useState<{
    total: number;
    byCategory: { category_id: string | null; amount: number }[];
  } | null>(null);
  const [from, setFrom] = useState(() => startRange(presetRange("month")).from);
  const [to, setTo] = useState(() => startRange(presetRange("month")).to);
  // Global search lands here with `?day=yyyy-mm-dd`: show that day's expenses.
  useLandingParams(["day"] as const, ({ day }) => {
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) { setFrom(day); setTo(day); setFilterCat("all"); }
  });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [form, setForm] = useState({
    amount: "", paid_to: "", description: "",
    expense_date: format(new Date(), "yyyy-MM-dd"),
    payment_method: "cash" as "cash" | "card" | "mobile" | "other",
    category_id: "",
  });
  const [details, setDetails] = useState<Expense | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirm();

  const startEdit = (e: Expense) => {
    setEditingId(e.id);
    setForm({
      amount: String(e.amount),
      paid_to: e.paid_to ?? "",
      description: e.description ?? "",
      expense_date: e.expense_date,
      payment_method: (e.payment_method as any) ?? "cash",
      category_id: e.category_id ?? "",
    });
    setDetails(null);
    setOpen(true);
  };

  // A Roznamcha line raised as an expense: open the form filled in from it,
  // and point the line at the expense once it is saved.
  const daybook = useDaybookHandoff({
    expense: (e) => {
      resetForm();
      setForm((f) => ({
        ...f,
        amount: e.amount ? String(e.amount) : "",
        paid_to: e.party_name,
        description: [e.description, e.notes].filter(Boolean).join(" — "),
        expense_date: e.date,
      }));
      setOpen(true);
    },
  });

  const resetForm = () => {
    setEditingId(null);
    setForm({
      amount: "", paid_to: "", description: "",
      expense_date: format(new Date(), "yyyy-MM-dd"),
      payment_method: "cash",
      category_id: categories[0]?.id ?? "",
    });
  };

  useAddNew({ expense: () => { resetForm(); setOpen(true); } });

  const cur = currentShop?.currency ?? "USD";

  useEffect(() => { document.title = "UCU"; }, []);

  const loadCategories = useCallback(async () => {
    if (!currentShop) return;
    try {
      const data = await rpc<Category[]>("listExpenseCategoriesAction");
      setCategories(data ?? []);
      setForm((f) => ({ ...f, category_id: f.category_id || (data?.[0]?.id ?? "") }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("common.error"));
    }
  }, [currentShop, t]);

  const load = useCallback(async () => {
    if (!currentShop) return;
    setLoading(true);
    try {
      const { expenses: rows, totalCount: count, totalAmount, byCategory: sums } = await rpc<{
        expenses: Expense[];
        totalCount: number;
        totalAmount?: number;
        byCategory?: { category_id: string | null; amount: number }[];
      }>(
        "listExpensesAction",
        { from, to, categoryId: filterCat, page: 1, pageSize: page * pageSize },
      );
      setExpenses(rows ?? []);
      setTotalCount(count ?? 0);
      // A server without the totals yet: fall back to the page it sent.
      setRangeTotals(
        totalAmount === undefined || !sums
          ? null
          : { total: totalAmount, byCategory: sums },
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("common.error"));
    } finally {
      setLoading(false);
    }
  }, [currentShop, filterCat, from, to, page, pageSize, t]);

  // Reset to page 1 whenever filters change.
  useEffect(() => { setPage(1); }, [filterCat, from, to]);


  useEffect(() => { loadCategories(); }, [loadCategories]);
  useEffect(() => { load(); }, [load]);

  // ⚠️ Totalled by the server over the whole date range and category filter.
  // Summing `expenses` only counted the page on screen, so "Total in range"
  // dropped every expense past the first page.
  const total = useMemo(
    () => rangeTotals?.total ?? expenses.reduce((a, e) => a + Number(e.amount), 0),
    [rangeTotals, expenses],
  );

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    if (rangeTotals) {
      for (const c of rangeTotals.byCategory) map.set(c.category_id ?? "uncategorized", c.amount);
    } else {
      expenses.forEach((e) => {
        const key = e.category_id ?? "uncategorized";
        map.set(key, (map.get(key) ?? 0) + Number(e.amount));
      });
    }
    return Array.from(map.entries()).map(([id, amt]) => ({
      id, amount: amt,
      name: categories.find((c) => c.id === id)?.name ?? t("expenses.uncategorized"),
      color: categories.find((c) => c.id === id)?.color ?? "#64748b",
    })).sort((a, b) => b.amount - a.amount);
  }, [rangeTotals, expenses, categories, t]);

  const save = async () => {
    if (!user || !currentShop) return;
    const amt = parseFloat(form.amount);
    if (!amt || amt <= 0) return toast.error(t("expenses.invalidAmount"));
    setBusy(true);
    const payload = {
      amount: amt,
      paid_to: form.paid_to || null,
      description: form.description || null,
      expense_date: form.expense_date,
      account_id: accountId,
      category_id: form.category_id || null,
    };
    let createdId: string | undefined;
    try {
      const res = editingId
        ? await rpc<{ ok: boolean; error?: string; id?: string }>("updateExpenseAction", editingId, payload)
        : await rpc<{ ok: boolean; error?: string; id?: string }>("createExpenseAction", payload);
      if (!res.ok) return toast.error(res.error || t("common.error"));
      createdId = editingId ? undefined : res.id;
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : t("common.error"));
    } finally {
      setBusy(false);
    }
    toast.success(editingId ? t("expenses.expenseUpdated") : t("expenses.expenseSaved"));
    if (createdId && daybook.entry) await daybook.link(createdId, `Expense${form.paid_to ? ` — ${form.paid_to}` : ""}`);
    setOpen(false);
    resetForm();
    load();
  };

  const remove = async (id: string) => {
    const ok = await confirm({
      title: t("expenses.title"),
      description: t("expenses.deleteConfirm"),
      variant: "destructive",
    });
    if (!ok) return;
    try {
      const res = await rpc<{ ok: boolean; error?: string }>("deleteExpenseAction", id);
      if (!res.ok) return toast.error(res.error || t("common.error"));
    } catch (e) {
      return toast.error(e instanceof Error ? e.message : t("common.error"));
    }
    toast.success(t("common.deleted"));
    load();
  };

  const addCategory = async () => {
    const name = newCat.trim();
    if (!name) return;
    setCatBusy(true);
    try {
      const res = await rpc<{ ok: boolean; error?: string }>("createExpenseCategoryAction", { name, color: "#6366f1", in_profit_loss: newCatInProfit });
      if (!res.ok) return toast.error(res.error ?? "Failed");
      setNewCat("");
      setNewCatInProfit(true);
      await loadCategories();
      toast.success(t("common.saved"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setCatBusy(false);
    }
  };

  const saveCategoryEdit = async () => {
    if (!catEditId) return;
    const name = catEditName.trim();
    if (!name) return;
    setCatBusy(true);
    try {
      const res = await rpc<{ ok: boolean; error?: string }>("updateExpenseCategoryAction", catEditId, { name, color: "#6366f1" });
      if (!res.ok) return toast.error(res.error ?? "Failed");
      setCatEditId(null);
      setCatEditName("");
      await loadCategories();
      await load();
      toast.success(t("common.saved"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setCatBusy(false);
    }
  };

  const setCategoryInProfit = async (c: Category, on: boolean) => {
    // Moves at once and goes back if the save is refused.
    const put = (v: boolean) => setCategories((prev) => prev.map((x) => (x.id === c.id ? { ...x, in_profit_loss: v } : x)));
    put(on);
    const res = await rpc<{ ok: boolean; error?: string }>("setExpenseCategoryInProfitAction", c.id, on)
      .catch(() => ({ ok: false, error: "Couldn't save. Check the connection." }));
    if (!res.ok) { put(!on); toast.error(res.error ?? "Failed"); }
  };

  const toggleCategoryArchived = async (c: Category) => {
    try {
      const res = await rpc<{ ok: boolean; error?: string }>("setExpenseCategoryArchivedAction", c.id, !c.is_archived);
      if (!res.ok) return toast.error(res.error ?? "Failed");
      await loadCategories();
      toast.success(c.is_archived ? "Category restored" : "Category archived");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  const removeCategory = async (c: Category) => {
    const ok = await confirm({
      title: `Delete "${c.name}"?`,
      description: "Only categories nothing is filed under can be removed.",
      variant: "destructive",
    });
    if (!ok) return;
    try {
      const res = await rpc<{ ok: boolean; error?: string }>("deleteExpenseCategoryAction", c.id);
      if (!res.ok) return toast.error(res.error ?? "Failed");
      await loadCategories();
      toast.success(t("common.deleted"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Wallet className="size-6 text-primary" /> {t("expenses.title")}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">{t("expenses.subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
        <Dialog open={catsOpen} onOpenChange={(o) => { setCatsOpen(o); if (!o) { setCatEditId(null); setNewCat(""); } }}>
          <DialogTrigger asChild>
            <Button variant="outline"><Tags className="size-4 mr-2" /> Categories</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Expense categories</DialogTitle></DialogHeader>
            <p className="text-sm text-muted-foreground">
              The headings your spending is filed under. A category that already has
              expenses against it can be renamed or archived (hidden from the form), but not removed.
            </p>
            <div className="flex items-center gap-2 py-1">
              <Input
                value={newCat}
                placeholder="New category name"
                onChange={(e) => setNewCat(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addCategory(); } }}
              />
              <Button onClick={() => void addCategory()} disabled={catBusy || !newCat.trim()}>
                <Plus className="size-4 mr-1" /> Add
              </Button>
            </div>
            <label className="flex items-center gap-2 pb-1 text-sm">
              <Switch checked={newCatInProfit} onCheckedChange={setNewCatInProfit} data-enter-skip />
              Subtract the new category from profit
            </label>
            <div className="flex justify-between gap-2 text-xs text-muted-foreground">
              <span>Category</span><span>Subtract from profit &amp; loss</span>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y rounded-md border">
              {categories.length === 0 ? (
                <p className="p-3 text-sm text-muted-foreground">No categories yet.</p>
              ) : categories.map((c) => (
                <div key={c.id} className="flex items-center gap-2 p-2">
                  {catEditId === c.id ? (
                    <>
                      <Input
                        value={catEditName}
                        onChange={(e) => setCatEditName(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void saveCategoryEdit(); } }}
                        autoFocus
                      />
                      <Button size="sm" onClick={() => void saveCategoryEdit()} disabled={catBusy}>
                        {t("common.save")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setCatEditId(null)}>
                        {t("common.cancel")}
                      </Button>
                    </>
                  ) : (
                    <>
                      <span className={`flex-1 truncate text-sm ${c.is_archived ? "text-muted-foreground" : ""}`}>
                        {c.name}
                        {c.is_archived && <span className="ms-2 text-[10px] uppercase">Archived</span>}
                      </span>
                      <span className="w-7 text-end text-xs text-muted-foreground">{c.in_profit_loss === false ? "No" : "Yes"}</span>
                      <Switch
                        checked={c.in_profit_loss !== false}
                        onCheckedChange={(v) => void setCategoryInProfit(c, v)}
                        aria-label={`Subtract ${c.name} from profit and loss`}
                        data-enter-skip
                      />
                      <Button aria-label="Rename category"
                        size="icon" variant="ghost"
                        onClick={() => { setCatEditId(c.id); setCatEditName(c.name); }}
                      >
                        <Edit2 className="size-4" />
                      </Button>
                      <Button
                        size="icon" variant="ghost"
                        title={c.is_archived ? "Restore" : "Archive"}
                        onClick={() => void toggleCategoryArchived(c)}
                      >
                        {c.is_archived ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}
                      </Button>
                      <Button aria-label="Delete category" size="icon" variant="ghost" onClick={() => void removeCategory(c)}>
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </>
                  )}
                </div>
              ))}
            </div>
          </DialogContent>
        </Dialog>
        <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { resetForm(); daybook.abandon(); } }}>
          <DialogTrigger asChild>
            <Button onClick={resetForm}><Plus className="size-4 mr-2" /> {t("expenses.addNew")}</Button>
          </DialogTrigger>
          <DialogContent data-add-new="expense">
            <DialogHeader><DialogTitle>{editingId ? t("expenses.editExpense") : t("expenses.newExpense")}</DialogTitle></DialogHeader>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-2">
              <div className="space-y-1.5 col-span-1">
                <Label>{t("expenses.amount")}</Label>
                <Input type="number" step="0.01" value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              </div>
              <div className="space-y-1.5 col-span-1">
                <Label>{t("common.date")}</Label>
                <DateInput value={form.expense_date}
                  onChange={(e) => setForm({ ...form, expense_date: e.target.value })} />
              </div>
              <div className="space-y-1.5 col-span-1">
                <Label>{t("expenses.category")}</Label>
                <Select value={form.category_id} onValueChange={(v) => setForm({ ...form, category_id: v })}>
                  <SelectTrigger><SelectValue placeholder={t("expenses.pickCategory")} /></SelectTrigger>
                  <SelectContent>
                    {categories.filter((c) => !c.is_archived || c.id === form.category_id).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 col-span-1">
                <AccountPicker value={accountId} onChange={setAccountId} label="Paid from" />
              </div>
              <div className="space-y-1.5 col-span-2">
                <Label>{t("expenses.paidTo")}</Label>
                <Input value={form.paid_to} onChange={(e) => setForm({ ...form, paid_to: e.target.value })}
                  placeholder={t("expenses.paidToPlaceholder")} />
              </div>
              <div className="space-y-1.5 col-span-2">
                <Label>{t("common.description")}</Label>
                <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}
                  rows={2} />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => { setOpen(false); daybook.abandon(); }}>{t("common.cancel")}</Button>
              <Button onClick={save} disabled={busy}>{busy ? t("common.saving") : t("common.save")}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        </div>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="space-y-1.5">
            <Label>{t("expenses.from")} – {t("expenses.to")}</Label>
            <DateRangeFilter from={from} to={to} onChange={(r) => { setFrom(r.from); setTo(r.to); }} />
          </div>
          <div className="space-y-1.5">
            <Label>{t("expenses.category")}</Label>
            <Select value={filterCat} onValueChange={setFilterCat}>
              <SelectTrigger className="h-8 w-52"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("expenses.allCategories")}</SelectItem>
                {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-5">
          <div className="text-xs uppercase tracking-wider text-muted-foreground">{t("expenses.totalInRange")}</div>
          <div className="text-xl sm:text-3xl font-bold mt-1 tabular-nums break-words leading-tight">{formatMoney(total, cur)}</div>
        </Card>
        <Card className="p-5">
          <div className="text-xs uppercase tracking-wider text-muted-foreground mb-2">{t("expenses.byCategory")}</div>
          {byCategory.length === 0 ? (
            <div className="text-sm text-muted-foreground">{t("common.empty")}</div>
          ) : (
            <div className="space-y-1.5">
              {byCategory.map((b) => (
                <div key={b.id} className="flex justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <span className="size-2.5 rounded-full" style={{ background: b.color }} />
                    {b.name}
                  </span>
                  <span className="tabular-nums font-medium">{formatMoney(b.amount, cur)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("common.date")}</TableHead>
              <TableHead>{t("expenses.category")}</TableHead>
              <TableHead>{t("expenses.paidTo")}</TableHead>
              <TableHead>{t("common.description")}</TableHead>
              <TableHead className="text-end">{t("expenses.amount")}</TableHead>
              <TableHead className="w-12"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && expenses.length === 0 ? (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">{t("common.loading")}</TableCell></TableRow>
            ) : expenses.length === 0 ? (
              <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">{t("expenses.empty")}</TableCell></TableRow>
            ) : (
              expenses.map((e) => {
                const cat = categories.find((c) => c.id === e.category_id);
                return (
                  <TableRow key={e.id}>
                    <TableCell className="tabular-nums">{fmtDate(e.expense_date)}</TableCell>
                    <TableCell>
                      {cat ? (
                        <span className="inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded-full" style={{ background: `${cat.color}22`, color: cat.color }}>
                          <span className="size-1.5 rounded-full" style={{ background: cat.color }} />
                          {cat.name}
                        </span>
                      ) : <span className="text-muted-foreground text-xs">—</span>}
                    </TableCell>
                    <TableCell>{e.paid_to ?? "—"}</TableCell>
                    <TableCell className="max-w-xs truncate text-muted-foreground">{e.description ?? "—"}</TableCell>
                    <TableCell className="text-end tabular-nums font-medium">{formatMoney(Number(e.amount), cur)}</TableCell>
                    <TableCell className="text-end whitespace-nowrap">
                      <RowActions
                        actions={[
                          { label: t("common.details"), icon: Eye, onClick: () => setDetails(e) },
                          { label: t("common.edit"), icon: Edit2, onClick: () => startEdit(e) },
                          { label: t("common.delete"), icon: Trash2, onClick: () => remove(e.id), destructive: true },
                        ]}
                      />
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
        <Pagination
          page={page}
          pageSize={pageSize}
          totalItems={totalCount}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          loading={loading}
        />
      </Card>

      {details && (() => {
        const cat = categories.find((c) => c.id === details.category_id);
        return (
          <DetailsDialog
            open={!!details}
            onClose={() => setDetails(null)}
            title={formatMoney(Number(details.amount), cur)}
            subtitle={fmtDate(details.expense_date)}
            rows={[
              { label: t("expenses.category"), value: cat?.name ?? t("expenses.uncategorized") },
              { label: t("expenses.paidTo"), value: details.paid_to ?? "—" },
              { label: t("common.date"), value: fmtDate(details.expense_date) },
              { label: t("common.description"), value: details.description ?? "—", full: true },
            ]}
            footer={
              <Button variant="outline" onClick={() => startEdit(details)}>
                <Edit2 className="size-4 mr-1" /> {t("common.edit")}
              </Button>
            }
          />
        );
      })()}
      {confirmDialog}
    </div>
  );
}
