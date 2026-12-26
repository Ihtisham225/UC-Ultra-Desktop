import { useCallback, useEffect, useState } from "react";
import type { PatientPackageDto, PatientPhotoDto, SessionsApi } from "@/lib/packages";
import { PackageCard } from "./PackageCard";
import { usePhotoAccess } from "./PhotoStrip";

/** One patient's packages and photos, loaded together. */
export function usePatientPackages(api: SessionsApi | undefined, patientId: string | null | undefined) {
  const [packs, setPacks] = useState<PatientPackageDto[]>([]);
  const [photos, setPhotos] = useState<PatientPhotoDto[]>([]);
  const { see } = usePhotoAccess();
  const load = useCallback(async () => {
    if (!api || !patientId) { setPacks([]); setPhotos([]); return; }
    // Beside a bill or a visit, never the reason it can't open.
    const [p, f] = await Promise.all([
      api.list({ patient_id: patientId, filter: "all" }).catch(() => []),
      see ? api.photos.list(patientId).catch(() => []) : [],
    ]);
    setPacks(p); setPhotos(f);
  }, [api, patientId, see]);
  useEffect(() => { void load(); }, [load]);
  return { packs, photos, reload: load };
}

/** The list itself, for the doctor's page and the till. ⚠️ COPIED verbatim to the desktop. */
export function PatientPackages({ api, packs, photos, visitId, onChanged }: {
  api: SessionsApi; packs: PatientPackageDto[]; photos?: PatientPhotoDto[]; visitId?: string | null; onChanged: () => void;
}) {
  if (!packs.length) return <p className="p-6 text-center text-sm text-muted-foreground">No packages. They are sold at the till.</p>;
  return (
    <div className="divide-y">
      {packs.map((p) => <PackageCard key={p.id} api={api} pack={p} photos={photos} visitId={visitId} onChanged={onChanged} />)}
    </div>
  );
}
