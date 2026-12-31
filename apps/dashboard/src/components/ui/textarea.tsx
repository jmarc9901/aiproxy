import { forwardRef, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, invalid, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        "input-base h-auto min-h-[80px] py-2 font-sans leading-5",
        invalid && "border-danger/70 focus:border-danger focus:ring-danger/25",
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = "Textarea";
