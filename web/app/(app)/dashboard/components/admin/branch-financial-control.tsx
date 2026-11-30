"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { ChartNoAxesColumn } from "lucide-react";

import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { limitedUserMayOpen } from "@/lib/limited-pages";
import { cn, fmt } from "@/lib/utils";
import { useAppStore } from "@/store/app";
import type { CreditBranch } from "@/types/credit-branches/credit-branch";

// Surfaces and borders use the app's theme tokens, so they flip with the
// theme: white with pale tints in light, dark with deeper tints in dark. Only
// the green and red text needs a value for each, for contrast on its tint.
const mute = "var(--fg2)";
const line = "1px solid var(--border)";
const GREEN = "text-[#047857] dark:text-[#34d399]";
const RED = "text-[#be123c] dark:text-[#fb7185]";

interface Props {
  branches: CreditBranch[];
  isLoading: boolean;
  isError: boolean;
}

/** What each credit branch was charged, has paid, and still owes the organization. */
export function BranchFinancialControl({
  branches,
  isLoading,
  isError,
}: Props) {
  const user = useAppStore((s) => s.user);
  const mayOpen =
    user?.role !== "limited" ||
    limitedUserMayOpen("/credit-branches", user.allowedPages);

  const rows = branches
    .map((b) => ({
      id: b.id,
      name: b.name,
      // What the branch was charged, after anything it returned.
      credit: b.totalCredited - b.totalReturned,
      paid: b.totalPaid,
      // A branch that paid ahead owes nothing; it doesn't lower what others owe.
      owes: Math.max(b.balance, 0),
    }))
    .sort((a, b) => b.owes - a.owes);

  const credit = rows.reduce((sum, r) => sum + r.credit, 0);
  const paid = rows.reduce((sum, r) => sum + r.paid, 0);
  const owes = rows.reduce((sum, r) => sum + r.owes, 0);

  const tiles = [
    { name: "Credit", value: credit, bg: "var(--tint-slate)", ink: "" },
    { name: "Paid", value: paid, bg: "var(--tint-emerald)", ink: GREEN },
    { name: "Owes", value: owes, bg: "var(--tint-rose)", ink: RED },
  ];

  const th: CSSProperties = {
    padding: "11px 16px",
    textAlign: "left",
    fontSize: 12,
    fontWeight: 500,
    letterSpacing: "0.04em",
    textTransform: "uppercase",
    color: mute,
  };
  const td: CSSProperties = {
    padding: "15px 16px",
    fontSize: 14,
    borderTop: line,
  };

  const icon = (
    <ChartNoAxesColumn
      size={20}
      style={{ color: "var(--brand-indigo)" }}
      aria-hidden
    />
  );

  return (
    <section
      aria-label="Branch financial control"
      style={{
        background: "var(--surface)",
        color: "var(--fg1)",
        borderRadius: "var(--r-xl)",
        border: "1px solid var(--border)",
        boxShadow: "var(--shadow-xs)",
        padding: 24,
        marginBottom: 16,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <h3 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>
          Branch Financial Control
        </h3>
        {mayOpen ? (
          <Link
            href="/credit-branches"
            aria-label="Open credit branches"
            title="Credit branches"
            style={{ display: "inline-flex", padding: 4 }}
          >
            {icon}
          </Link>
        ) : (
          icon
        )}
      </div>

      {isLoading ? (
        <div style={{ display: "grid", gap: 12 }}>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : isError ? (
        <EmptyState
          title="Could not load branch balances"
          sub="Refresh the page to try again."
        />
      ) : rows.length === 0 || (credit <= 0 && owes === 0) ? (
        <EmptyState
          title="Nothing credited yet"
          sub="What each branch owes shows here once you credit stock to it."
        />
      ) : (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 12,
            }}
          >
            {tiles.map((tile) => (
              <div
                key={tile.name}
                style={{
                  background: tile.bg,
                  borderRadius: 10,
                  padding: "14px 16px",
                  minWidth: 0,
                }}
              >
                <div style={{ fontSize: 13, color: mute }}>{tile.name}</div>
                <div
                  className={cn("num", tile.ink)}
                  style={{ marginTop: 6, fontSize: 24, fontWeight: 600 }}
                >
                  {fmt(tile.value)}
                </div>
              </div>
            ))}
          </div>

          <h4
            style={{
              margin: "26px 0 12px",
              fontSize: 17,
              fontWeight: 600,
            }}
          >
            Branch Payment Register
          </h4>
          <div
            style={{
              border: line,
              borderRadius: 10,
              overflow: "hidden",
            }}
          >
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  minWidth: 420,
                  borderCollapse: "collapse",
                }}
              >
                <thead>
                  <tr style={{ background: "var(--input-bg)" }}>
                    <th scope="col" style={th}>
                      Branch
                    </th>
                    <th scope="col" style={th}>
                      Paid
                    </th>
                    <th scope="col" style={th}>
                      Owes
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <th
                        scope="row"
                        style={{ ...td, textAlign: "left", fontWeight: 600 }}
                      >
                        {mayOpen ? (
                          <Link
                            href={`/credit-branches/${row.id}`}
                            style={{
                              color: "var(--fg1)",
                              textDecoration: "none",
                            }}
                          >
                            {row.name}
                          </Link>
                        ) : (
                          row.name
                        )}
                      </th>
                      <td className={cn("num", GREEN)} style={td}>
                        {fmt(row.paid)}
                      </td>
                      <td className={cn("num", RED)} style={td}>
                        {fmt(row.owes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
