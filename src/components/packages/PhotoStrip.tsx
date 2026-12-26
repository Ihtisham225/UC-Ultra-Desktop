import { useRef, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtDate } from "@/lib/date-format";
import { compressImage } from "@/lib/image-compress";
import type { PatientPhotoDto, PhotoLabel, PhotosApi } from "@/lib/packages";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const LABEL: Record<PhotoLabel, string> = { before: "Before", after: "After" };

/** Whoever does the procedure or sees the consultation; never the counter. Matches lib/patient-photos. */
export function usePhotoAccess() {
  const { hasPerm, role } = useShop();
  const can = (action: string) => hasPerm("procedures", action) || hasPerm("consultations", action);
  return { see: can("view"), add: can("create") || can("edit"), remove: role === "owner" || role === "manager" };
}

/**
 * Before and after photos of one session or visit: small pictures, opened large,
 * and buttons to take more. ⚠️ COPIED verbatim to the desktop.
 */
export function PhotoStrip({ api, on, recordId, photos, onChanged }: {
  api: PhotosApi; on: PatientPhotoDto["on"]; recordId: string; photos: PatientPhotoDto[]; onChanged: () => void;
}) {
  const access = usePhotoAccess();
  const { confirm, dialog } = useConfirm();
  const input = useRef<HTMLInputElement>(null);
  const label = useRef<PhotoLabel>("before");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<PatientPhotoDto | null>(null);
  const mine = photos.filter((p) => p.on === on && p.record_id === recordId);
  if (!access.see) return null;

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) {
        const res = await api.upload(on, recordId, label.current, await compressImage(f, { maxSide: 1600, quality: 0.8 }));
        if (!res.ok) { toast.error(failure(res)); break; }
      }
      onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add the photo.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  const remove = async (p: PatientPhotoDto) => {
    if (!(await confirm({ title: "Remove this photo?", description: "It comes off the patient's record.", confirmLabel: "Remove", variant: "destructive" }))) return;
    const res = await api.remove(p.id);
    if (!res.ok) return void toast.error(failure(res));
    setOpen(null);
    onChanged();
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {mine.map((p) => (
        <button key={p.id} type="button" className="relative overflow-hidden rounded-md border" onClick={() => setOpen(p)} aria-label={`Open the ${p.label ?? ""} photo`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.url} alt="" className="size-14 object-cover" />
          {p.label && <span className="absolute inset-x-0 bottom-0 bg-black/60 text-center text-[10px] text-white">{LABEL[p.label]}</span>}
        </button>
      ))}
      {access.add && (
        <>
          <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void add(e.target.files)} />
          {busy ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : (["before", "after"] as const).map((l) => (
            <Button key={l} type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => { label.current = l; input.current?.click(); }}>
              <Camera className="me-1 size-3.5" /> {LABEL[l]}
            </Button>
          ))}
        </>
      )}
      <Dialog open={!!open} onOpenChange={(o) => { if (!o) setOpen(null); }}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader><DialogTitle>{open?.label ? LABEL[open.label] : "Photo"}, {open ? fmtDate(open.created_at) : ""}</DialogTitle></DialogHeader>
          {open && (
            <div className="space-y-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={open.url} alt="" className="mx-auto max-h-[70vh] rounded-md object-contain" />
              {access.remove && <Button variant="outline" size="sm" onClick={() => void remove(open)}><Trash2 className="me-2 size-4 text-destructive" /> Remove</Button>}
            </div>
          )}
        </DialogContent>
      </Dialog>
      {dialog}
    </div>
  );
}
