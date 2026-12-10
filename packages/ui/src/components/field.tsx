import * as Sdk from "@ui-sdk/react/field";
import type { ComponentProps, ElementType } from "react";

import { cn } from "@/lib/utils";

type StyledProps<T extends ElementType> = ComponentProps<T> & {
  className?: string;
};

function Field({ className, ...props }: StyledProps<typeof Sdk.Field>) {
  return <Sdk.Field className={cn("grid gap-2", className)} {...props} />;
}

function FieldLabel({
  className,
  ...props
}: StyledProps<typeof Sdk.FieldLabel>) {
  return (
    <Sdk.FieldLabel
      className={cn(
        "data-invalid:text-destructive text-sm leading-none font-medium",
        className
      )}
      {...props}
    />
  );
}

function FieldDescription({
  className,
  ...props
}: StyledProps<typeof Sdk.FieldDescription>) {
  return (
    <Sdk.FieldDescription
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

function FieldError({
  className,
  ...props
}: StyledProps<typeof Sdk.FieldError>) {
  return (
    <Sdk.FieldError
      className={cn("text-destructive text-sm", className)}
      {...props}
    />
  );
}

export { FieldGroup, FieldLegend, FieldSet } from "@ui-sdk/react/field";
export { Field, FieldDescription, FieldError, FieldLabel };
