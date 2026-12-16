import { cn } from "@/lib/utils";

export const inputClassName =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

export function FormField({
  label,
  required,
  error,
  helper,
  children,
  className,
  hideLabel,
}: {
  label: string;
  required?: boolean;
  error?: string;
  helper?: string;
  children: React.ReactNode;
  className?: string;
  /** Keeps the label for screen readers only. */
  hideLabel?: boolean;
}) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <label
        className={cn("text-sm font-medium leading-none", hideLabel && "sr-only")}
      >
        {label}
        {required ? <span className="text-destructive"> *</span> : null}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : helper ? (
        <p className="text-xs text-muted-foreground">{helper}</p>
      ) : null}
    </div>
  );
}
