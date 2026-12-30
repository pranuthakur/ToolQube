import { pageMetadata, PageSchema } from "@/components/page-seo";
import type { Metadata } from "next";
import { liveTools } from "@/lib/tools";

const liveCount = liveTools().length;

const title = `ToolQube Features — ${liveCount} Free Online Tools`;
const description = `Browse every ToolQube feature: ${liveCount} free browser-based tools across 11 categories for PDFs, images, documents, audio, video, developers and calculators — private, no uploads.`;
export const metadata: Metadata = pageMetadata("/features", title, description);

export default function FeaturesPage() {
  const live = liveTools();
  return (
    <div className="mx-auto max-w-5xl px-5 pb-24 pt-16">
      <PageSchema path="/features" name={title} description={description} />
      <div>
        <p className="label-mono">Features</p>
        <h1 className="mt-3 font-sans text-3xl font-bold tracking-tight md:text-4xl">Built for how you actually work.</h1>
        <p className="mt-4 max-w-xl text-[var(--muted)]">
          {live.length} fully working tools, zero compromises on privacy or polish.
        </p>
      </div>
      <div className="feature-grid mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {live.map((t) => (
          <a key={t.slug} href={`/tools/${t.slug}`} className="card">
            <h3>{t.title}</h3>
            <p>{t.description}</p>
            <span>Try it →</span>
          </a>
        ))}
      </div>
    </div>
  );
}
