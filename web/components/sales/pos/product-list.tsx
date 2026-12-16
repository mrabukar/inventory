"use client";

import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { useInventory } from "@/hooks/inventory/use-inventory";
import { unitPriceOf, type SaleForm } from "@/hooks/sales/use-sale-form";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { formatProductLabel } from "@/lib/products/format";
import { cn, fmt } from "@/lib/utils";
import type { Inventory } from "@/types/inventory/inventory";
import type { ProductCategory } from "@/types/products/product";

export function ProductList({
  form,
  onAdd,
}: {
  form: SaleForm;
  onAdd: (stock: Inventory) => void;
}) {
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<ProductCategory["id"]>();
  const term = useDebouncedValue(search.trim());
  // Every product fits on one page for most shops, so filter here; past that,
  // ask the server so the rest stays reachable.
  const all = useInventory({ limit: 100 });
  const capped = (all.data?.meta.total ?? 0) > (all.data?.data.length ?? 0);
  const { data, isLoading, isError, refetch } = useInventory({
    limit: 100,
    search: capped && term ? term : undefined,
    categoryId:
      capped && categoryId !== undefined ? String(categoryId) : undefined,
  });

  const matches = ({ product }: Inventory) =>
    (categoryId === undefined || product.category.id === categoryId) &&
    `${product.name} ${product.model ?? ""}`
      .toLowerCase()
      .includes(search.trim().toLowerCase());
  const products = (data?.data ?? []).filter(
    (row) => row.quantity > 0 && (capped || matches(row)),
  );
  const categories = [
    ...new Map(
      form.inStock.map((s) => [s.product.category.id, s.product.category.name]),
    ),
  ];
  const inSale = new Map(form.rows.map((r) => [r.productId, r.qty]));
  const hidden = (data?.meta.total ?? 0) - (data?.data.length ?? 0);

  // Out of flow on wide screens, so the current sale sets the height and a
  // long list scrolls inside it.
  return (
    <div className="relative min-w-0">
      <section
        aria-label="Products"
        className="card flex flex-col overflow-hidden lg:absolute lg:inset-0"
      >
        <div className="grid gap-3 border-b border-border p-3">
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              aria-label="Search products"
              placeholder="Search by name or model"
              className="h-11 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {categories.length > 1 ? (
            <div role="group" aria-label="Category" className="flex flex-wrap gap-1.5">
              {[[undefined, "All"] as const, ...categories].map(([id, name]) => (
                <button
                  key={id ?? "all"}
                  type="button"
                  aria-pressed={categoryId === id}
                  onClick={() => setCategoryId(id)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    categoryId === id
                      ? "border-foreground bg-foreground text-background"
                      : "border-input text-muted-foreground hover:text-foreground",
                  )}
                >
                  {name}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {isLoading ? (
          <p className="p-6 text-sm text-muted-foreground">Loading products…</p>
        ) : isError ? (
          <p className="p-6 text-sm text-destructive">
            Couldn&apos;t load products.{" "}
            <button type="button" className="underline" onClick={() => void refetch()}>
              Try again
            </button>
          </p>
        ) : products.length === 0 ? (
          <p className="p-6 text-sm text-muted-foreground">
            {search.trim() || categoryId !== undefined
              ? "No products in stock match this search."
              : "Nothing is in stock yet."}
          </p>
        ) : (
          <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
            {products.map((stock) => {
              const qty = inSale.get(stock.productId);
              const label = formatProductLabel(stock.product.name, stock.product.model);
              const allAdded = qty !== undefined && Number(qty) >= stock.quantity;
              return (
                <li key={stock.id}>
                  <button
                    type="button"
                    onClick={() => onAdd(stock)}
                    disabled={allAdded}
                    className={cn(
                      "flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default",
                      qty !== undefined && "bg-primary/5",
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-foreground">
                        {label}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {stock.product.category.name}, {stock.quantity} in stock
                        {qty !== undefined ? (
                          <span className="font-medium text-primary sm:hidden">
                            {", "}
                            {qty || 0} in sale
                          </span>
                        ) : null}
                      </span>
                    </span>
                    {qty !== undefined ? (
                      <span className="num hidden rounded-md border border-primary px-2 py-0.5 text-xs font-medium text-foreground sm:inline">
                        {qty || 0} in sale
                      </span>
                    ) : null}
                    <span className="num w-20 text-right text-sm font-semibold text-foreground">
                      {fmt(unitPriceOf(stock))}
                    </span>
                    <Plus
                      aria-hidden
                      className={cn("size-4 text-muted-foreground", allAdded && "invisible")}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {hidden > 0 ? (
          <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
            {hidden} more not shown. Search to find them.
          </p>
        ) : null}
      </section>
    </div>
  );
}
