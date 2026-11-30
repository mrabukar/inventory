"use client";

import { StockReportView } from "@/app/(app)/stock-report/stock-report-view";

/** The credit branches' stock report: every branch together, or the one picked. */
export default function CreditBranchesStockReportPage() {
  return <StockReportView mode="branches" />;
}
