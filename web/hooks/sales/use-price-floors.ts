"use client";

import { useQuery } from "@tanstack/react-query";
import { listPriceFloors } from "@/service/sales/price-floors";

/** The lowest each product on the seller's shelf may be discounted to. */
export function usePriceFloors(enabled: boolean) {
  return useQuery({
    queryKey: ["sales", "price-floors"],
    queryFn: listPriceFloors,
    enabled,
  });
}
