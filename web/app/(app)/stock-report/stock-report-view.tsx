"use client";

import { useState } from "react";
import { XCircle } from "lucide-react";

import { StockReportLoadingSkeleton } from "./components/loading-skeleton";
import { StockReportTable } from "./components/stock-report-table";
import { ReportFilterBar } from "@/components/filters/report-filter-bar";
import { ReportExportMenu } from "@/components/reports/report-export-menu";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { useReportFilters } from "@/hooks/filters/use-report-filters";
import { useStockReport } from "@/hooks/reports/use-stock-report";
import { useBranchScope } from "@/hooks/branch-view/use-branch-view";
import { ALL_BRANCHES } from "@/lib/branch-scope";
import { useAppStore } from "@/store/app";

interface Props {
  /**
   * "organization" is the Stock Report page: the organization's own stock.
   * "branches" is the credit branches' report: every branch together by
   * default, or the one picked.
   */
  mode?: "organization" | "branches";
}

export function StockReportView({ mode = "organization" }: Props) {
  const hasStores = useAppStore((s) => s.user?.hasStores ?? true);
  const forBranches = mode === "branches";
  // The branches' report has no "organization" choice: nothing picked means all.
  const selected = useBranchScope();
  const branchId = forBranches ? (selected ?? ALL_BRANCHES) : undefined;
  const filters = useReportFilters();
  const [exportBusy, setExportBusy] = useState(false);
  const query = {
    ...filters.query,
    ...(branchId ? { storeId: branchId } : {}),
  };
  const { data, isPending, isFetching, isError, error } = useStockReport(query);

  const isLoading = isPending || isFetching;

  return (
    <>
      <PageHeader
        title="Stock Report"
        desc={
          forBranches
            ? "What your credit branches bought from you, hold and sold, by product."
            : hasStores
              ? "Purchase, on-hand stock, and sales units by product for the selected period."
              : "Organization-wide purchase, on-hand stock, and sales units by product."
        }
        action={
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <ReportFilterBar
              filters={filters}
              showCategoryFilter
              showStoreFilter={hasStores && !forBranches}
              showBranchScope={forBranches}
              branchScopeIncludesOwn={false}
              disabled={exportBusy}
            />
            <ReportExportMenu
              report="stock-report"
              params={query}
              disabled={exportBusy}
              onBusyChange={setExportBusy}
            />
          </div>
        }
      />

      {isLoading ? (
        <StockReportLoadingSkeleton />
      ) : isError ? (
        <div className="alert-error">
          <XCircle size={16} />
          {error instanceof Error
            ? error.message
            : "Failed to load stock report."}
        </div>
      ) : data && data.products.length > 0 ? (
        <StockReportTable totals={data.totals} products={data.products} />
      ) : (
        <EmptyState
          title="No stock report data"
          sub="No product activity found for the selected filters."
        />
      )}
    </>
  );
}
