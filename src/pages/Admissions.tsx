import { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AdmissionsScreen } from "@/components/admissions/AdmissionsScreen";
import { usePageMeta } from "@/hooks/usePageMeta";
import type { AdmissionsApi } from "@/lib/admissions";
import { rpc } from "@/lib/apiClient";
import { withinDeadline } from "@/lib/connectivity";
import { printDocumentA4 } from "@/lib/printA4";
import { pushNow } from "@/lib/syncEngine";

/**
 * Patients in the hospital now, over RPC: beds and stock are shared, so this
 * page needs a line. ⚠️ rpc() is variadic: every argument on its own.
 */
const api: AdmissionsApi = {
  list: (input) => rpc("listAdmissionsAction", input),
  get: (id) => rpc("getAdmissionAction", id),
  formData: (patientId) => rpc("getAdmissionFormAction", patientId),
  products: () => rpc("listStayProductsAction"),
  admit: async (input) => {
    // A patient just added at this till may still be waiting to go up.
    await withinDeadline(pushNow(), 8_000).catch(() => undefined);
    return rpc("admitPatientAction", input);
  },
  update: (id, input) => rpc("updateAdmissionAction", id, input),
  addNote: (id, text, vitals) => rpc("addAdmissionNoteAction", id, text, vitals),
  removeNote: (id) => rpc("deleteAdmissionNoteAction", id),
  addItem: (id, input) => rpc("addAdmissionItemAction", id, input),
  removeItem: (id) => rpc("removeAdmissionItemAction", id),
  cancel: (id) => rpc("cancelAdmissionAction", id),
  discharges: {
    formData: (of) => rpc("loadDischargeFormDataAction", of),
    save: (input) => rpc("saveDischargeAction", input),
  },
  printA4: (html) => printDocumentA4(html, "admission"),
};

export default function Admissions() {
  usePageMeta({ title: "Admissions — UCU", description: "Patients in the hospital, from the day they came in.", path: "/admissions" });
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const query = params.toString();
  const nav = useMemo(() => ({ query, setQuery: (q: string) => navigate(q ? `/admissions?${q}` : "/admissions") }), [query, navigate]);
  return <AdmissionsScreen api={api} nav={nav} />;
}
