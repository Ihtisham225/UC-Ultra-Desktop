import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RowActions } from "@/components/RowActions";
import { Plus, Trash2, Edit2, Archive, ArchiveRestore } from "lucide-react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useConfirm } from "@/components/ConfirmDialog";
import type { RegisterApi, RegisterEntryDto } from "@/lib/patients-register";

/** The error of a failed result. Read loosely: the desktop compiles with
 *  strict off, where TypeScript won't narrow the ok/error union. */
const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

/**
 * A list of names the patient form picks from — doctors, areas. Both registers
 * behave the same, so they share one screen: add at the top, archive instead of
 * delete once patients are filed under a name.
 *
 * ⚠️ COPIED verbatim to the desktop; each app passes its own `api`.
 */
export function NameRegister({
  api,
  noun,
  plural,
  placeholder,
  canEdit,
}: {
  api: RegisterApi;
  /** "doctor" — used in the buttons and confirmations. */
  noun: string;
  plural: string;
  placeholder: string;
  canEdit: boolean;
}) {
  const [items, setItems] = useState<RegisterEntryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<RegisterEntryDto | null>(null);
  const [editName, setEditName] = useState("");
  const [logins, setLogins] = useState<{ id: string; name: string }[]>([]);
  const [login, setLogin] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  const edit = (e: RegisterEntryDto) => {
    setEditing(e);
    setEditName(e.name);
    setLogin(e.user_id ?? null);
    api.logins?.().then(setLogins).catch(() => setLogins([]));
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await api.list());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : `Failed to load ${plural}`);
    }
    setLoading(false);
    // The api object is rebuilt each render by the parent; its calls never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plural]);

  useEffect(() => { load(); }, [load]);

  const add = async () => {
    const name = draft.trim();
    if (!name) return;
    setBusy(true);
    const res = await api.save({ name });
    setBusy(false);
    if (!res.ok) return toast.error(failure(res));
    setDraft("");
    toast.success("Added");
    load();
  };

  const saveEdit = async () => {
    if (!editing) return;
    const name = editName.trim();
    if (!name) return toast.error("Name is required");
    const res = await api.save({ id: editing.id, name, ...(api.logins ? { user_id: login } : {}) });
    if (!res.ok) return toast.error(failure(res));
    setEditing(null);
    load();
  };

  const archive = async (e: RegisterEntryDto) => {
    const res = await api.setArchived(e.id, !e.is_archived);
    if (!res.ok) return toast.error(failure(res));
    load();
  };

  const remove = async (e: RegisterEntryDto) => {
    const ok = await confirm({
      title: `Delete ${noun}`,
      description: `Remove ${e.name} from the register?`,
      variant: "destructive",
    });
    if (!ok) return;
    const res = await api.remove(e.id);
    // The server refuses a name patients are filed under and says to archive it.
    if (!res.ok) return toast.error(failure(res));
    toast.success("Deleted");
    load();
  };

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex gap-2">
          <Input
            value={draft}
            placeholder={placeholder}
            aria-label={`New ${noun}`}
            onChange={(ev) => setDraft(ev.target.value)}
            onKeyDown={(ev) => { if (ev.key === "Enter") { ev.preventDefault(); add(); } }}
          />
          <Button onClick={add} disabled={busy || !draft.trim()} className="bg-gradient-primary hover:opacity-90 text-primary-foreground shrink-0">
            <Plus className="size-4 mr-2" /> Add
          </Button>
        </div>
      )}

      <Card className="shadow-card overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-muted-foreground">Loading…</div>
        ) : items.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">No {plural} yet.</div>
        ) : (
          <ul className="divide-y">
            {items.map((e) => (
              <li key={e.id} className="px-4 py-2.5 flex items-center justify-between gap-2 even:bg-muted/25 hover:bg-muted/50">
                <div className="min-w-0">
                  <div className="font-medium flex items-center gap-2">
                    <span className="truncate">{e.name}</span>
                    {e.is_archived && <Badge variant="secondary" className="shrink-0">Archived</Badge>}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {e.patient_count === 0 ? "No patients" : `${e.patient_count} patient(s)`}
                    {e.user_name && ` · signs in as ${e.user_name}`}
                  </div>
                </div>
                {canEdit && (
                  <RowActions
                    actions={[
                      { label: "Edit", icon: Edit2, onClick: () => edit(e) },
                      {
                        label: e.is_archived ? "Restore" : "Archive",
                        icon: e.is_archived ? ArchiveRestore : Archive,
                        onClick: () => archive(e),
                      },
                      { label: "Delete", icon: Trash2, onClick: () => remove(e), destructive: true },
                    ]}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {editing && (
        <Card className="p-4 space-y-3 shadow-card">
          <div className="text-sm font-semibold">Edit {noun}</div>
          <Input
            value={editName}
            autoFocus
            onChange={(ev) => setEditName(ev.target.value)}
            onKeyDown={(ev) => { if (ev.key === "Enter") { ev.preventDefault(); saveEdit(); } }}
          />
          {api.logins && (
            <div className="space-y-1.5">
              <Label>Signs in as</Label>
              <Select value={login ?? "none"} onValueChange={(v) => setLogin(v === "none" ? null : v)}>
                <SelectTrigger aria-label="Signs in as"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No login</SelectItem>
                  {[...logins, ...(login && !logins.some((l) => l.id === login) ? [{ id: login, name: editing.user_name ?? "Staff" }] : [])].map((l) => (
                    <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Consultations then opens on this doctor&apos;s own waiting patients. Add the login under Staff, with a role that has Consultations ticked.
              </p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={saveEdit} className="bg-gradient-primary hover:opacity-90 text-primary-foreground">Save</Button>
          </div>
        </Card>
      )}
      {dialog}
    </div>
  );
}
