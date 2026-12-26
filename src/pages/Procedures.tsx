import { ProceduresScreen } from "@/components/ProceduresScreen";
import { rpc } from "@/lib/apiClient";
import type { ProceduresApi } from "@/lib/procedures";
import { packageCatalogueApi } from "@/lib/sessionCalls";

/**
 * Procedures (hospital shops). Server-side over RPC with no offline store, the
 * same as every craft screen: a procedure is catalogue config a hospital edits
 * occasionally, not something the front desk needs mid-shift without a line.
 *
 * ⚠️ `rpc()` is VARIADIC — `rpc(action, ...args)`. Passing the arguments as an
 * array sends ONE array where the action expects its first parameter, and
 * `args: unknown[]` means TypeScript will not flag it.
 */
const api: ProceduresApi = {
  list: () => rpc("listProceduresAction"),
  save: (input) => rpc("saveProcedureAction", input),
  setArchived: (id, archived) => rpc("setProcedureArchivedAction", id, archived),
  remove: (id) => rpc("deleteProcedureAction", id),
  productOptions: () => rpc("listProcedureProductOptionsAction"),
  packages: packageCatalogueApi,
};

export default function Procedures() {
  return <ProceduresScreen api={api} />;
}
