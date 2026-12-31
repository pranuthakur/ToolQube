"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Search, X, Files, Image as ImageIcon, FileText, ArrowLeftRight, ArrowRight, Type, Sheet, Wrench, Code2, Music2, Video, Calculator, Palette, type LucideIcon } from "lucide-react";
import {
  TOOLS,
  SECTION_LABELS,
  SUBCATEGORY_LABELS,
  SECTION_ACCENT,
  liveSections,
  subcategoriesOf,
  resolveCatParam,
  matchesToolQuery,
  toolMatchesFilter,
  type ToolSection,
  type ToolCategory,
  type CategoryFilter,
} from "@/lib/tools";
import { ToolCard } from "@/components/tool-card";
import { ToolIcon } from "@/components/tool-icons";
import { SavedFiles } from "@/components/saved-files";
import { clsx } from "clsx";

const SECTION_ICONS: Record<ToolSection, LucideIcon> = {
  developer: Code2,
  audio: Music2,
  video: Video,
  calculator: Calculator,
  utility: Wrench,
  color: Palette,
  pdf: Files,
  image: ImageIcon,
  document: FileText,
  converter: ArrowLeftRight,
  text: Type,
  data: Sheet,
  utilities: Wrench,
};

// The card pseudo-elements reuse these paths. Keep inline SVG as the fallback.
const directoryMasks = (
  <svg aria-hidden="true" focusable="false" className="absolute size-0">
    <defs>
      {Array.from(new Set(TOOLS.map(tool => tool.icon)), icon => (
        <mask key={icon} id={`directory-icon-${icon}`} style={{ maskType: "alpha" }}>
          <ToolIcon icon={icon} size={20} />
        </mask>
      ))}
      <mask id="directory-arrow" style={{ maskType: "alpha" }}>
        <ArrowRight size={16} />
      </mask>
    </defs>
  </svg>
);

const directoryLinkProps = {
  // Keep links in natural tab order even on WebKit with link tabbing off.
  tabIndex: 0,
  onNavigate() {
    // Firefox can clamp native restoration to the shorter tool page before
    // React mounts the directory. Store only the offset on this history entry.
    history.replaceState({ ...history.state, directoryScrollY: window.scrollY }, "");
  },
};

function DirectoryGrid({ results }: { results: typeof TOOLS }) {
  const grid = useRef<HTMLDivElement>(null);
  const nodes = useRef<Element[] | null>(null);
  const [useMasks, setUseMasks] = useState(true);
  useEffect(() => {
    if (!CSS.supports("mask-image", "url(#directory-arrow)")) setUseMasks(false);
  }, []);

  // Keep React's child list constant. Filtering changes only which of these
  // ordered cards are attached, so restored links keep their original subtree.
  const cards = useMemo(() => TOOLS.map(tool => (
    <ToolCard key={tool.slug} tool={tool} linkProps={directoryLinkProps}
      iconMask={useMasks ? `url(#directory-icon-${tool.icon})` : undefined}
    />
  )), [useMasks]);

  useLayoutEffect(() => {
    const top = history.state?.directoryScrollY;
    if (typeof top === "number") {
      window.scrollTo({ top, behavior: "instant" });
      history.replaceState({ ...history.state, directoryScrollY: undefined }, "");
    }
  }, []);

  useLayoutEffect(() => {
    const root = grid.current;
    if (!root || (!nodes.current && results.length === TOOLS.length)) return;
    const ordered = nodes.current ??= Array.from(root.children);
    // Results are a subsequence of TOOLS. Walk backwards so the next visible
    // sibling is already in place. No geometry reads or moves of retained cards.
    let next: Element | null = null;
    let match = results.length - 1;
    for (let i = TOOLS.length - 1; i >= 0; i--) {
      const card = ordered[i];
      if (TOOLS[i] === results[match]) {
        if (card.parentNode !== root) root.insertBefore(card, next);
        next = card;
        match--;
      } else if (card.parentNode === root) {
        card.remove();
      }
    }
  }, [results]);

  return (
    <>
      {useMasks && directoryMasks}
      <div ref={grid} className={clsx("grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4", useMasks && "directory-masks")}>
        {cards}
      </div>
    </>
  );
}

