"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { setBranchSellingPrice } from "@/service/credit-branches/credit-branches";

/** Change what a branch sells one product at. */
export function useSetBranchPrice(branchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      productId,
      sellingPrice,
    }: {
      productId: string;
      sellingPrice: number;
    }) => setBranchSellingPrice(branchId, productId, sellingPrice),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["credit-branches", branchId] });
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
    },
  });
}
