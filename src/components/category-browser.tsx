"use client";

import { useCallback, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import {
  SUBCATEGORY_LABELS,
  SUBCATEGORY_ORDER,
  matchesToolQuery,
  toolMatchesFilter,
  type CategoryFilter,
  TOOLS,
  type ToolCategory,
  type ToolSection,
} from "@/lib/tools";
import { ToolCard } from "@/components/tool-card";
import { clsx } from "clsx";

/**
 * Category-scoped tool discovery: search + subcategory filters over a single
 * section's live tools. Server-renders every card so all tool links are
 * crawlable; filtering is progressive enhancement.
 */
export function CategoryBrowser({ section }: { section: ToolSection }) {
  // The shared registry already ships with the card icons and search helpers.
  const tools = useMemo(() => TOOLS.filter(t => t.section === section && t.status === "live"), [section]);
  const [query, setQuery] = useState("");
  // A visitor can type into the server-rendered input before hydration.
  const captureInitialQuery = useCallback((input: HTMLInputElement | null) => {
    if (input?.value) setQuery(input.value);
  }, []);
  const [category, setCategory] = useState<ToolCategory | "all">("all");

  const subcats = useMemo(() => {
    const cats = new Set(tools.map((t) => t.category));
    return SUBCATEGORY_ORDER.filter((c) => cats.has(c));
  }, [tools]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filter: CategoryFilter = { section, category };
    return tools.filter((t) => {
      if (!toolMatchesFilter(t, filter)) return false;
      return matchesToolQuery(t, q);
    });
  }, [tools, query, category, section]);

  return (
    <div>
      <div className="relative mx-auto mb-5 max-w-xl">
        <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
        <input
          ref={captureInitialQuery}
          type="search"
          className="input !rounded-full !py-3 !pl-11 !pr-11"
          placeholder={`Search ${tools.length} tools…`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={`Search ${section} tools`}
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => setQuery("")}
            className="absolute right-3 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-[var(--muted)] transition-colors hover:bg-[var(--elevated)] hover:text-[var(--ink)]"
          >
            <X size={15} />
          </button>
        )}
      </div>

      {subcats.length > 1 && (
        <div className="-mx-5 mb-5 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
          <button
            type="button"
            onClick={() => setCategory("all")}
            aria-pressed={category === "all"}
            className={clsx("btn shrink-0 px-3.5 py-1.5 text-xs", category === "all" ? "btn-primary" : "btn-soft")}
          >
            All
          </button>
          {subcats.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              aria-pressed={category === c}
              className={clsx("btn shrink-0 px-3.5 py-1.5 text-xs", category === c ? "btn-primary" : "btn-soft")}
            >
              {SUBCATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
      )}

      <p className="mb-4 text-[15px] text-[var(--muted)]" aria-live="polite">
        {filtered.length} {filtered.length === 1 ? "tool" : "tools"}
        {category !== "all" ? ` in ${SUBCATEGORY_LABELS[category]}` : ""}
        {query.trim() ? ` matching “${query.trim()}”` : ""}
      </p>

      <div className="category-grid grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {filtered.map((t) => <ToolCard key={t.slug} tool={t} />)}
      </div>

      {filtered.length === 0 && (
        <div className="py-16 text-center">
          <p className="text-[var(--desc)]">
            No tools match “{query.trim() || "your filters"}”. Try a different search or clear the filters.
          </p>
          <button
            type="button"
            className="btn btn-soft mt-4 px-5 py-2.5 text-sm"
            onClick={() => { setQuery(""); setCategory("all"); }}
          >
            Clear search &amp; filters
          </button>
        </div>
      )}
    </div>
  );
}
