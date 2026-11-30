"use client";

import { AdminDashboard } from "@/app/(app)/dashboard/admin-dashboard";

/** The credit branches' own dashboard: every branch together, or the one picked. */
export default function CreditBranchesDashboardPage() {
  return <AdminDashboard mode="branches" />;
}
