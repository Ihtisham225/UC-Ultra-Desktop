import { useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { TokensScreen } from "@/components/tokens/TokensScreen";
import { useShop } from "@/contexts/ShopContext";
import { usePageMeta } from "@/hooks/usePageMeta";
import { rpc } from "@/lib/apiClient";
import { clinicFor } from "@/lib/clinic-settings";
import { printRollSlip } from "@/lib/print-receipt";
import type { TokensApi } from "@/lib/tokens";

/**
 * The desk's tokens: the shared screen over RPC. Numbers are issued on the
 * server, so two desks can't give the same one, and this page needs a line.
 * ⚠️ rpc() is variadic: every argument on its own, never as an array.
 */
const base: TokensApi = {
  desk: () => rpc("loadTokenDeskAction"),
  quote: (patientId, doctorId) => rpc("getTokenQuoteAction", patientId, doctorId),
  give: (input) => rpc("giveTokenAction", input),
  // On the server, not the local store: the token is given to them straight after.
  register: (input) => rpc("createPatientAction", input),
  similar: (name, phone) => rpc("findSimilarPatientsAction", name, phone),
  takeFee: (id, accountId) => rpc("takeTokenFeeAction", id, accountId),
  waiveFee: (id) => rpc("waiveTokenFeeAction", id),
  setUrgent: (id, urgent) => rpc("setTokenUrgentAction", id, urgent),
  back: (id) => rpc("tokenBackAction", id),
  cancel: (id) => rpc("cancelTokenAction", id),
  printSlip: printRollSlip,
};

export default function Tokens() {
  usePageMeta({ title: "Tokens — UCU", description: "Give patients a token, take the fee, and see who is waiting.", path: "/tokens" });
  const navigate = useNavigate();
  const { currentShop } = useShop();
  // ⚠️ Through the router: on a HashRouter the query lives in the fragment.
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const portal = clinicFor(currentShop).portal && !!currentShop?.portal_code;
  const nav = useMemo(() => ({ query, setQuery: (q: string) => setParams(new URLSearchParams(q), { replace: true }) }), [query, setParams]);
  const api = useMemo<TokensApi>(() => ({
    ...base,
    openVisit: (id) => navigate(`/visits?visit=${id}`),
    ...(portal ? { patientLogin: (id: string) => rpc("createPatientLoginAction", id) } : {}),
  }), [navigate, portal]);
  return <TokensScreen api={api} nav={nav} />;
}
