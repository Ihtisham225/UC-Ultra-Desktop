import { rpc, uploadPatientPhoto } from "@/lib/apiClient";
import type { PackageCatalogueApi, SessionsApi } from "@/lib/packages";
import { printRollSlip } from "@/lib/print-receipt";

/**
 * Session packages and patients' photos over RPC. How many sessions are left is
 * the server's to say: two rooms must not both do the last one.
 * ⚠️ Module level, so their identity is stable. rpc() is variadic.
 */
export const packageCatalogueApi: PackageCatalogueApi = {
  list: () => rpc("listSessionPackagesAction"),
  save: (input) => rpc("saveSessionPackageAction", input),
  setArchived: (id, archived) => rpc("setSessionPackageArchivedAction", id, archived),
  remove: (id) => rpc("deleteSessionPackageAction", id),
};

export const sessionsApi: SessionsApi = {
  list: (input) => rpc("listPatientPackagesAction", input),
  formData: (id) => rpc("getSessionFormAction", id),
  items: () => rpc("listProcedureProductOptionsAction"),
  record: (input) => rpc("recordPackageSessionAction", input),
  setNextDate: (id, date) => rpc("setPackageNextDateAction", id, date),
  removeSession: (id) => rpc("deletePackageSessionAction", id),
  printSlip: printRollSlip,
  photos: {
    list: (patientId) => rpc("listPatientPhotosAction", patientId),
    upload: uploadPatientPhoto,
    remove: (id) => rpc("deletePatientPhotoAction", id),
  },
};
