import { HospitalReportsScreen } from "@/components/HospitalReportsScreen";
import { rpc } from "@/lib/apiClient";
import type { HospitalReportsApi } from "@/lib/hospital-reports";
import { moreReportsApi } from "@/lib/moreReportsApi";
import { printCurrentPageA4 } from "@/lib/printA4";

/**
 * A hospital's reports, served over RPC with no offline store — the case
 * register lives on the server by design.
 *
 * ⚠️ Printing goes through `printCurrentPageA4` (the main process renders an A4
 * PDF and opens the viewer), never the renderer's own `window.print()`, which
 * lays the page out on the chosen printer's default paper.
 */
const api: HospitalReportsApi = {
  reports: (from, to, fromISO, toISO) => rpc("hospitalReportsAction", from, to, fromISO, toISO),
  // One of the entry-by-entry lists. `load…` for the same reason as below.
  records: (kind, range) => rpc("loadHospitalRecordsAction", kind, range),
  // ⚠️ `get…` on purpose: the till's READ_ONLY pattern must not treat this as a
  // write and kick off a sync.
  firstDay: () => rpc("getFirstRecordDayAction"),
  more: moreReportsApi,
  print: (filename) => printCurrentPageA4(filename),
};

export default function HospitalReports() {
  return <HospitalReportsScreen api={api} />;
}
