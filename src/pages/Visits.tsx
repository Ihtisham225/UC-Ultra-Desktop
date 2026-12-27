import { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { VisitsScreen } from "@/components/visits/VisitsScreen";
import { usePageMeta } from "@/hooks/usePageMeta";
import { rpc } from "@/lib/apiClient";
import { printDocumentA4 } from "@/lib/printA4";
import { printRollSlip } from "@/lib/print-receipt";
import { sessionsApi } from "@/lib/sessionCalls";
import { startVisit } from "@/lib/visitCalls";
import type { VisitsApi } from "@/lib/visits";

/**
 * Consultations (hospitals that switched them on): the shared screen over RPC.
 * A patient's history lives on the server only, so this page needs a line.
 * ⚠️ rpc() is variadic: every argument on its own, never as an array.
 */
const base: VisitsApi = {
  list: (filter) => rpc("listVisitsAction", filter),
  start: startVisit,
  get: (id) => rpc("getVisitAction", id),
  save: (input) => rpc("saveVisitAction", input),
  setStatus: (id, status) => rpc("setVisitStatusAction", id, status),
  queue: () => rpc("listQueueAction"),
  call: (id) => rpc("callVisitAction", id),
  finish: (id, seen) => rpc("finishVisitAction", id, seen),
  sendForTests: (id) => rpc("sendForTestsAction", id),
  notHere: (id) => rpc("notHereAction", id),
  record: (patientId) => rpc("getPatientRecordAction", patientId),
  formData: () => rpc("getVisitFormAction"),
  printA4: (html) => printDocumentA4(html, "prescription"),
  printSlip: printRollSlip,
  sessions: sessionsApi,
};

export default function Visits() {
  usePageMeta({ title: "Consultations — UCU", description: "Patients' visits, history and prescriptions.", path: "/visits" });
  const navigate = useNavigate();
  // ⚠️ Through the router: on a HashRouter the query lives in the fragment.
  const [params] = useSearchParams();
  const query = params.toString();
  const nav = useMemo(() => ({
    query,
    // Pushed, not replaced: Back from a patient returns to the day's list.
    setQuery: (q: string) => navigate(q ? `/visits?${q}` : "/visits"),
  }), [query, navigate]);
  const api = useMemo<VisitsApi>(() => ({ ...base, openTill: (n) => navigate(`/pos?order=${encodeURIComponent(n)}`), admit: (p, v) => navigate(`/admissions?admit=${p}&visit=${v}`) }), [navigate]);
  return <VisitsScreen api={api} nav={nav} />;
}
