"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import * as Accordion from "@radix-ui/react-accordion";
import { ArrowRight, ShieldCheck, Zap, Infinity as InfinityIcon, MonitorSmartphone, ChevronDown, Search } from "lucide-react";
import { popularTools, TOOLS } from "@/lib/tools";
import { ToolCard } from "@/components/tool-card";
import { Reveal } from "@/components/reveal";

const FAQS = [
  { q: "Are my PDFs uploaded to a server?", a: "No. Every tool runs entirely in your browser using client-side libraries. Your files are read, processed and saved locally — they never touch the network after the page loads." },
  { q: "Is PDFNOVA really free?", a: "Yes — completely free, with no accounts, watermarks, file-size limits, or premium tiers." },
  { q: "Why did my file size not shrink when compressing?", a: "Compression works best on PDFs with large embedded images. If your file is mostly vector text it's likely already efficient — we always show exact before/after sizes." },
  { q: "Which image formats can I convert to PDF?", a: "JPG, JPEG, PNG and WebP are supported. You can mix formats, reorder images, rotate them, and control page size, orientation, margins and quality." },
  { q: "Can I use PDFNOVA on my phone?", a: "Absolutely. The site is fully responsive and touch-friendly on phones, tablets and desktops." },
  { q: "What happens to my files when I close the tab?", a: "They're gone. Nothing is uploaded or stored, so closing the tab removes every trace of your session." },
];

