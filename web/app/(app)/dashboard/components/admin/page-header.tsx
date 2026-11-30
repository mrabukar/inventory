import { PageHeader } from "@/components/ui/page-header";
import { ReportFilterBar } from "@/components/filters/report-filter-bar";
import type { useReportFilters } from "@/hooks/filters/use-report-filters";
import { useAppStore } from "@/store/app";

interface Props {
  filters: ReturnType<typeof useReportFilters>;
  /** The credit branches' dashboard: it has the branch selector, the main one doesn't. */
  branches?: boolean;
}

export function DashboardPageHeader({ filters, branches = false }: Props) {
  const hasStores = useAppStore((s) => s.user?.hasStores ?? true);
  return (
    <PageHeader
      className="page-head--band"
      title="Dashboard"
      desc={
        branches
          ? "Monitor what your credit branches sell, spend and hold for the selected period."
          : "Monitor revenue, profit, expenses, and inventory for the selected period."
      }
      action={
        <ReportFilterBar
          filters={filters}
          showStoreFilter={hasStores && !branches}
          showBranchScope={branches}
          branchScopeIncludesOwn={false}
        />
      }
    />
  );
}
