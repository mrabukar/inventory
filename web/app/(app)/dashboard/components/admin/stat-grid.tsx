import {
  AlertTriangle,
  CreditCard,
  HandCoins,
  Layers,
  Package,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { StatCard } from "../stat-card";
import { formatExpenseTrend, formatPeriodTrend } from "@/lib/reports/format";
import { fmt } from "@/lib/utils";
import type { AdminPeriodComparison } from "@/types/reports/common";
import type { AdminDashboardSummary } from "@/types/reports/admin-dashboard";

interface Props {
  summary: AdminDashboardSummary;
  comparison: AdminPeriodComparison;
  billingEnabled: boolean;
  outstandingBalance: number;
  /** Where the Outstanding Balance card leads (customers' debts by default). */
  outstandingHref?: string;
  /** Show the money-collected card. Off for now; pass true to bring it back. */
  showCollected?: boolean;
}

/**
 * The same ten cards for the organization, every branch together and one
 * branch. Row one reads as a profit and loss (revenue down to net profit);
 * row two is sales volume, what customers owe, and stock.
 */
export function AdminStatGrid({
  summary: s,
  comparison,
  billingEnabled,
  outstandingBalance,
  outstandingHref = "/receivables",
  showCollected = false,
}: Props) {
  const collectedCard = billingEnabled && showCollected;
  return (
    <>
      <div className="stat-grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 mb-16">
        <StatCard
          icon={TrendingUp}
          color="indigo"
          value={fmt(s.totalRevenue)}
          label="Total Revenue"
          {...formatPeriodTrend(comparison.totalRevenue)}
        />
        <StatCard
          icon={CreditCard}
          color="indigo"
          value={fmt(s.cogs)}
          label="Cost of Goods Sold"
        />
        <StatCard
          icon={TrendingUp}
          color="teal"
          value={fmt(s.grossProfit)}
          label="Gross Profit"
          {...formatPeriodTrend(comparison.grossProfit)}
        />
        <StatCard
          icon={CreditCard}
          color="amber"
          value={fmt(s.totalExpenses)}
          label="Total Expenses"
          {...formatExpenseTrend(comparison.totalExpenses)}
        />
        <StatCard
          icon={TrendingUp}
          color="violet"
          value={fmt(s.netProfit)}
          label="Net Profit"
          valueColor={s.netProfit < 0 ? "var(--status-rose)" : undefined}
          {...formatPeriodTrend(comparison.netProfit)}
        />
      </div>

      <div
        className={`stat-grid grid-cols-2 md:grid-cols-4 mb-16 ${collectedCard ? "lg:grid-cols-6" : "lg:grid-cols-5"}`}
      >
        <StatCard
          icon={ShoppingCart}
          color="violet"
          value={s.totalUnitsSold.toLocaleString()}
          label="Units Sold"
          {...formatPeriodTrend(comparison.totalUnitsSold)}
        />
        {collectedCard ? (
          <StatCard
            icon={Wallet}
            color="emerald"
            value={fmt(s.collected ?? 0)}
            label="Collected"
          />
        ) : null}
        {billingEnabled ? (
          <StatCard
            icon={HandCoins}
            color="rose"
            value={fmt(outstandingBalance)}
            label="Outstanding Balance"
            valueColor={
              outstandingBalance > 0 ? "var(--status-rose)" : undefined
            }
            href={outstandingHref}
          />
        ) : null}
        <StatCard
          icon={Layers}
          color="indigo"
          value={fmt(s.currentStockValue)}
          label="Current Stock Value"
        />
        <StatCard
          icon={Package}
          color="teal"
          value={s.inStockBalance.toLocaleString()}
          label="In-Stock Balance"
        />
        <StatCard
          icon={AlertTriangle}
          color="amber"
          value={s.lowStockCount}
          label="Low Stock Alerts"
        />
        {billingEnabled ? null : (
          <StatCard
            icon={AlertTriangle}
            color="rose"
            value={s.outOfStockCount}
            label="Out of Stock"
          />
        )}
      </div>
    </>
  );
}
