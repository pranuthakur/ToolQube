import { pageMetadata, PageSchema } from "@/components/page-seo";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Clock } from "lucide-react";
import { TOOLS, getTool, SECTION_LABELS, SUBCATEGORY_LABELS, SECTION_ACCENT } from "@/lib/tools";
import { getToolSeo } from "@/lib/seo/tool-seo";
import { SITE_NAME } from "@/lib/site";
import { ToolRunner } from "@/components/tools/tool-runner";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ToolSeoSections } from "@/components/tool-seo-sections";
import { RelatedTools } from "@/components/related-tools";
import { SeoInline } from "@/components/seo-inline";

export const dynamicParams = false;

export function generateStaticParams() {
  return TOOLS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool) return {};
  const seo = getToolSeo(slug);
  const seoTitle = seo?.seoTitle ?? tool.title;
  const seoDescription = seo?.metaDescription ?? tool.description;
  return pageMetadata(`/tools/${slug}`, `${seoTitle} · ${SITE_NAME}`, seoDescription, tool.status === "live");
}

export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool) notFound();
  const seo = tool.status === "live" ? getToolSeo(slug) : undefined;

  return (
    <div className="mx-auto max-w-4xl px-5 pb-20 pt-8">
      <PageSchema path={`/tools/${slug}`} name={tool.title} description={seo?.metaDescription ?? tool.description} tool={tool} />
      <Breadcrumbs
        className="mb-6"
        items={[
          { label: "Home", href: "/" },
          { label: "Tools", href: "/tools" },
          { label: SECTION_LABELS[tool.section], href: `/categories/${tool.section}` },
          { label: tool.title, href: `/tools/${tool.slug}` },
        ]}
      />
      <header className="mb-8">
        <p className={`label-mono inline-flex w-fit items-center rounded-full px-3 py-1 cat-${SECTION_ACCENT[tool.section]}`}>
          {SECTION_LABELS[tool.section]} · {SUBCATEGORY_LABELS[tool.category]}
        </p>
        <h1 className="mt-3 font-sans text-3xl font-bold tracking-tight md:text-4xl">{tool.title}</h1>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--desc)] md:text-lg">{tool.description}</p>
        {seo?.introduction && (
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-[var(--muted)]"><SeoInline text={seo.introduction} /></p>
        )}
      </header>

      {tool.status === "live" ? (
        <div className="card p-5 md:p-6">
          <ToolRunner slug={slug} />
        </div>
      ) : (
        <div className="card flex flex-col items-center gap-4 p-14 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[var(--line)] text-[var(--muted)]">
            <Clock size={24} />
          </span>
          <h2 className="font-sans text-2xl font-bold">Coming soon</h2>
          <p className="max-w-sm text-sm text-[var(--muted)]">
            {tool.title} is on the way. We only ship tools that genuinely work — check back shortly.
          </p>
          <Link href="/tools" className="btn btn-primary mt-2 px-6 py-2.5 text-sm">Browse working tools</Link>
        </div>
      )}
      {seo && <ToolSeoSections seo={seo} toolTitle={tool.title} />}
      {tool.status === "live" && <RelatedTools tool={tool} />}
    </div>
  );
}
