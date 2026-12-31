import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, invalid, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "input-base",
        invalid && "border-danger/70 focus:border-danger focus:ring-danger/25",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";
