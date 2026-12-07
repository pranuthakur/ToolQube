"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FileText, Search, Menu, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/", label: "Home" },
  { href: "/tools", label: "All Tools" },
  { href: "/features", label: "Features" },
  { href: "/about", label: "About" },
];

export function Navbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);

  const closeMenu = (refocus = false) => {
    setOpen(false);
    if (refocus) menuBtnRef.current?.focus();
  };

  // Disclosure behavior: focus first link on open, Escape closes + restores focus
  useEffect(() => {
    if (!open) return;
    firstLinkRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeMenu(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-50 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--bg)_85%,transparent)] backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-3.5">
        <Link href="/" className="flex items-center gap-2.5 font-display text-xl font-bold tracking-wide">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-[var(--primary-fill)] text-white shadow-md shadow-[rgba(var(--primary-rgb),0.3)]">
            <FileText size={18} />
          </span>
          PDFNOVA
        </Link>

        <nav className="ml-auto hidden items-center gap-1 md:flex" aria-label="Main">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-medium transition-colors",
                pathname === l.href
                  ? "bg-[rgba(var(--primary-rgb),0.12)] text-[var(--primary)]"
                  : "text-[var(--muted)] hover:bg-[rgba(var(--ink-rgb),0.06)] hover:text-[var(--ink)]"
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-3 md:ml-0">
          <Link
            href="/tools"
            aria-label="Search tools"
            className="hidden h-11 w-11 place-items-center rounded-full border border-[var(--line)] text-[var(--muted)] transition-colors hover:text-[var(--ink)] sm:grid"
          >
            <Search size={16} />
          </Link>
          <ThemeToggle />
          <Link href="/tools" className="btn btn-primary hidden px-5 py-2.5 text-sm sm:inline-flex">
            Get started
          </Link>
          <button
            ref={menuBtnRef}
            className="grid h-11 w-11 place-items-center rounded-lg border border-[var(--line)] md:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => (open ? closeMenu() : setOpen(true))}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-menu" className="border-t border-[var(--line)] px-5 py-3 md:hidden" aria-label="Mobile">
          {LINKS.map((l, i) => (
            <Link
              key={l.href}
              href={l.href}
              ref={i === 0 ? firstLinkRef : undefined}
              onClick={() => closeMenu(true)}
              className={cn(
                "block rounded-lg px-3 py-3 text-sm font-medium",
                pathname === l.href ? "text-[var(--primary)]" : "text-[var(--ink)]"
              )}
            >
              {l.label}
            </Link>
          ))}
          <Link href="/tools" onClick={() => closeMenu(true)} className="btn btn-primary mt-2 w-full px-5 py-3 text-sm">
            Get started
          </Link>
        </nav>
      )}
    </header>
  );
}
