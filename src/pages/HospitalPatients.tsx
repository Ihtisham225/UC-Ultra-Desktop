import { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PatientsScreen } from "@/components/PatientsScreen";
import { rpc } from "@/lib/apiClient";
import { personLoginApi } from "@/lib/person-login-api";
import { printRollSlip } from "@/lib/print-receipt";
import { startVisit } from "@/lib/visitCalls";
import type { PatientsApi } from "@/lib/patients-register";

/**
 * A hospital's patient register, served over RPC with no offline store.
 *
 * ⚠️ A lab shop keeps its own offline-first Patients page (pages/Patients.tsx)
 * — PatientsRouter picks between the two. A hospital's register carries the MR
 * number and the cath number, both issued atomically on the server, so this one
 * needs a line; a lab's does not and must not lose its offline entry.
 */
const base: PatientsApi = {
  list: () => rpc("listPatientsAction"),
  create: (input) => rpc("createPatientAction", input),
  update: (id, input) => rpc("updatePatientAction", id, input),
  issueCathNumber: (patientId) => rpc("issueCathNumberAction", patientId),
  removeMany: (ids) => rpc("deletePatientsAction", ids),
  visits: (patientId) => rpc("listPatientLabOrdersAction", patientId),
  doctors: {
    list: () => rpc("listDoctorsAction"),
    save: (input) => rpc("saveDoctorAction", input),
    setArchived: (id, archived) => rpc("setDoctorArchivedAction", id, archived),
    remove: (id) => rpc("deleteDoctorAction", id),
    logins: () => rpc("listDoctorLoginsAction"),
  },
  areas: {
    list: () => rpc("listPatientAreasAction"),
    save: (input) => rpc("savePatientAreaAction", input),
    setArchived: (id, archived) => rpc("setPatientAreaArchivedAction", id, archived),
    remove: (id) => rpc("deletePatientAreaAction", id),
  },
  procedures: () => rpc("listProceduresAction"),
  patientLogin: (id) => rpc("createPatientLoginAction", id),
  personLogin: personLoginApi,
};

export default function HospitalPatients() {
  // ⚠️ Through the router, never by writing the address: this app runs on a
  // HashRouter, where the route and its query both live in the fragment.
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const nav = useMemo(
    () => ({
      query,
      setQuery: (q: string) => setParams(new URLSearchParams(q), { replace: true }),
    }),
    [query, setParams],
  );
  const navigate = useNavigate();
  const api = useMemo<PatientsApi>(() => ({
    ...base,
    openLedger: (id, name) => navigate(`/debts?party=${id}&name=${encodeURIComponent(name)}&role=customer`),
    giveToken: (id, doctor) => navigate(`/tokens?patient=${id}${doctor ? `&doctor=${doctor}` : ""}`),
    consult: { open: (q) => navigate(`/visits?${q}`), start: startVisit, printSlip: printRollSlip },
  }), [navigate]);
  return <PatientsScreen api={api} nav={nav} />;
}
