import { DischargesScreen } from "@/components/DischargesScreen";
import { rpc } from "@/lib/apiClient";
import type { DischargesApi } from "@/lib/discharges";
import { printDocumentA4 } from "@/lib/printA4";

/**
 * The hospital's case sheets, served over RPC with no offline store.
 *
 * ⚠️ The case sheet prints through `printDocumentA4` — the main process renders
 * it to an A4 PDF and opens the viewer. The web's off-screen iframe is wrong
 * here: a renderer's own print lays the page out on the chosen printer's
 * default paper, so on a till with an 80mm receipt printer an A4 sheet came out
 * 80mm wide.
 */
const api: DischargesApi = {
  list: (page, pageSize, filters) => rpc("listDischargesAction", page, pageSize, filters),
  formData: (of) => rpc("loadDischargeFormDataAction", of),
  save: (input) => rpc("saveDischargeAction", input),
  remove: (id) => rpc("deleteDischargeAction", id),
  print: (html, name) => printDocumentA4(html, name),
};

export default function Discharges() {
  return <DischargesScreen api={api} />;
}
