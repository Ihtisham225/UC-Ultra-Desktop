import { rpc } from "@/lib/apiClient";
import type { KhataRequestDto } from "@/lib/khata-requests";
import { uploadFirst } from "@/lib/uploadFirst";

/** ⚠️ The web has a file of the same name that calls the server actions; it is NOT a copy. */
type Answer = { ok: boolean; error?: string; waiting?: boolean };
export interface KhataApi {
  list: (partyId?: string | null) => Promise<KhataRequestDto[]>;
  answer: (a: { id: string; accept: boolean; reason?: string; account_id?: string | null; method?: string }) => Promise<Answer>;
  cancel: (id: string) => Promise<Answer>;
  correct: (c: { key: string; amount: number; reason: string; account_id?: string | null }) => Promise<Answer>;
}
// What this till wrote goes up first: the entry may still be waiting here.
const write = async (name: string, arg: unknown): Promise<Answer> => { await uploadFirst(); return rpc<Answer>(name, arg); };
export const khataApi: KhataApi = {
  list: (partyId) => rpc<KhataRequestDto[]>("listKhataRequestsAction", partyId ?? null),
  answer: (a) => write("answerKhataRequestAction", a),
  cancel: (id) => write("cancelKhataRequestAction", id),
  correct: (c) => write("correctKhataEntryAction", c),
};

export { useKhataLocks } from "@/lib/khataLocks";
