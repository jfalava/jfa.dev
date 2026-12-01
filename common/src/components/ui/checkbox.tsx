import { cn } from "../../lib/utils";

import { Check, Minus, X } from "lucide-react";
import type { ReactNode } from "react";
import { Checkbox as AriaCheckbox } from "react-aria-components";
import type { CheckboxProps as AriaCheckboxProps } from "react-aria-components";

type CheckboxProps = Omit<AriaCheckboxProps, "children" | "className"> & {
  children?: ReactNode;
  className?: string;
};

function Checkbox({ children, className, ...props }: CheckboxProps) {
  return (
    <AriaCheckbox
      {...props}
      className={cn(
        "group inline-flex min-w-0 items-center gap-2 rounded-sm text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50",
        className,
      )}
    >
      {({ isSelected, isIndeterminate, isInvalid }) => (
        <>
          <span
            aria-hidden="true"
            className={cn(
              "flex size-4 shrink-0 items-center justify-center rounded-none border border-input bg-background text-primary-foreground transition-colors",
              isInvalid
                ? "border-destructive bg-destructive/10 text-destructive"
                : (isSelected || isIndeterminate) && "border-primary bg-primary",
            )}
          >
            {/* Invalid shows a cross so the error does not rely on color alone. */}
            {isInvalid ? (
              <X className="size-3.5" strokeWidth={3} />
            ) : isIndeterminate ? (
              <Minus className="size-3.5" strokeWidth={3} />
            ) : (
              isSelected && <Check className="size-3.5" strokeWidth={3} />
            )}
          </span>
          {children}
        </>
      )}
    </AriaCheckbox>
  );
}

export { Checkbox };
