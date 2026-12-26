import { useCallback, useEffect, useState } from "react";
import { Archive, ArchiveRestore, Edit2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "@/components/ConfirmDialog";
import { RowActions } from "@/components/RowActions";
import { SearchSelect } from "@/components/SearchSelect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMoney } from "@/lib/format";
import type { PackageCatalogueApi, SessionPackageDto } from "@/lib/packages";
import type { ProcedureDto } from "@/lib/procedures";

/** The error of a failed result. Read loosely: the desktop compiles with strict off. */
const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

interface Draft { id: string | null; procedure_id: string; name: string; sessions: string; price: string }

/**
 * Packages the hospital sells: a number of sessions of one procedure at one
 * price. Under the procedures. ⚠️ COPIED verbatim to the desktop.
 */
export function PackageCatalogue({ api, procedures, currency, canEdit }: {
  api: PackageCatalogueApi; procedures: ProcedureDto[]; currency: string; canEdit: boolean;
}) {
  const [rows, setRows] = useState<SessionPackageDto[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const { confirm, dialog } = useConfirm();

  const load = useCallback(async () => {
    try { setRows(await api.list()); } catch (e) { setRows([]); toast.error(e instanceof Error ? e.message : "Could not load the packages"); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);

  const save = async () => {
    if (!draft || busy) return;
    if (!draft.procedure_id) return toast.error("Choose the procedure");
    const sessions = Number(draft.sessions), price = Number(draft.price);
    if (!Number.isInteger(sessions) || sessions < 1) return toast.error("Enter how many sessions it has");
    if (!draft.price.trim() || !(price >= 0)) return toast.error("Enter the price of the whole package");
    const procedure = procedures.find((p) => p.id === draft.procedure_id);
    setBusy(true);
    try {
      const res = await api.save({ id: draft.id, procedure_id: draft.procedure_id, name: draft.name.trim() || `${procedure?.name ?? "Procedure"} package`, sessions, price });
      if (!res.ok) return void toast.error(failure(res));
      toast.success("Saved. It is at the till, under Procedures.");
      setDraft(null);
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save."); } finally { setBusy(false); }
  };
  const run = async (work: Promise<{ ok: boolean }>) => {
    const res = await work;
    if (!res.ok) return void toast.error(failure(res));
    void load();
  };
  const remove = async (p: SessionPackageDto) => {
    if (await confirm({ title: `Delete ${p.name}?`, description: "One that was already sold can only be archived.", variant: "destructive", confirmLabel: "Delete" })) await run(api.remove(p.id));
  };

  const single = procedures.find((p) => p.id === draft?.procedure_id)?.cost ?? 0;
  const saving = draft ? single * (Number(draft.sessions) || 0) - (Number(draft.price) || 0) : 0;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Session packages</h2>
          <p className="text-sm text-muted-foreground">Several sessions paid for once, like 6 of PRP. Each one done is counted off for the patient.</p>
        </div>
        {canEdit && (
          <Button variant="outline" disabled={!procedures.some((p) => !p.is_archived)} onClick={() => setDraft({ id: null, procedure_id: "", name: "", sessions: "6", price: "" })}>
            <Plus className="me-2 size-4" /> Add package
          </Button>
        )}
      </div>
      <Card className="overflow-hidden shadow-card">
        {rows === null ? <div className="p-8 text-center text-muted-foreground">Loading…</div> : rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-muted-foreground">No packages yet.</div>
        ) : (
          <ul className="divide-y">
            {rows.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-medium"><span className="truncate">{p.name}</span>{p.is_archived && <Badge variant="secondary">Archived</Badge>}</div>
                  <div className="text-sm text-muted-foreground">
                    {p.sessions} session{p.sessions === 1 ? "" : "s"} of {p.procedure_name} · {formatMoney(p.price, currency)} · {formatMoney(p.price / p.sessions, currency)} each
                  </div>
                </div>
                {canEdit && <RowActions actions={[
                  { label: "Edit", icon: Edit2, onClick: () => setDraft({ id: p.id, procedure_id: p.procedure_id, name: p.name, sessions: String(p.sessions), price: String(p.price) }) },
                  { label: p.is_archived ? "Restore" : "Archive", icon: p.is_archived ? ArchiveRestore : Archive, onClick: () => void run(api.setArchived(p.id, !p.is_archived)) },
                  { label: "Delete", icon: Trash2, onClick: () => void remove(p), destructive: true },
                ]} />}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Dialog open={!!draft} onOpenChange={(o) => { if (!o) setDraft(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit package" : "New package"}</DialogTitle>
            <DialogDescription>Packages already sold keep the sessions and price they were sold with.</DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Procedure</Label>
                <SearchSelect value={draft.procedure_id || null} onChange={(id) => setDraft({ ...draft, procedure_id: id ?? "" })}
                  options={procedures.filter((p) => !p.is_archived || p.id === draft.procedure_id).map((p) => ({ id: p.id, label: p.name }))}
                  noneLabel="Choose a procedure" searchPlaceholder="Search procedures" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="package-name">Name</Label>
                <Input id="package-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  placeholder={`${procedures.find((p) => p.id === draft.procedure_id)?.name ?? "PRP"} package`} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label htmlFor="package-sessions">Sessions</Label>
                  <Input id="package-sessions" inputMode="numeric" value={draft.sessions} onChange={(e) => setDraft({ ...draft, sessions: e.target.value })} /></div>
                <div className="space-y-1.5"><Label htmlFor="package-price">Price for all</Label>
                  <Input id="package-price" inputMode="decimal" value={draft.price} placeholder="0" onChange={(e) => setDraft({ ...draft, price: e.target.value })} /></div>
              </div>
              {single > 0 && saving > 0 && Number(draft.price) > 0 && (
                <p className="text-xs text-muted-foreground">One at a time these would come to {formatMoney(single * Number(draft.sessions), currency)}, so the patient saves {formatMoney(saving, currency)}.</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>Cancel</Button>
            <Button onClick={() => void save()} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {dialog}
    </section>
  );
}
