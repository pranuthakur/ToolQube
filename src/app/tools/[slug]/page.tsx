import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Clock } from "lucide-react";
import { TOOLS, getTool, SECTION_LABELS, SUBCATEGORY_LABELS, SECTION_ACCENT } from "@/lib/tools";
import { ToolRunner } from "@/components/tools/tool-runner";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ToolCard } from "@/components/tool-card";

const expansionSections = new Set(["developer", "audio", "video", "calculator", "utility", "color"]);

export function generateStaticParams() {
  return TOOLS.map((t) => ({ slug: t.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool) return {};
  return {
    title: tool.title,
    description: tool.description,
    alternates: { canonical: `/tools/${slug}` },
    openGraph: {
      title: `${tool.title} · ToolQube`,
      description: tool.description,
      url: `/tools/${slug}`,
      images: [{ url: "/icon-512.png", width: 512, height: 512 }],
    },
  };
}

export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool) notFound();
  const related = expansionSections.has(tool.section) ? TOOLS.filter((candidate) =>
    candidate.status === "live" && candidate.section === tool.section && candidate.slug !== slug,
  ).sort((a, b) => Number(b.category === tool.category) - Number(a.category === tool.category)).slice(0, 3) : [];

  return (
    <div className="mx-auto max-w-4xl px-5 pb-20 pt-8">
      <Breadcrumbs
        className="mb-6"
        items={[
          { label: "Home", href: "/" },
          { label: "Tools", href: "/tools" },
          { label: SECTION_LABELS[tool.section], href: `/tools?cat=${tool.section}` },
          { label: tool.title, href: `/tools/${tool.slug}` },
        ]}
      />
      <header className="mb-8">
        <p className={`label-mono inline-flex w-fit items-center rounded-full px-3 py-1 cat-${SECTION_ACCENT[tool.section]}`}>
          {SECTION_LABELS[tool.section]} · {SUBCATEGORY_LABELS[tool.category]}
        </p>
        <h1 className="mt-3 font-sans text-3xl font-bold tracking-tight md:text-4xl">{tool.title}</h1>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--desc)] md:text-lg">{tool.description}</p>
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
      {related.length > 0 && (
        <section className="mt-8" aria-labelledby="related-tools">
          <h2 className="mb-4 text-xl font-semibold" id="related-tools">Related tools</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((candidate) => <ToolCard key={candidate.slug} tool={candidate} />)}
          </div>
        </section>
      )}
    </div>
  );
}
