"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Sun, Moon } from "lucide-react";
import { clsx } from "clsx";

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const dark = mounted && resolvedTheme === "dark";

  return (
    <button
      type="button"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title="Toggle theme"
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={clsx(
        "relative flex h-11 w-14 items-center rounded-full border transition-colors duration-300",
        "border-[var(--line)] bg-[var(--elevated)]",
        className
      )}
    >
      <span
        className={clsx(
          "absolute flex h-6 w-6 items-center justify-center rounded-full bg-[var(--primary-fill)] text-white shadow transition-all duration-300",
          dark ? "left-[26px]" : "left-1"
        )}
      >
        {mounted && (dark ? <Moon size={13} /> : <Sun size={13} />)}
      </span>
      <Sun size={12} className={clsx("absolute left-2 text-[var(--primary)]", dark && "opacity-40")} />
      <Moon size={12} className={clsx("absolute right-2 text-[var(--muted)]", !dark && "opacity-40")} />
    </button>
  );
}
