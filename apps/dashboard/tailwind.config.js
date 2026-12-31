/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "rgb(var(--c-bg) / <alpha-value>)",
        surface: "rgb(var(--c-surface) / <alpha-value>)",
        surface2: "rgb(var(--c-surface-2) / <alpha-value>)",
        line: "rgb(var(--c-border) / <alpha-value>)",
        ink: "rgb(var(--c-text) / <alpha-value>)",
        muted: "rgb(var(--c-muted) / <alpha-value>)",
        brand: {
          DEFAULT: "#3B82F6",
          cyan: "#22D3EE",
          violet: "#8B5CF6",
        },
        ok: "#10B981",
        warn: "#F59E0B",
        danger: "#F43F5E",
        info: "#38BDF8",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      fontSize: {
        xs: ["12px", "16px"],
        sm: ["13px", "18px"],
        base: ["14px", "21px"],
        lg: ["16px", "24px"],
        xl: ["18px", "26px"],
        "2xl": ["22px", "28px"],
        "3xl": ["28px", "34px"],
        "4xl": ["34px", "40px"],
      },
      borderRadius: {
        lg: "12px",
        md: "9px",
        sm: "7px",
      },
      boxShadow: {
        card: "0 1px 2px rgba(2, 6, 23, 0.35), 0 8px 24px -16px rgba(2, 6, 23, 0.7)",
        pop: "0 12px 40px -8px rgba(2, 6, 23, 0.75)",
        glow: "0 0 0 1px rgba(59,130,246,.35), 0 8px 30px -8px rgba(59,130,246,.55)",
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "slide-in-right": {
          from: { transform: "translateX(24px)", opacity: "0" },
          to: { transform: "translateX(0)", opacity: "1" },
        },
        "slide-up": {
          from: { transform: "translateY(10px)", opacity: "0" },
          to: { transform: "translateY(0)", opacity: "1" },
        },
        shimmer: {
          "100%": { transform: "translateX(100%)" },
        },
        "pulse-dot": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: ".35" },
        },
      },
      animation: {
        "fade-in": "fade-in .18s ease-out",
        "slide-in-right": "slide-in-right .22s cubic-bezier(.21,1.02,.73,1)",
        "slide-up": "slide-up .2s ease-out",
        shimmer: "shimmer 1.6s infinite",
        "pulse-dot": "pulse-dot 1.8s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
