import Link from "next/link";
import { ChevronRight, Home } from "lucide-react";
import { SITE_URL } from "@/lib/site";

export interface BreadcrumbItem {
  label: string;
  /** Site-relative path used for navigation and the JSON-LD item URL. The last item always renders as non-clickable text. */
  href?: string;
}

/**
 * Accessible breadcrumb trail with BreadcrumbList JSON-LD.
 * Server-rendered; safe to use from server or client components.
 */
export function Breadcrumbs({ items, className = "" }: { items: BreadcrumbItem[]; className?: string }) {
  if (items.length === 0) return null;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.label,
      ...(item.href ? { item: `${SITE_URL}${item.href}` } : {}),
    })),
  };
  // Escape "<" so a label can never terminate the script element early.
  const json = JSON.stringify(jsonLd).replace(/</g, "\\u003c");

  return (
    <div className={className}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
          {items.map((item, index) => {
            const current = index === items.length - 1;
            const body = (
              <>
                {index === 0 && <Home size={14} className="shrink-0" aria-hidden="true" />}
                <span className="truncate">{item.label}</span>
              </>
            );
            return (
              <li key={`${item.label}-${index}`} className="flex min-w-0 items-center gap-1.5">
                {index > 0 && (
                  <ChevronRight size={14} className="shrink-0 text-[var(--muted)]" aria-hidden="true" />
                )}
                {current || !item.href ? (
                  <span aria-current="page" className="flex min-w-0 items-center gap-1.5 font-medium text-[var(--ink)]">
                    {body}
                  </span>
                ) : (
                  <Link
                    href={item.href}
                    className="flex min-w-0 items-center gap-1.5 text-[var(--muted)] transition-colors hover:text-[var(--primary)]"
                  >
                    {body}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </div>
  );
}
