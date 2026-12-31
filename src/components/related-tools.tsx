import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { Tool } from "@/lib/tools";
import { SECTION_ACCENT, SECTION_LABELS } from "@/lib/tools";
import { getRelatedPicks } from "@/lib/seo/tool-relationships";
import { ToolIcon } from "@/components/tool-icons";
import { cn } from "@/lib/utils";

/**
 * Server-rendered related-tools section. Pure HTML anchors — crawlable
 * without JavaScript, no client bundle cost, deterministic ordering.
 */
export function RelatedTools({ tool }: { tool: Tool }) {
  const picks = getRelatedPicks(tool.slug);
  if (picks.length === 0) return null;
  return (
    <section className="mt-8" aria-labelledby="related-tools">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xl font-semibold" id="related-tools">Related tools</h2>
        <Link
          href={`/categories/${tool.section}`}
          className="inline-flex items-center gap-1 text-sm font-medium text-[var(--primary-strong)] transition-colors hover:underline"
        >
          Explore more {SECTION_LABELS[tool.section]}
          <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {picks.map(({ tool: candidate, reason }) => (
          <Link
            key={candidate.slug}
            href={`/tools/${candidate.slug}`}
            className="rel-card group flex h-full flex-col gap-3 p-4"
          >
            <div className="flex items-start gap-3">
              <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", `cat-${SECTION_ACCENT[candidate.section]}`)}>
                <ToolIcon icon={candidate.icon} size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-semibold leading-snug">{candidate.title}</h3>
                <p className="mt-0.5 text-xs text-[var(--muted)]">{reason}</p>
              </div>
              <ArrowRight
                size={15}
                aria-hidden
                className="mt-1 shrink-0 text-[var(--muted)] transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--primary-strong)]"
              />
            </div>
            <p className="line-clamp-2 text-sm leading-relaxed text-[var(--desc)]">{candidate.short}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
