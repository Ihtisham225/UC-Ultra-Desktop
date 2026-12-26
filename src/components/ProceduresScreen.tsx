import { useCallback, useEffect, useMemo, useState } from "react";
import { useShop } from "@/contexts/ShopContext";
import { servicesFor } from "@/lib/hospital-services";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { RowActions } from "@/components/RowActions";
import { SearchSelect } from "@/components/SearchSelect";
import { Plus, Trash2, Edit2, Archive, ArchiveRestore, Search, Stethoscope } from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "@/components/ConfirmDialog";
import { useAddNew } from "@/hooks/useAddNew";
import { formatMoney } from "@/lib/format";
import { isHospital } from "@/lib/hospital";
import { PackageCatalogue } from "@/components/packages/PackageCatalogue";

import type { ProcedureDto, ProceduresApi } from "@/lib/procedures";

/** The error of a failed result. Read loosely: the desktop compiles with
 *  strict off, where TypeScript won't narrow the ok/error union. */
const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

interface BundleLine { product_id: string; quantity: string }
interface Draft { id?: string; name: string; cost: string; lines: BundleLine[] }

const emptyDraft = (): Draft => ({ name: "", cost: "", lines: [] });

/**
 * What the hospital does, at one all-in price — an angiography, a stenting.
 *
 * The items listed under a procedure are what one run of it consumes. They
 * come off stock when the discharge is raised but are billed at zero, because
 * the procedure's own price already covers them.
 *
 * ⚠️ COPIED verbatim to the desktop; each app passes its own `api`.
 */
