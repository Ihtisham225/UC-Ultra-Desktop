import { rpc } from "@/lib/apiClient";
import type { PersonLoginApi, PersonLoginState } from "@/lib/people-login";
import { uploadFirst } from "@/lib/uploadFirst";

/**
 * ⚠️ The web has a file of the same name that calls the server actions; it is NOT a copy.
 *
 * Logins live on the server, so this needs a connection. Someone just added
 * (or a number just corrected) on this till may still be waiting to upload.
 */
export const personLoginApi: PersonLoginApi = {
  state: async (kind, id) => {
    await uploadFirst();
    return rpc<PersonLoginState>("getPersonLoginAction", kind, id);
  },
  share: (kind, id, newPassword = false) => rpc("sharePersonLoginAction", kind, id, newPassword),
  stop: (kind, id) => rpc("stopPersonLoginAction", kind, id),
};
