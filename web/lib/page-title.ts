export const APP_NAME = "inventory";

export const PAGE_TITLES: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/products": "Products",
  "/purchases": "Purchases",
  "/warehouse": "Warehouse",
  "/inventory": "Inventory",
  "/stock-report": "Stock Report",
  "/sales": "Sales",
  "/sales/approvals": "Sale Approvals",
  "/credit-branches": "Credit Branches",
  "/credit-branches/dashboard": "Branch Dashboard",
  "/credit-branches/balances": "Branch Balances",
  "/credit-branches/stock-report": "Branch Stock Report",
  "/credit-branches/payments": "Branch Payments",
  "/my-branch": "My Branch",
  "/supply": "Distribute to Store",
  "/expenses": "Expenses",
  "/financial": "Financial Summary",
  "/categories": "Categories",
  "/stores": "Stores",
  "/customers": "Customers",
  "/invoices": "Invoices",
  "/payments": "Payments",
  "/receivables": "Receivables",
  "/users": "Users",
  "/audit": "Audit Log",
  "/submit-sale": "Submit Sale",
  "/my-stock": "My Stock",
  "/sales-history": "Sales History",
  "/settings/profile": "Profile",
  "/settings/password": "Change Password",
  "/settings/organization": "Organization",
  "/super-admin": "Platform",
  "/super-admin/organizations": "Organizations",
  "/super-admin/organizations/new": "New Organization",
  "/login": "Sign In",
};

export function resolvePageTitle(pathname: string): string {
  if (PAGE_TITLES[pathname]) return PAGE_TITLES[pathname];
  if (pathname.startsWith("/super-admin/organizations/")) return "Organization";
  if (pathname.startsWith("/customers/")) return "Customer";
  if (pathname.startsWith("/invoices/")) return "Invoice";
  if (pathname.startsWith("/credit-branches/")) return "Credit Branch";
  return "Dashboard";
}

export function formatDocumentTitle(pageTitle: string): string {
  return `${pageTitle} · ${APP_NAME}`;
}