export function ProceduresScreen({ api }: { api: ProceduresApi }) {
  const { currentShop, role } = useShop();
  /** Billed at the till as well as on a discharge. */
  const atTill = !!servicesFor(currentShop)?.walk_in_procedures;
  const [items, setItems] = useState<ProcedureDto[]>([]);
  const [products, setProducts] = useState<{ id: string; name: string; sku: string | null; unit: string | null }[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const { confirm, dialog } = useConfirm();

  const canEdit = role === "owner" || role === "manager";
  const currency = currentShop?.currency ?? "PKR";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await api.list());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load procedures");
    }
    setLoading(false);
  }, [api]);

  useEffect(() => { load(); }, [load]);

  // Fetched once: the bundle editor needs the whole catalogue to pick from.
  useEffect(() => {
    api.productOptions().then(setProducts).catch(() => setProducts([]));
  }, [api]);

  const productOptions = useMemo(
    () => products.map((p) => ({ id: p.id, label: p.sku ? `${p.name} · ${p.sku}` : p.name })),
    [products],
  );
  const productName = useCallback(
    (id: string) => products.find((p) => p.id === id)?.name ?? "—",
    [products],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((p) => p.name.toLowerCase().includes(q));
  }, [items, search]);

  const open = (p?: ProcedureDto) =>
    setDraft(
      p
        ? {
            id: p.id,
            name: p.name,
            cost: String(p.cost),
            lines: p.products.map((pp) => ({ product_id: pp.product_id, quantity: String(pp.quantity) })),
          }
        : emptyDraft(),
    );

  useAddNew({ procedure: canEdit && (() => open()) });

  const save = async () => {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) return toast.error("Name the procedure");
    const cost = parseFloat(draft.cost);
    if (!(cost >= 0)) return toast.error("Enter the procedure's price");

    const lines = draft.lines.filter((l) => l.product_id);
    if (lines.some((l) => !(parseFloat(l.quantity) > 0))) {
      return toast.error("Every item in the bundle needs a quantity more than 0");
    }

    setSaving(true);
    try {
      const res = await api.save({
        id: draft.id,
        name,
        cost,
        products: lines.map((l) => ({ product_id: l.product_id, quantity: parseFloat(l.quantity) })),
      });
      if (!res.ok) return toast.error(failure(res));
      toast.success("Saved");
      setDraft(null);
      load();
    } finally {
      setSaving(false);
    }
  };

  const archive = async (p: ProcedureDto) => {
    const res = await api.setArchived(p.id, !p.is_archived);
    if (!res.ok) return toast.error(failure(res));
    load();
  };

  const remove = async (p: ProcedureDto) => {
    const ok = await confirm({
      title: "Delete procedure",
      description: `Remove ${p.name}? Bills already raised keep their own copy of the name and price.`,
      variant: "destructive",
    });
    if (!ok) return;
    const res = await api.remove(p.id);
    // Refused once it has been billed — the message says to archive instead.
    if (!res.ok) return toast.error(failure(res));
    toast.success("Deleted");
    load();
  };

  if (!isHospital(currentShop)) {
    return (
      <div className="p-12 text-center text-muted-foreground">
        Procedures are for hospital stores. Change the business type in Settings → Shop.
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Stethoscope className="size-7 text-primary" /> Procedures
          </h1>
          <p className="text-muted-foreground mt-1">
            {items.length} procedure(s) — each at one all-in price, with what it uses.
          </p>
        </div>
        {canEdit && (
          <Button onClick={() => open()} className="bg-gradient-primary hover:opacity-90 text-primary-foreground">
            <Plus className="size-4 mr-2" /> Add procedure
          </Button>
        )}
      </header>

      <div className="relative">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
        <Input
          placeholder="Search procedures"
          aria-label="Search procedures"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="ps-9"
        />
      </div>

      <Card className="shadow-card overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-muted-foreground">Loading…</div>
        ) : items.length === 0 ? (
          <div className="p-16 text-center">
            <Stethoscope className="size-12 mx-auto text-muted-foreground/40 mb-3" />
            <p className="text-muted-foreground">No procedures yet.</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center text-muted-foreground text-sm">No procedure matches “{search}”.</div>
        ) : (
          <ul className="divide-y">
            {filtered.map((p) => (
              <li key={p.id} className="px-4 py-3 flex items-start justify-between gap-3 even:bg-muted/25 hover:bg-muted/50">
                <div className="min-w-0">
                  <div className="font-medium flex items-center gap-2">
                    <span className="truncate">{p.name}</span>
                    {p.is_archived && <Badge variant="secondary" className="shrink-0">Archived</Badge>}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {formatMoney(p.cost, currency)}
                    {p.products.length > 0 && ` · includes ${p.products.length} item(s)`}
                  </div>
                  {p.products.length > 0 && (
                    <div className="text-xs text-muted-foreground mt-1 truncate">
                      {p.products.map((pp) => `${pp.product_name} × ${pp.quantity}`).join(", ")}
                    </div>
                  )}
                </div>
                {canEdit && (
                  <RowActions
                    actions={[
                      { label: "Edit", icon: Edit2, onClick: () => open(p) },
                      {
                        label: p.is_archived ? "Restore" : "Archive",
                        icon: p.is_archived ? ArchiveRestore : Archive,
                        onClick: () => archive(p),
                      },
                      { label: "Delete", icon: Trash2, onClick: () => remove(p), destructive: true },
                    ]}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {atTill && !loading && <PackageCatalogue api={api.packages} procedures={items} currency={currency} canEdit={canEdit} />}

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent data-add-new="procedure" className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit procedure" : "New procedure"}</DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-[1fr_200px] gap-3">
                <div className="space-y-1.5">
                  <Label>Name *</Label>
                  <Input
                    value={draft.name}
                    autoFocus
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    placeholder="e.g. Coronary angiography"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>All-in price *</Label>
                  <Input
                    value={draft.cost}
                    inputMode="decimal"
                    onChange={(e) => setDraft({ ...draft, cost: e.target.value })}
                    placeholder="0"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>What it uses</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setDraft({ ...draft, lines: [...draft.lines, { product_id: "", quantity: "1" }] })}
                  >
                    <Plus className="size-4 mr-1" /> Add item
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {atTill
                    ? "For one run, in the item's stock unit. A part-used vial is easiest when stock is counted in units. These come off stock when it is billed at the till or discharged; the price above already covers them."
                    : "These come off stock when the discharge is raised, and are billed at zero — the price above already covers them."}
                </p>
                {draft.lines.length === 0 ? (
                  <div className="text-sm text-muted-foreground border rounded-lg p-4 text-center">
                    Nothing listed. Add the consumables a single run gets through.
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {draft.lines.map((l, i) => (
                      <li key={i} className="grid grid-cols-[1fr_110px_auto] gap-2 items-center">
                        <SearchSelect
                          value={l.product_id || null}
                          onChange={(id) => {
                            const lines = [...draft.lines];
                            lines[i] = { ...lines[i], product_id: id ?? "" };
                            setDraft({ ...draft, lines });
                          }}
                          options={productOptions}
                          noneLabel="Pick a product"
                          searchPlaceholder="Search products"
                        />
                        <Input
                          value={l.quantity}
                          inputMode="decimal"
                          aria-label={`Quantity of ${productName(l.product_id)}`}
                          onChange={(e) => {
                            const lines = [...draft.lines];
                            lines[i] = { ...lines[i], quantity: e.target.value };
                            setDraft({ ...draft, lines });
                          }}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Remove item"
                          onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, j) => j !== i) })}
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>Cancel</Button>
            <Button onClick={save} disabled={saving} className="bg-gradient-primary hover:opacity-90 text-primary-foreground">
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {dialog}
    </div>
  );
}
