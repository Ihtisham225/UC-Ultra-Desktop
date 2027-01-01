import { rpc } from "@/lib/apiClient";
import type { KhataRequestDto, PersonAsking } from "@/lib/khata-requests";
import type { RemindEvery, ReminderState } from "@/lib/own-khata";
import { uploadFirst } from "@/lib/uploadFirst";

/** ⚠️ The web has a file of the same name that calls the server actions; it is NOT a copy. */
type Answer = { ok: boolean; error?: string; waiting?: boolean };
export interface KhataApi {
  list: (partyId?: string | null) => Promise<KhataRequestDto[]>;
  answer: (a: { id: string; accept: boolean; reason?: string; account_id?: string | null; method?: string }) => Promise<Answer>;
  cancel: (id: string) => Promise<Answer>;
  correct: (c: { key: string; amount: number; reason: string; account_id?: string | null }) => Promise<Answer>;
  /** Null = they can't be reminded in the app. */
  reminder: (partyId: string) => Promise<ReminderState | null>;
  remind: (partyId: string) => Promise<Answer>;
  planReminder: (partyId: string, every: RemindEvery | null, from: string) => Promise<Answer>;
  /** People who want to see their ledger in the app, and wait for the store to say it is them. */
  asking: () => Promise<PersonAsking[]>;
  answerAsking: (id: string, yes: boolean) => Promise<Answer>;
}
// What this till wrote goes up first: the entry may still be waiting here.
const write = async (name: string, ...args: unknown[]): Promise<Answer> => { await uploadFirst(); return rpc<Answer>(name, ...args); };
export const khataApi: KhataApi = {
  list: (partyId) => rpc<KhataRequestDto[]>("listKhataRequestsAction", partyId ?? null),
  answer: (a) => write("answerKhataRequestAction", a),
  cancel: (id) => write("cancelKhataRequestAction", id),
  correct: (c) => write("correctKhataEntryAction", c),
  reminder: (partyId) => rpc<ReminderState | null>("getKhataReminderAction", partyId),
  // A payment still waiting here must come off what they are told they owe.
  remind: (partyId) => write("sendKhataReminderAction", partyId),
  planReminder: (partyId, every, from) => write("planKhataReminderAction", partyId, every, from),
  asking: () => rpc<PersonAsking[]>("listPeopleAskingAction"),
  answerAsking: (id, yes) => rpc<Answer>("answerPersonAskingAction", id, yes),
};

export { useKhataLocks } from "@/lib/khataLocks";
