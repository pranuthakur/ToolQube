import Link from "next/link";
import { Fragment, type ReactNode } from "react";

/**
 * Renders authored SEO text with optional inline internal links written as
 * `[Anchor text](/tools/slug)`. Only `/tools/{live-slug}` targets are
 * emitted as links; anything else stays literal text. Server-safe, no
 * arbitrary HTML — the records are trusted authored content.
 */
const INLINE_LINK = /\[([^\]]+)\]\(\/tools\/([a-z0-9]+(?:-[a-z0-9]+)*)\)/g;

export function SeoInline({ text }: { text: string }): ReactNode {
  const parts: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(INLINE_LINK)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push(<Fragment key={key++}>{text.slice(last, idx)}</Fragment>);
    parts.push(
      <Link
        key={key++}
        href={`/tools/${m[2]}`}
        className="seo-link font-medium text-[var(--primary-strong)] underline decoration-[var(--primary-strong)]/40 underline-offset-2 transition-colors hover:decoration-[var(--primary-strong)]"
      >
        {m[1]}
      </Link>,
    );
    last = idx + m[0].length;
  }
  if (last < text.length) parts.push(<Fragment key={key++}>{text.slice(last)}</Fragment>);
  // Single wrapper element: callers place this inside flex containers
  // (use-case list items), where bare fragments would become unwrappable
  // flex items and overflow narrow viewports.
  return <span className="min-w-0">{parts}</span>;
}
