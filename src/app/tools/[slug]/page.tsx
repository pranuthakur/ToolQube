import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Clock } from "lucide-react";
import { TOOLS, getTool, SECTION_LABELS, SUBCATEGORY_LABELS } from "@/lib/tools";
import { ToolRunner } from "@/components/tools/tool-runner";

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

  return (
    <div className="mx-auto max-w-4xl px-5 pb-24 pt-12">
      <Link href="/tools" className="mb-8 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--muted)] transition-colors hover:text-[var(--primary)]">
        <ArrowLeft size={15} /> All tools
      </Link>
      <header className="mb-10">
        <p className="label-mono">{SECTION_LABELS[tool.section]} · {SUBCATEGORY_LABELS[tool.category]}</p>
        <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight md:text-5xl">{tool.title}</h1>
        <p className="mt-4 max-w-xl text-[var(--muted)]">{tool.description}</p>
      </header>

      {tool.status === "live" ? (
        <div className="card p-6 md:p-8">
          <ToolRunner slug={slug} />
        </div>
      ) : (
        <div className="card flex flex-col items-center gap-4 p-14 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[var(--line)] text-[var(--muted)]">
            <Clock size={24} />
          </span>
          <h2 className="font-display text-2xl font-semibold">Coming soon</h2>
          <p className="max-w-sm text-sm text-[var(--muted)]">
            {tool.title} is on the way. We only ship tools that genuinely work — check back shortly.
          </p>
          <Link href="/tools" className="btn btn-primary mt-2 px-6 py-2.5 text-sm">Browse working tools</Link>
        </div>
      )}
    </div>
  );
}
