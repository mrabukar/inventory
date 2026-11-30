import type { PaginatedResponse } from "@/types/common/pagination";
import type { ProductCategory } from "@/types/products/product";
import type { Store } from "@/types/stores/store";

export interface InventoryProduct {
  id: string;
  name: string;
  normalizedName: string;
  model: string | null;
  categoryId: string;
  description: string | null;
  averageCost?: number | string;
  sellingPrice: number | string;
  isActive: boolean;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  category: ProductCategory;
}

export interface Inventory {
  id: string;
  productId: string;
  storeId: string;
  quantity: number;
  lowStockThreshold: number;
  /** A credit branch's own selling price; null until it has one. */
  sellingPrice?: number | string | null;
  createdAt: string;
  updatedAt: string;
  product: InventoryProduct;
  store: Store;
}

export type InventoryListScope = "all" | "low-stock" | "out-of-stock";

export interface InventoryListQuery {
  page?: number;
  limit?: number;
  search?: string;
  categoryId?: string;
  storeId?: string;
  productId?: string;
}

export type InventoryListResponse = PaginatedResponse<Inventory>;
