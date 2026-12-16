"use client";

import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { FormField, inputClassName } from "@/components/sales/form-field";
import type { SaleForm } from "@/hooks/sales/use-sale-form";
import { cn } from "@/lib/utils";

export function CustomerLocationFields({
  form,
  compact,
}: {
  form: SaleForm;
  /** No visible labels; the fields join the parent's two-column grid. */
  compact?: boolean;
}) {
  const {
    showLocation,
    customerId,
    setCustomerId,
    customerItems,
    locationId,
    setLocationId,
    locationItems,
    newLocation,
    setNewLocation,
    addingLocation,
    setAddingLocation,
    addLocation,
    createLocation,
  } = form;

  return (
            <div
              className={
                compact
                  ? "contents"
                  : cn("grid grid-cols-1 gap-3", showLocation && "sm:grid-cols-2")
              }
            >
              <FormField label="Customer" hideLabel={compact}>
                <Combobox
                  value={customerId}
                  onValueChange={setCustomerId}
                  items={customerItems}
                  placeholder="Select a customer…"
                  searchPlaceholder="Search customers…"
                  emptyText="No customers. Add one on the Customers page."
                  className="h-9 w-full"
                />
              </FormField>
              {showLocation ? (
                <FormField
                  label="Location"
                  hideLabel={compact}
                  className={compact ? "order-1 col-span-2" : undefined}
                >
                  {addingLocation ? (
                    <div className="flex gap-2">
                      <input
                        className={inputClassName}
                        value={newLocation}
                        onChange={(e) => setNewLocation(e.target.value)}
                        placeholder="New location name"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void addLocation()}
                        disabled={createLocation.isPending || !newLocation.trim()}
                      >
                        Add
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setAddingLocation(false);
                          setNewLocation("");
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <Combobox
                        value={locationId}
                        onValueChange={setLocationId}
                        items={locationItems}
                        placeholder="Select a location…"
                        searchPlaceholder="Search locations…"
                        emptyText="No locations yet."
                        className="h-9 w-full min-w-0"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="shrink-0"
                        onClick={() => setAddingLocation(true)}
                      >
                        <Plus className="size-4" />
                        New
                      </Button>
                    </div>
                  )}
                </FormField>
              ) : null}
            </div>
  );
}
