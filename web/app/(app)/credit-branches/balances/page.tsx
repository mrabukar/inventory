"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";

import { BranchAvatar } from "@/components/credit-branches/branch-avatar";
import {
  RepaymentBar,
  repaidPercent,
} from "@/components/credit-branches/repayment-bar";
import { DataTable } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { usePageAccess } from "@/hooks/credit-branches/use-branch-overview";
import { useCreditBranches } from "@/hooks/credit-branches/use-credit-branches";
import { fmt } from "@/lib/utils";
import type { CreditBranch } from "@/types/credit-branches/credit-branch";

const GREEN = "text-[#047857] dark:text-[#34d399]";
const RED = "text-[#be123c] dark:text-[#fb7185]";
const AMBER = "text-[#b45309] dark:text-[#fbbf24]";

/** One tinted summary figure; the tint and the number's color say what it is. */
function SummaryTile({
  label,
  value,
  tint,
  ink,
  href,
}: {
  label: string;
  value: number;
  tint: string;
  ink: string;
  href?: string;
}) {
  const body = (
    <>
      <p style={{ margin: 0, fontSize: 13, color: "var(--fg2)" }}>{label}</p>
      <p
        className={`num ${ink}`}
        style={{ margin: "8px 0 0", fontSize: 28, fontWeight: 600 }}
      >
        {fmt(value)}
      </p>
    </>
  );
  const style = {
    display: "block",
    background: tint,
    border: "1px solid var(--border)",
    borderRadius: 12,
    padding: "18px 20px",
    minWidth: 0,
    color: "inherit",
    textDecoration: "none",
  } as const;
  return href ? (
    <Link href={href} style={style}>
      {body}
    </Link>
  ) : (
    <div style={style}>{body}</div>
  );
}

/** What a branch was charged: credited, less anything it returned. */
const charged = (b: CreditBranch) => b.totalCredited - b.totalReturned;
/** A branch that paid ahead owes nothing. */
const owes = (b: CreditBranch) => Math.max(b.balance, 0);

function status(b: CreditBranch): {
  color: "emerald" | "amber" | "slate";
  label: string;
} {
  if (charged(b) <= 0 && b.balance <= 0) {
    return { color: "slate", label: "No credit yet" };
  }
  return b.balance > 0
    ? { color: "amber", label: "Owing" }
    : { color: "emerald", label: "Settled" };
}

