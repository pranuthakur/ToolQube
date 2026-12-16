import type { Metadata } from "next";
import { Reveal } from "@/components/reveal";

export const metadata: Metadata = {
  title: "About",
  description: "ToolQube is a free, privacy-first toolkit for PDFs, images, text and documents that runs entirely in your browser.",
  alternates: { canonical: "/about" },
  openGraph: { url: "/about" },
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-24 pt-16">
      <Reveal>
        <p className="label-mono">About</p>
        <h1 className="mt-3 font-sans text-3xl font-bold tracking-tight md:text-4xl">Documents deserve better tools.</h1>
        <div className="card mt-10 space-y-5 p-8 text-[15px] leading-relaxed text-[var(--muted)]">
          <p>
            ToolQube started with a simple frustration: every "free" PDF tool on the internet wants your
            email, shows you ads, or quietly uploads your documents to a server you&apos;ll never read about.
          </p>
          <p>
            We believe the browser is powerful enough to do this work itself. Modern JavaScript can merge,
            split, rotate, compress and convert PDFs — and edit images, transform text and documents —
            entirely on your device, so why send private files anywhere at all?
          </p>
          <p>
            ToolQube is our answer: a fast, beautiful, genuinely free toolkit with a warm vintage soul.
            No accounts. No uploads. No fine print. Just your files, handled beautifully.
          </p>
        </div>
      </Reveal>
    </div>
  );
}
