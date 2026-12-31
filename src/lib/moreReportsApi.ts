/**
 * The terminal's data source for components/reports/MoreReports: the web's own
 * report actions, over RPC. These figures (assets, payroll, cash & bank,
 * cheques, collection, product flow) live on the server, so the tabs need a connection — the shared
 * component shows the error in the tab when there isn't one.
 */
import type { BalanceSheetData } from "@/lib/balance-sheet";
import type { ChequeStatementRow } from "@/lib/cheque-statement";
import { rpc } from "@/lib/apiClient";
import type {
  AccountHistory,
  AccountsReport,
  AreaCustomerRow,
  AssetReportRow,
  ChequeReportRow,
  CollectionRow,
  FlowProductOption,
  MoreReportsApi,
  PaymentsReport,
  PayrollReport,
  ProductFlow,
  ReturnReportRow,
  SummaryReport,
  SupplierPurchasesReport,
} from "@/lib/more-reports";

// ⚠️ rpc() is variadic: each argument is passed on its own, never as an array.
export const moreReportsApi: MoreReportsApi = {
  assets: (fromDate, toDate) => rpc<AssetReportRow[]>("assetsReportAction", fromDate, toDate),
  payroll: (fromDate, toDate) => rpc<PayrollReport>("payrollReportAction", fromDate, toDate),
  returns: (fromISO, toISO) => rpc<ReturnReportRow[]>("returnsReportAction", fromISO, toISO),
  accounts: (fromDate, toDate) => rpc<AccountsReport>("accountsReportAction", fromDate, toDate),
  accountHistory: (accountId) => rpc<AccountHistory>("accountHistoryReportAction", accountId),
  cheques: (fromDate, toDate) => rpc<ChequeReportRow[]>("chequesReportAction", fromDate, toDate),
  chequeStatement: () => rpc<ChequeStatementRow[]>("loadChequeStatementAction"),
  collection: (fromDate, toDate) => rpc<CollectionRow[]>("collectionReportAction", fromDate, toDate),
  payments: (fromDate, toDate, fromISO, toISO) => rpc<PaymentsReport>("paymentsReportAction", fromDate, toDate, fromISO, toISO),
  summary: (fromDate, toDate, fromISO, toISO) => rpc<SummaryReport>("loadSummaryReportAction", fromDate, toDate, fromISO, toISO),
  balanceSheet: (fromDate, toDate, fromISO, toISO) => rpc<BalanceSheetData>("loadBalanceSheetAction", fromDate, toDate, fromISO, toISO),
  suppliers: (fromISO, toISO) => rpc<SupplierPurchasesReport>("suppliersReportAction", fromISO, toISO),
  areas: (fromISO, toISO) => rpc<AreaCustomerRow[]>("areasReportAction", fromISO, toISO),
  flowProducts: () => rpc<FlowProductOption[]>("flowProductsAction"),
  productFlow: (productId, variantId, fromISO, toISO) => rpc<ProductFlow>("productFlowAction", productId, variantId, fromISO, toISO),
  // Category / Brand filters; offline they come back empty and the filters hide.
  catalog: async () => {
    const [categories, brands] = await Promise.all([
      rpc<{ id: string; name: string; parent_id: string | null }[]>("listCategoriesAction").catch(() => []),
      rpc<{ id: string; name: string }[]>("listBrandsAction").catch(() => []),
    ]);
    return { categories: categories ?? [], brands: brands ?? [] };
  },
};
