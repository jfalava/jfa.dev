"use client";

import { cn } from "../../lib/utils";

import type * as React from "react";
import {
  Button as AriaButton,
  Dialog as AriaDialog,
  DialogTrigger as AriaDialogTrigger,
  Popover as AriaPopover,
} from "react-aria-components";
import type {
  ButtonProps as AriaButtonProps,
  DialogTriggerProps as AriaDialogTriggerProps,
  PopoverProps as AriaPopoverProps,
} from "react-aria-components";

export function Popover({
  open,
  isOpen,
  onOpenChange,
  children,
  ...rest
}: AriaDialogTriggerProps & { open?: boolean }) {
  const isOpenValue = isOpen ?? open;
  return (
    <AriaDialogTrigger
      data-slot="popover"
      isOpen={isOpenValue}
      onOpenChange={onOpenChange}
      {...rest}
    >
      {children}
    </AriaDialogTrigger>
  );
}

export function PopoverTrigger({
  className,
  children,
  ...props
}: Omit<AriaButtonProps, "className"> & { className?: string }) {
  return (
    <AriaButton
      data-slot="popover-trigger"
      className={cn(
        "outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30",
        className,
      )}
      {...props}
    >
      {children}
    </AriaButton>
  );
}

export function PopoverContent({
  className,
  children,
  "aria-label": ariaLabel,
  "aria-labelledby": ariaLabelledBy,
  ...props
}: Omit<AriaPopoverProps, "className" | "children"> & {
  className?: string;
  children?: React.ReactNode;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}) {
  return (
    <AriaPopover
      data-slot="popover-content"
      className={cn(
        "z-50 w-72 origin-(--trigger-anchor-point) rounded-md border border-border bg-popover p-4 text-popover-foreground shadow-md outline-none data-entering:animate-in data-entering:fade-in-0 data-entering:zoom-in-95 data-exiting:animate-out data-exiting:fade-out-0 data-exiting:zoom-out-95",
        className,
      )}
      {...props}
    >
      <AriaDialog aria-label={ariaLabel} aria-labelledby={ariaLabelledBy} className="outline-none">
        {children}
      </AriaDialog>
    </AriaPopover>
  );
}
