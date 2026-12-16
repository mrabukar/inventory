import { apiFetch } from "@/service/client";

export interface PriceFloor {
  productId: string;
  unitCost: number;
}

export function listPriceFloors(): Promise<PriceFloor[]> {
  return apiFetch<PriceFloor[]>("/api/sales/price-floors");
}
