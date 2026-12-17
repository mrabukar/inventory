import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

const stepClassName =
  "flex w-10 shrink-0 items-center justify-center bg-background text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-35";

export function QuantityStepper({
  name,
  value,
  max,
  onChange,
  disabled,
  invalid,
}: {
  /** The product, for screen readers. */
  name: string;
  value: string;
  max: number;
  onChange: (value: string) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const quantity = Number(value);

  return (
    <div
      className={cn(
        "flex h-9 w-full overflow-hidden rounded-md border border-input",
        invalid && "border-destructive",
      )}
    >
      <button
        type="button"
        aria-label={`One fewer ${name}`}
        className={stepClassName}
        disabled={disabled || quantity <= 1}
        onClick={() => onChange(String(quantity - 1))}
      >
        <Minus className="size-3.5" />
      </button>
      <input
        aria-label={`Quantity of ${name}`}
        aria-invalid={invalid || undefined}
        inputMode="numeric"
        className="num w-full min-w-0 flex-1 border-x border-input bg-background text-center text-sm font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      />
      <button
        type="button"
        aria-label={`One more ${name}`}
        className={stepClassName}
        disabled={disabled || quantity >= max}
        onClick={() => onChange(String(quantity + 1))}
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}
