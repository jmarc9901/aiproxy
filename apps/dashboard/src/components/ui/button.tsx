import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "ghost"
  | "danger"
  | "dangerOutline"
  | "success"
  | "link";
export type ButtonSize = "sm" | "md" | "lg" | "icon" | "iconSm";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-brand text-white shadow-[0_6px_20px_-8px_rgba(59,130,246,.8)] hover:bg-[#2f6fe0] active:bg-[#2a63c9]",
  secondary:
    "bg-surface2 text-ink border border-line hover:border-[#3a476e] hover:bg-[#1c2540]",
  outline:
    "border border-line bg-transparent text-ink hover:bg-surface2 hover:border-[#3a476e]",
  ghost: "text-muted hover:bg-surface2 hover:text-ink",
  danger: "bg-danger text-white hover:bg-[#e12d4d] shadow-[0_6px_20px_-10px_rgba(244,63,94,.9)]",
  dangerOutline:
    "border border-danger/40 bg-danger/10 text-danger hover:bg-danger/20 hover:border-danger/70",
  success: "bg-ok text-[#04130d] font-semibold hover:bg-[#0ea374]",
  link: "h-auto px-0 text-brand-cyan underline-offset-4 hover:underline",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 rounded-md px-3 text-[13px]",
  md: "h-9 gap-2 rounded-md px-4 text-sm",
  lg: "h-11 gap-2 rounded-md px-5 text-[15px]",
  icon: "h-9 w-9 rounded-md",
  iconSm: "h-8 w-8 rounded-md",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "focus-ring inline-flex select-none items-center justify-center whitespace-nowrap font-medium transition-all duration-150",
        "disabled:pointer-events-none disabled:opacity-50",
        "[&_svg]:shrink-0",
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = "Button";
