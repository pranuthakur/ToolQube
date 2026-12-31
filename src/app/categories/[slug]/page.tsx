import { pageMetadata, PageSchema } from "@/components/page-seo";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import {
  TOOLS,
  SECTION_LABELS,
  liveSections,
  type ToolSection,
} from "@/lib/tools";
import { CATEGORY_CONTENT, SECTION_META } from "@/lib/categories";
import { SITE_NAME } from "@/lib/site";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { CategoryBrowser } from "@/components/category-browser";

const SECTIONS = liveSections();

export const dynamicParams = false;

export function generateStaticParams() {
  return SECTIONS.map((slug) => ({ slug }));
}

function getCategory(slug: string): ToolSection | null {
  return (SECTIONS as string[]).includes(slug) && CATEGORY_CONTENT[slug as ToolSection]
    ? (slug as ToolSection)
    : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const section = getCategory(slug);
  if (!section) return {};
  const content = CATEGORY_CONTENT[section]!;
  const title = content.seoTitle;
  return pageMetadata(`/categories/${section}`, `${title} · ${SITE_NAME}`, content.description);
}

export default async function CategoryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const section = getCategory(slug);
  if (!section) notFound();

  const content = CATEGORY_CONTENT[section]!;
  const meta = SECTION_META[section];
  const Icon = meta.icon;
  const tools = TOOLS.filter((t) => t.section === section && t.status === "live");
  const label = SECTION_LABELS[section];
  const path = `/categories/${section}`;

  return (
    <div className="mx-auto max-w-6xl px-5 pb-20 pt-8">
      <PageSchema path={path} name={content.seoTitle} description={content.description} tools={tools} />
      <Breadcrumbs
        className="mb-6"
        items={[
          { label: "Home", href: "/" },
          { label: "Tools", href: "/tools" },
          { label, href: path },
        ]}
      />

      <header className="mb-8">
        <p className={`label-mono inline-flex items-center gap-2 rounded-full px-3 py-1 cat-${meta.accent}`}>
          <Icon size={13} aria-hidden />
          {label} · {tools.length} {tools.length === 1 ? "tool" : "tools"}
        </p>
        <h1 className="mt-3 font-sans text-3xl font-bold tracking-tight md:text-4xl">{content.seoTitle}</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[var(--desc)] md:text-lg">{content.intro}</p>
      </header>

      <CategoryBrowser section={section} />

      <section className="mt-14" aria-labelledby="category-overview">
        <h2 id="category-overview" className="font-sans text-2xl font-bold tracking-tight">
          About {label.toLowerCase()}
        </h2>
        <div className="mt-4 max-w-3xl space-y-4 text-[15px] leading-relaxed text-[var(--desc)]">
          {content.overview.map((p) => <p key={p.slice(0, 40)}>{p}</p>)}
        </div>
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="card p-5">
            <h2 className="text-[15px] font-semibold">Common uses</h2>
            <ul className="mt-3 space-y-2 text-[15px] leading-relaxed text-[var(--desc)]">
              {content.useCases.map((u) => (
                <li key={u} className="flex gap-2.5">
                  <span className="mt-0.5 font-bold text-[var(--primary)]" aria-hidden>✓</span>
                  {u}
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-5">
            <h2 className="text-[15px] font-semibold">Formats &amp; limits</h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[var(--desc)]">{content.formats}</p>
            <p className="mt-3 text-[15px] leading-relaxed text-[var(--muted)]">{content.limitations}</p>
          </div>
        </div>
      </section>

      <section className="mt-14" aria-labelledby="category-faq">
        <h2 id="category-faq" className="font-sans text-2xl font-bold tracking-tight">
          Frequently asked questions
        </h2>
        <div className="mt-4 max-w-3xl space-y-3">
          {content.faqs.map((f) => (
            <details key={f.q} className="card group p-5">
              <summary className="cursor-pointer list-none text-[15px] font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
                {f.q}
              </summary>
              <p className="mt-3 text-[15px] leading-relaxed text-[var(--desc)]">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <nav className="mt-14 flex flex-wrap items-center gap-3" aria-label="Category navigation">
        <Link href="/tools" className="btn btn-soft px-5 py-2.5 text-sm">
          Browse all tools
        </Link>
        <Link href={`/tools?cat=${section}`} className="btn btn-soft gap-1.5 px-5 py-2.5 text-sm">
          Filter the full directory <ArrowRight size={14} aria-hidden />
        </Link>
      </nav>
    </div>
  );
}
