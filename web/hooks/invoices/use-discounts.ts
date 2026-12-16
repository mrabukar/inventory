"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useBranchScoped } from "@/hooks/branch-view/use-branch-view";
import {
  addDiscount,
  approveDiscount,
  listPendingDiscounts,
  rejectDiscount,
  removeDiscount,
} from "@/service/invoices/discounts";

export function usePendingDiscounts() {
  const { storeId } = useBranchScoped<{ storeId?: string }>({});
  return useQuery({
    queryKey: ["pending-discounts", storeId ?? null],
    queryFn: () => listPendingDiscounts(storeId),
  });
}

/**
 * A discount moves balances, revenue, statements and dashboards, so refresh
 * everything on screen rather than guessing which keys.
 */
function useDiscountMutation<T>(mutationFn: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export const useAddDiscount = () => useDiscountMutation(addDiscount);

export const useApproveDiscount = () => useDiscountMutation(approveDiscount);

export const useRejectDiscount = () =>
  useDiscountMutation(({ id, reason }: { id: string; reason: string }) =>
    rejectDiscount(id, reason),
  );

export const useRemoveDiscount = () =>
  useDiscountMutation(({ id, reason }: { id: string; reason: string }) =>
    removeDiscount(id, reason),
  );