export default function ToolsPage() {
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CategoryFilter>({ section: "all", category: "all" });

  // Deep links like /tools?cat=pdf or legacy /tools?cat=convert pre-select a filter
  // (e.g. homepage category cards, old bookmarks).
  useEffect(() => {
    // Users can type into the server-rendered field before React attaches.
    if (search.current?.value) setQuery(search.current.value);
    const param = new URLSearchParams(window.location.search).get("cat");
    if (param) setFilter(resolveCatParam(param));
  }, []);

  const liveCount = useMemo(() => TOOLS.filter((t) => t.status === "live").length, []);
  const sectionCounts = useMemo(() => {
    const counts = new Map<ToolSection, number>();
    for (const t of TOOLS) if (t.status === "live") counts.set(t.section, (counts.get(t.section) ?? 0) + 1);
    return counts;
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
      return matchesToolQuery(t, q);
    });
  }, [query, filter]);

  const selectSection = (s: ToolSection | "all") =>
    setFilter({ section: s, category: "all" });
  const selectCategory = (c: ToolCategory | "all") =>
    setFilter((f) => ({ ...f, category: c }));

  const filteredLive = filtered.filter((t) => t.status === "live").length;
  const filteredSoon = filtered.length - filteredLive;

  const activeLabel =
    filter.category !== "all"
      ? SUBCATEGORY_LABELS[filter.category]
      : filter.section !== "all"
        ? SECTION_LABELS[filter.section]
        : null;

  return (
    <div className="mx-auto max-w-6xl px-5 pb-16 pt-10">
      <header className="mb-6 text-center">
        <h1 className="font-sans text-3xl font-bold tracking-tight md:text-4xl">All tools</h1>
        <p className="mx-auto mt-2 max-w-lg text-base leading-relaxed text-[var(--desc)]">
          {liveCount} free tools — pick a category or search to find exactly what you need.
        </p>
      </header>

      <div className="relative mx-auto mb-5 max-w-xl">
        <Search size={17} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
        <input
          ref={search}
          className="input !rounded-full !py-3 !pl-11 !pr-11"
          placeholder="Search tools — try “merge”, “watermark”, “jpg”…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search tools"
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

      {/* Category nav: scrolls horizontally on small screens, wraps on desktop —
          scales cleanly to 11 categories without crowding. */}
      <div
        id="categories"
        className="-mx-5 mb-4 flex gap-2 overflow-x-auto px-5 pb-2 scroll-mt-24 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0"
      >
        <button
          onClick={() => selectSection("all")}
          aria-pressed={filter.section === "all"}
          className={clsx(
            "btn shrink-0 px-4 py-2 text-sm",
            filter.section === "all" ? "btn-primary" : "btn-soft"
          )}
        >
          All
        </button>
        {sections.map((s) => {
          const Icon = SECTION_ICONS[s];
          const active = filter.section === s;
          return (
            <button
              key={s}
              onClick={() => selectSection(s)}
              aria-pressed={active}
              className={clsx("btn shrink-0 gap-1.5 px-4 py-2", active ? "btn-primary" : "btn-soft")}
            >
              <span
                className={clsx(
                  "grid h-5 w-5 place-items-center rounded-md",
                  `cat-${SECTION_ACCENT[s]}`
                )}
              >
                <Icon size={12} aria-hidden />
              </span>
              {SECTION_LABELS[s]}
              <span aria-hidden className={clsx("text-xs font-semibold", active ? "text-white/80" : "text-[var(--muted)]")}>
                {sectionCounts.get(s) ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {subcats.length > 1 && (
        <div className="-mx-5 mb-5 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
          <button onClick={() => selectCategory("all")} aria-pressed={filter.category === "all"} className={clsx("btn shrink-0 px-3.5 py-1.5 text-xs", filter.category === "all" ? "btn-primary" : "btn-soft")}>All</button>
          {subcats.map((c) => (
            <button key={c} onClick={() => selectCategory(c)} aria-pressed={filter.category === c} className={clsx("btn shrink-0 px-3.5 py-1.5 text-xs", filter.category === c ? "btn-primary" : "btn-soft")}>
              {SUBCATEGORY_LABELS[c]}
            </button>
          ))}
        </div>
      )}

      <p className="mb-4 text-[15px] text-[var(--muted)]" aria-live="polite">
        {filteredLive} {filteredLive === 1 ? "tool" : "tools"}
        {filteredSoon > 0 ? ` · ${filteredSoon} coming soon` : ""}
        {activeLabel ? ` in ${activeLabel}` : ""}
        {query.trim() ? ` matching “${query.trim()}”` : ""}
        {filter.section !== "all" && (
          <>
            {" · "}
            <Link href={`/categories/${filter.section}`} className="font-medium text-[var(--primary)] hover:underline">
              Explore {SECTION_LABELS[filter.section]} →
            </Link>
          </>
        )}
      </p>

      <DirectoryGrid results={filtered} />

      {filtered.length === 0 && (
        <div className="py-16 text-center">
          <p className="text-[var(--desc)]">
            No tools match “{query.trim() || "your filters"}”. Try a different search or clear the filters.
          </p>
          <button
            className="btn btn-soft mt-4 px-5 py-2.5 text-sm"
            onClick={() => { setQuery(""); setFilter({ section: "all", category: "all" }); }}
          >
            Clear search &amp; filters
          </button>
        </div>
      )}

      <SavedFiles />
    </div>
  );
}
