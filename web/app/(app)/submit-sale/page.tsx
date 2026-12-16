"use client";

import { PosSale } from "@/components/sales/pos/pos-sale";
import { StoreSaleForm } from "@/components/sales/store-sale-form";
import { useAppStore } from "@/store/app";

export default function SubmitSalePage() {
  const hasStores = useAppStore((s) => s.user?.hasStores ?? true);
  return hasStores ? <StoreSaleForm /> : <PosSale />;
}