export default function HomePage() {
  const reduce = useReducedMotion();
  const popular = popularTools();

  return (
    <div>
      {/* HERO */}
      <section className="relative overflow-hidden px-5 pb-20 pt-24 text-center md:pt-32">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <motion.div
            className="absolute -left-24 top-24 h-72 w-72 rounded-full bg-[rgba(var(--secondary-rgb),0.18)] blur-3xl"
            animate={reduce ? {} : { x: [0, 30, 0], y: [0, -20, 0] }}
            transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            className="absolute -right-24 top-40 h-80 w-80 rounded-full bg-[rgba(var(--primary-rgb),0.14)] blur-3xl"
            animate={reduce ? {} : { x: [0, -40, 0], y: [0, 25, 0] }}
            transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
          />
        </div>

        <motion.p
          initial={reduce ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="label-mono"
        >
          Free · Private · In your browser
        </motion.p>
        <motion.h1
          initial={reduce ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.08 }}
          className="mx-auto mt-5 max-w-3xl font-display text-5xl font-semibold leading-[1.06] tracking-tight md:text-7xl"
        >
          Your PDFs. <em className="italic text-[var(--primary)]">Handled Beautifully.</em>
        </motion.h1>
        <motion.p
          initial={reduce ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.16 }}
          className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-[var(--muted)]"
        >
          Everything you need to convert, edit, compress and organize your PDFs. All in one simple place.
        </motion.p>
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.24 }}
          className="mt-9 flex flex-wrap items-center justify-center gap-3"
        >
          <Link href="/tools" className="btn btn-primary px-7 py-3.5 text-[15px]">
            Explore all tools <ArrowRight size={17} />
          </Link>
          <Link href="/tools/merge-pdf" className="btn btn-ghost px-7 py-3.5 text-[15px]">
            Merge a PDF
          </Link>
        </motion.div>
        <motion.p
          initial={reduce ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.4 }}
          className="mt-5 text-sm text-[var(--muted)]"
        >
          No sign-up · No uploads · No watermarks
        </motion.p>
      </section>

      {/* POPULAR TOOLS */}
      <section className="mx-auto max-w-6xl px-5 pb-24">
        <Reveal className="mb-10 text-center">
          <p className="label-mono">Popular tools</p>
          <h2 className="mt-3 font-display text-3xl font-semibold md:text-4xl">Everything you need,<br className="hidden md:block" /> nothing you don&apos;t.</h2>
        </Reveal>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {popular.map((t, i) => (
            <Reveal key={t.slug} delay={i * 0.06}>
              <ToolCard tool={t} index={i} />
            </Reveal>
          ))}
          <Reveal delay={popular.length * 0.06}>
            <Link href="/tools" className="card group flex h-full flex-col items-center justify-center gap-3 p-6 text-center transition-all duration-300 hover:-translate-y-1.5 hover:shadow-xl">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-[rgba(var(--accent-rgb),0.15)] text-[var(--accent)]">
                <Search size={22} />
              </span>
              <span className="font-display text-lg font-semibold">All {TOOLS.length} tools</span>
              <span className="text-sm text-[var(--muted)]">Browse the full toolkit →</span>
            </Link>
          </Reveal>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="border-y border-[var(--line)] bg-[var(--surface)] py-24">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal className="mb-14 text-center">
            <p className="label-mono">How it works</p>
            <h2 className="mt-3 font-display text-3xl font-semibold md:text-4xl">Three steps. Zero friction.</h2>
          </Reveal>
          <div className="grid gap-8 md:grid-cols-3">
            {[
              { n: "01", t: "Drop your file", d: "Drag a PDF or image into any tool — no upload, no account, no waiting room." },
              { n: "02", t: "Tune & transform", d: "Choose pages, order, size and settings with a clean, visual interface." },
              { n: "03", t: "Download instantly", d: "Get your finished file immediately. Everything stays on your device." },
            ].map((s, i) => (
              <Reveal key={s.n} delay={i * 0.1}>
                <div className="card h-full p-7">
                  <span className="font-display text-4xl font-semibold text-[var(--secondary)]">{s.n}</span>
                  <h3 className="mt-4 font-display text-xl font-semibold">{s.t}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{s.d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* WHY */}
      <section className="mx-auto max-w-6xl px-5 py-24">
        <Reveal className="mb-14 text-center">
          <p className="label-mono">Why PDFNOVA</p>
          <h2 className="mt-3 font-display text-3xl font-semibold md:text-4xl">Serious tools, effortless experience.</h2>
        </Reveal>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: ShieldCheck, t: "Private by default", d: "Files are processed locally in your browser. Nothing is uploaded, stored, or tracked." },
            { icon: Zap, t: "Instant results", d: "No queues and no waiting rooms. Drop a file and get your result in seconds." },
            { icon: InfinityIcon, t: "Free forever", d: "No accounts, watermarks, file limits, or premium tiers hiding features." },
            { icon: MonitorSmartphone, t: "Works everywhere", d: "Fully responsive — the same polished experience on any device." },
          ].map((f, i) => (
            <Reveal key={f.t} delay={i * 0.07}>
              <div className="card h-full p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
                <div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-[rgba(var(--accent-rgb),0.14)] text-[var(--accent)]">
                  <f.icon size={20} />
                </div>
                <h3 className="font-semibold">{f.t}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--muted)]">{f.d}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* PRIVACY */}
      <section className="mx-auto max-w-6xl px-5 pb-24">
        <Reveal>
          <div className="relative overflow-hidden rounded-3xl bg-[#2e2823] px-7 py-14 text-[#f5ebdd] md:px-14">
            <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-[rgba(var(--secondary-rgb),0.2)] blur-3xl" />
            <div className="relative grid gap-10 md:grid-cols-[1.4fr_1fr] md:items-center">
              <div>
                <p className="label-mono !text-[var(--secondary)]">Privacy &amp; security</p>
                <h2 className="mt-4 font-display text-3xl font-semibold md:text-4xl">Your documents stay yours.</h2>
                <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-[#f5ebdd]/75">
                  PDFNOVA is built on a simple promise: your files never leave your device. All processing
                  happens inside your browser using open-source libraries — there is no server receiving,
                  storing, or even seeing your PDFs. Close the tab and every trace is gone.
                </p>
                <ul className="mt-6 grid gap-2.5 text-sm text-[#f5ebdd]/85">
                  {["No file uploads to any server", "No accounts or personal data collected", "No tracking on your documents", "Works offline after first load"].map((x) => (
                    <li key={x} className="flex items-center gap-2.5"><span className="font-bold text-[var(--secondary)]">✓</span>{x}</li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-col items-center gap-4">
                <div className="grid h-28 w-28 place-items-center rounded-3xl border border-white/10 bg-white/5 text-[var(--secondary)]">
                  <ShieldCheck size={52} strokeWidth={1.4} />
                </div>
                <span className="rounded-full border border-[var(--secondary)] px-5 py-1.5 text-xs font-bold tracking-[0.25em] text-[var(--secondary)]">100% LOCAL</span>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-5 pb-28">
        <Reveal className="mb-10 text-center">
          <p className="label-mono">FAQ</p>
          <h2 className="mt-3 font-display text-3xl font-semibold md:text-4xl">Questions, answered.</h2>
        </Reveal>
        <Reveal>
          <Accordion.Root type="single" collapsible className="space-y-3">
            {FAQS.map((f) => (
              <Accordion.Item key={f.q} value={f.q} className="card overflow-hidden">
                <Accordion.Header>
                  <Accordion.Trigger className="group flex w-full items-center justify-between gap-4 px-6 py-5 text-left text-[15px] font-semibold transition-colors hover:text-[var(--primary)]">
                    {f.q}
                    <ChevronDown size={18} className="shrink-0 text-[var(--primary)] transition-transform duration-300 group-data-[state=open]:rotate-180" />
                  </Accordion.Trigger>
                </Accordion.Header>
                <Accordion.Content className="overflow-hidden px-6 pb-5 text-sm leading-relaxed text-[var(--muted)] data-[state=closed]:animate-[accordion-up_.25s_ease] data-[state=open]:animate-[accordion-down_.25s_ease]">
                  {f.a}
                </Accordion.Content>
              </Accordion.Item>
            ))}
          </Accordion.Root>
        </Reveal>
      </section>

      {/* CTA */}
      <section className="px-5 pb-28">
        <Reveal>
          <div className="card relative mx-auto max-w-4xl overflow-hidden px-8 py-16 text-center">
            <div aria-hidden className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-[rgba(var(--secondary-rgb),0.2)] blur-3xl" />
            <h2 className="relative font-display text-3xl font-semibold md:text-4xl">Ready to simplify your PDFs?</h2>
            <p className="relative mx-auto mt-4 max-w-md text-[var(--muted)]">Join thousands of people who handle their documents beautifully — free, forever.</p>
            <Link href="/tools" className="btn btn-primary relative mt-8 px-8 py-3.5 text-[15px]">
              Browse all tools <ArrowRight size={17} />
            </Link>
          </div>
        </Reveal>
      </section>
    </div>
  );
}
