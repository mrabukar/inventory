"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useBranchScoped,
  useViewBranchId,
} from "@/hooks/branch-view/use-branch-view";
import {
  createPayment,
  listPayments,
  reversePayment,
} from "@/service/payments/payments";
import {
  getCustomerBalance,
  getCustomerStatement,
  getReceivables,
} from "@/service/customers/billing";
import type {
  CreatePaymentInput,
  Payment,
  PaymentListQuery,
  ReversePaymentInput,
} from "@/types/payments/payment";

export function usePayments(rawParams: PaymentListQuery = {}) {
  const params = useBranchScoped(rawParams);
  return useQuery({
    queryKey: ["payments", params],
    queryFn: () => listPayments(params),
  });
}

export function useCustomerBalance(customerId: string | undefined) {
  return useQuery({
    queryKey: ["customer-balance", customerId],
    queryFn: () => getCustomerBalance(customerId!),
    enabled: Boolean(customerId),
  });
}

export function useCustomerStatement(customerId: string | undefined) {
  return useQuery({
    queryKey: ["customer-statement", customerId],
    queryFn: () => getCustomerStatement(customerId!),
    enabled: Boolean(customerId),
  });
}

/** What customers owe; `branchId` forces a branch (or "all") whatever the page's selection. */
export function useReceivables(enabled = true, branchId?: string) {
  const routeStoreId = useViewBranchId();
  const storeId = branchId ?? routeStoreId;
  return useQuery({
    queryKey: ["receivables", storeId ?? null],
    queryFn: () => getReceivables(storeId),
    enabled,
  });
}

/** Everything that shows what an invoice has been paid. */
function useRefreshPaymentViews() {
  const queryClient = useQueryClient();
  return (result: Payment) => {
    queryClient.invalidateQueries({ queryKey: ["payments"] });
    queryClient.invalidateQueries({ queryKey: ["invoices"] });
    queryClient.invalidateQueries({ queryKey: ["receivables"] });
    queryClient.invalidateQueries({
      queryKey: ["customer-balance", result.customerId],
    });
    queryClient.invalidateQueries({
      queryKey: ["customer-statement", result.customerId],
    });
  };
}

export function useCreatePayment() {
  const onSuccess = useRefreshPaymentViews();
  return useMutation({
    mutationFn: (input: CreatePaymentInput) => createPayment(input),
    onSuccess,
  });
}

export function useReversePayment() {
  const onSuccess = useRefreshPaymentViews();
  return useMutation({
    mutationFn: ({ id, ...input }: ReversePaymentInput & { id: string }) =>
      reversePayment(id, input),
    onSuccess,
  });
}
