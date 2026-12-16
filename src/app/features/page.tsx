import type { Metadata } from "next";
import Link from "next/link";
import { liveTools } from "@/lib/tools";
import { Reveal } from "@/components/reveal";

export const metadata: Metadata = {
  title: "Features",
  description: "Everything ToolQube offers — private, instant, browser-based PDF, image, text and document tools.",
  alternates: { canonical: "/features" },
  openGraph: { url: "/features" },
};

export default function FeaturesPage() {
  const live = liveTools();
  return (
    <div className="mx-auto max-w-5xl px-5 pb-24 pt-16">
      <Reveal>
        <p className="label-mono">Features</p>
        <h1 className="mt-3 font-sans text-3xl font-bold tracking-tight md:text-4xl">Built for how you actually work.</h1>
        <p className="mt-4 max-w-xl text-[var(--muted)]">
          {live.length} fully working tools, zero compromises on privacy or polish.
        </p>
      </Reveal>
      <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {live.map((t, i) => (
          <Reveal key={t.slug} delay={i * 0.05}>
            <Link href={`/tools/${t.slug}`} className="card group flex h-full flex-col p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
              <h3 className="font-sans text-base font-semibold group-hover:text-[var(--primary)]">{t.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-[var(--muted)]">{t.description}</p>
              <span className="mt-4 text-sm font-semibold text-[var(--primary)]">Try it →</span>
            </Link>
          </Reveal>
        ))}
      </div>
    </div>
  );
}
