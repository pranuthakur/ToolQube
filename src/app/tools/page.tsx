"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  TOOLS,
  SECTION_LABELS,
  SUBCATEGORY_LABELS,
  liveSections,
  subcategoriesOf,
  resolveCatParam,
  toolMatchesFilter,
  type ToolSection,
  type ToolCategory,
  type CategoryFilter,
} from "@/lib/tools";
import { ToolCard } from "@/components/tool-card";
import { SavedFiles } from "@/components/saved-files";
import { cn } from "@/lib/utils";

export default function ToolsPage() {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CategoryFilter>({ section: "all", category: "all" });

  // Deep links like /tools?cat=pdf or legacy /tools?cat=convert pre-select a filter
  // (e.g. homepage category cards, old bookmarks).
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("cat");
    setFilter(resolveCatParam(param));
  }, []);

  const sections = useMemo(() => liveSections(), []);
  const subcats = useMemo(
    () => (filter.section === "all" ? [] : subcategoriesOf(filter.section)),
    [filter.section]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TOOLS.filter((t) => {
      if (!toolMatchesFilter(t, filter)) return false;
      if (!q) return true;
      return [t.title, t.short, t.description, ...t.keywords].join(" ").toLowerCase().includes(q);
    });
  }, [query, filter]);

  const selectSection = (s: ToolSection | "all") =>
    setFilter({ section: s, category: "all" });
  const selectCategory = (c: ToolCategory | "all") =>
    setFilter((f) => ({ ...f, category: c }));

  return (
    <div className="mx-auto max-w-6xl px-5 pb-24 pt-14">
      <header className="mb-10 text-center">
        <p className="label-mono">All tools</p>
        <h1 className="mt-3 font-display text-4xl font-semibold md:text-5xl">The ToolQube toolkit</h1>
        <p className="mx-auto mt-4 max-w-lg text-[var(--muted)]">
          {TOOLS.filter((t) => t.status === "live").length} working tools and growing — all free, all private.
        </p>
      </header>

      <div className="relative mx-auto mb-8 max-w-xl">
        <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
        <input
          className="input !rounded-full !py-3.5 !pl-11"
          placeholder="Search tools — try “merge”, “watermark”, “jpg”…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search tools"
        />
      </div>

      <div id="categories" className="mb-3 flex flex-wrap justify-center gap-2 scroll-mt-24">
        <button onClick={() => selectSection("all")} className={cn("btn px-4 py-2 text-sm", filter.section === "all" ? "btn-primary" : "btn-soft")}>All</button>
        {sections.map((s) => (
          <button key={s} onClick={() => selectSection(s)} className={cn("btn px-4 py-2 text-sm", filter.section === s ? "btn-primary" : "btn-soft")}>
            {SECTION_LABELS[s]}
          </button>
        ))}
      </div>

      {subcats.length > 1 && (
        <div className="mb-6 flex flex-wrap justify-center gap-2">
          <button onClick={() => selectCategory("all")} className={cn("btn px-3.5 py-1.5 text-xs", filter.category === "all" ? "btn-primary" : "btn-soft")}>All</button>
          {subcats.map((c) => (
            <button key={c} onClick={() => selectCategory(c)} className={cn("btn px-3.5 py-1.5 text-xs", filter.category === c ? "btn-primary" : "btn-soft")}>
              {SUBCATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((t, i) => <ToolCard key={t.slug} tool={t} index={i} />)}
      </div>

      {filtered.length === 0 && (
        <p className="py-16 text-center text-[var(--muted)]">No tools match “{query}”. Try another search.</p>
      )}

      <SavedFiles />
    </div>
  );
}