export default function CreditBranchBalancesPage() {
  const can = usePageAccess();
  const { data, isPending, isError, error } = useCreditBranches();
  const [search, setSearch] = useState("");

  // Whoever owes the most comes first.
  const branches = useMemo(
    () => [...(data ?? [])].sort((a, b) => owes(b) - owes(a)),
    [data],
  );
  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return term
      ? branches.filter((b) => b.name.toLowerCase().includes(term))
      : branches;
  }, [branches, search]);

  const totals = useMemo(
    () =>
      branches.reduce(
        (sum, b) => ({
          charged: sum.charged + charged(b),
          paid: sum.paid + b.totalPaid,
          owes: sum.owes + owes(b),
          pending: sum.pending + b.totalPending,
        }),
        { charged: 0, paid: 0, owes: 0, pending: 0 },
      ),
    [branches],
  );

  const columns = useMemo<ColumnDef<CreditBranch>[]>(
    () => [
      {
        id: "branch",
        accessorFn: (row) => row.name,
        meta: {
          label: "Branch",
          align: "left" as const,
          exportValue: (row: CreditBranch) => row.name,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Branch" />
        ),
        cell: ({ row }) => (
          <Link
            href={`/credit-branches/${row.original.id}`}
            className="flex w-full items-center gap-3 font-semibold text-foreground hover:underline"
          >
            <BranchAvatar name={row.original.name} className="size-8 text-xs" />
            {row.original.name}
          </Link>
        ),
      },
      {
        id: "credited",
        accessorFn: (row) => charged(row),
        meta: {
          label: "Credited",
          exportValue: (row: CreditBranch) => charged(row),
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Credited" />
        ),
        cell: ({ row }) => (
          <span
            className="num"
            title={
              row.original.totalReturned > 0
                ? `After ${fmt(row.original.totalReturned)} returned`
                : undefined
            }
          >
            {fmt(charged(row.original))}
          </span>
        ),
      },
      {
        id: "paid",
        accessorFn: (row) => row.totalPaid,
        meta: {
          label: "Paid",
          exportValue: (row: CreditBranch) => row.totalPaid,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Paid" />
        ),
        cell: ({ row }) => (
          <span className={`num font-medium ${GREEN}`}>
            {fmt(row.original.totalPaid)}
          </span>
        ),
      },
      {
        id: "pending",
        accessorFn: (row) => row.totalPending,
        meta: {
          label: "Awaiting approval",
          exportValue: (row: CreditBranch) => row.totalPending,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Awaiting approval" />
        ),
        cell: ({ row }) => (
          <span className="num">{fmt(row.original.totalPending)}</span>
        ),
      },
      {
        id: "owes",
        accessorFn: (row) => owes(row),
        meta: {
          label: "Owes",
          exportValue: (row: CreditBranch) => owes(row),
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Owes" />
        ),
        cell: ({ row }) => {
          const value = owes(row.original);
          return (
            <span
              className={value > 0 ? `num font-semibold ${RED}` : "num muted"}
            >
              {fmt(value)}
            </span>
          );
        },
      },
      {
        id: "repaid",
        accessorFn: (row) => repaidPercent(row),
        meta: {
          label: "Repaid",
          exportValue: (row: CreditBranch) =>
            `${Math.round(repaidPercent(row))}%`,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Repaid" />
        ),
        cell: ({ row }) => {
          const percent = repaidPercent(row.original);
          return (
            // A div: the table makes direct child spans inline blocks.
            <div className="flex items-center justify-center gap-3">
              <div className="w-24">
                <RepaymentBar percent={percent} />
              </div>
              <span className="num text-sm text-muted-foreground">
                {Math.round(percent)}%
              </span>
            </div>
          );
        },
      },
      {
        id: "status",
        accessorFn: (row) => status(row).label,
        meta: {
          label: "Status",
          exportValue: (row: CreditBranch) => status(row).label,
        },
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Status" />
        ),
        cell: ({ row }) => {
          const { color, label } = status(row.original);
          return <Badge color={color}>{label}</Badge>;
        },
      },
    ],
    [],
  );

  return (
    <>
      <PageHeader
        title="Branch Balances"
        desc="What each credit branch was charged, has paid back, and still owes you"
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 16,
          marginBottom: 16,
        }}
      >
        <SummaryTile
          label="Credited"
          value={totals.charged}
          tint="var(--tint-slate)"
          ink=""
        />
        <SummaryTile
          label="Paid back"
          value={totals.paid}
          tint="var(--tint-emerald)"
          ink={GREEN}
        />
        <SummaryTile
          label="Still owed"
          value={totals.owes}
          tint="var(--tint-rose)"
          ink={RED}
        />
        <SummaryTile
          label="Awaiting approval"
          value={totals.pending}
          tint="var(--tint-amber)"
          ink={AMBER}
          href={
            totals.pending > 0 && can("branch-payments")
              ? "/credit-branches/payments"
              : undefined
          }
        />
      </div>

      {isError && (
        <div className="alert-error" style={{ marginBottom: 16 }}>
          {error instanceof Error
            ? error.message
            : "Failed to load branch balances."}
        </div>
      )}

      <DataTable
        columns={columns}
        data={rows}
        rowCount={rows.length}
        pageIndex={0}
        pageSize={100}
        onPaginationChange={() => {}}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search branches…"
        isLoading={isPending}
        enableRowSelection={false}
        exportFileName="branch-balances"
        getRowId={(row) => row.id}
        emptyTitle={search ? "No branches match" : "No branches yet"}
        emptyDescription={
          search
            ? "Try a different name."
            : "Add a credit branch and credit it some stock to see its balance here."
        }
      />
    </>
  );
}
