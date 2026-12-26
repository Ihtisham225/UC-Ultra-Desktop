import { useNavigate } from "react-router-dom";
import { SessionsScreen } from "@/components/packages/SessionsScreen";
import { usePageMeta } from "@/hooks/usePageMeta";
import { sessionsApi } from "@/lib/sessionCalls";

/** Session packages patients have paid for. The shared screen over RPC. */
export default function Sessions() {
  usePageMeta({ title: "Sessions — UCU", description: "Packages patients have paid for, and the sessions still to do.", path: "/sessions" });
  const navigate = useNavigate();
  return <SessionsScreen api={sessionsApi} openPatient={(id) => navigate(`/visits?patient=${id}`)} />;
}
