import { useEffect, useState } from "react";
import type { ScreenLink } from "@/lib/screen-link";
import type { UnbilledOrderDto } from "@/lib/visits";

/**
 * On the Sales page of a hospital with consultations: the order numbers that
 * have no bill, so a gap in the numbers isn't taken for a missing bill.
 *
 * ⚠️ COPIED verbatim to the desktop.
 */
export function UnbilledOrders({ load, from, to, link: Link, canOpen }: {
  load: (from: string | null, to: string | null) => Promise<UnbilledOrderDto[]>;
  /** Days, yyyy-mm-dd; empty = no limit. */
  from: string;
  to: string;
  link: ScreenLink;
  canOpen: boolean;
}) {
  const [rows, setRows] = useState<UnbilledOrderDto[]>([]);
  useEffect(() => {
    let stale = false;
    load(from ? new Date(`${from}T00:00:00`).toISOString() : null, to ? new Date(`${to}T23:59:59.999`).toISOString() : null).then((r) => { if (!stale) setRows(r); }).catch(() => { if (!stale) setRows([]); });
    return () => { stale = true; };
  }, [load, from, to]);
  if (!rows.length) return null;
  const shown = rows.slice(0, 12);
  return (
    <p className="text-sm text-muted-foreground">
      Doctor&apos;s orders with no bill:{" "}
      {shown.map((r, n) => (
        <span key={r.id}>
          {n > 0 && ", "}
          {canOpen
            ? <Link href={`/visits?visit=${r.id}`} className="font-medium text-foreground hover:underline">{r.number}</Link>
            : <span className="font-medium text-foreground">{r.number}</span>} {r.patient_name}{r.cancelled && " (cancelled)"}
        </span>
      ))}
      {rows.length > shown.length && ` and ${rows.length - shown.length} more`}
    </p>
  );
}
