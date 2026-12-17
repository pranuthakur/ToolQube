"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import * as Accordion from "@radix-ui/react-accordion";
import { ArrowRight, ShieldCheck, Zap, Infinity as InfinityIcon, MonitorSmartphone, ChevronDown, Search, Layers, Minimize2, ArrowLeftRight, PenLine, Wrench, Code2, Music2, Video, Calculator, Palette, type LucideIcon } from "lucide-react";
import { popularTools, TOOLS, SECTION_LABELS, SECTION_ACCENT, liveSections, type ToolSection } from "@/lib/tools";
import { ToolCard } from "@/components/tool-card";
import { HeroArt } from "@/components/hero-art";
import { Reveal } from "@/components/reveal";

const SECTION_META: Record<ToolSection, { icon: LucideIcon; blurb: string; accent: string }> = {
  developer: { icon: Code2, blurb: "Format source and inspect developer data.", accent: SECTION_ACCENT.developer },
  audio: { icon: Music2, blurb: "Trim, adjust and visualize audio locally.", accent: SECTION_ACCENT.audio },
  video: { icon: Video, blurb: "Inspect local videos and export still frames.", accent: SECTION_ACCENT.video },
  calculator: { icon: Calculator, blurb: "Solve scientific, percentage and calendar calculations.", accent: SECTION_ACCENT.calculator },
  utility: { icon: Wrench, blurb: "Generate passwords and QR codes locally.", accent: SECTION_ACCENT.utility },
  color: { icon: Palette, blurb: "Create and export coordinated color palettes.", accent: SECTION_ACCENT.color },
  pdf: {
    icon: Layers,
    blurb: "Merge, split, reorder, rotate, optimize and secure PDFs.",
    accent: SECTION_ACCENT.pdf,
  },
  image: {
    icon: MonitorSmartphone,
    blurb: "Resize, convert and enhance your images.",
    accent: SECTION_ACCENT.image,
  },
  document: {
    icon: PenLine,
    blurb: "Work with documents across formats.",
    accent: SECTION_ACCENT.document,
  },
  converter: {
    icon: ArrowLeftRight,
    blurb: "Convert between PDFs, images, spreadsheets and more.",
    accent: SECTION_ACCENT.converter,
  },
  text: {
    icon: Minimize2,
    blurb: "Extract and manipulate text from any document.",
    accent: SECTION_ACCENT.text,
  },
  data: {
    icon: Layers,
    blurb: "Turn documents into clean, structured data.",
    accent: SECTION_ACCENT.data,
  },
  utilities: {
    icon: ShieldCheck,
    blurb: "Handy everyday helpers.",
    accent: SECTION_ACCENT.utilities,
  },
};

const FAQS = [
  { q: "Are my files uploaded to a server?", a: "No. Every tool runs entirely in your browser using client-side libraries. Your files are read, processed and saved locally — they never touch the network after the page loads." },
  { q: "Is ToolQube really free?", a: "Yes — completely free, with no accounts, watermarks, file-size limits, or premium tiers." },
  { q: "Why did my file size not shrink when compressing?", a: "Compression works best on PDFs with large embedded images. If your file is mostly vector text it's likely already efficient — we always show exact before/after sizes." },
  { q: "Which image formats can I convert to PDF?", a: "JPG, JPEG, PNG and WebP are supported. You can mix formats, reorder images, rotate them, and control page size, orientation, margins and quality." },
  { q: "Can I use ToolQube on my phone?", a: "Absolutely. The site is fully responsive and touch-friendly on phones, tablets and desktops." },
  { q: "What happens to my files when I close the tab?", a: "They're gone. Nothing is uploaded or stored, so closing the tab removes every trace of your session." },
];

export default function HomePage() {
  const reduce = useReducedMotion();
  const router = useRouter();
  const popular = popularTools();

  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const liveTools = useMemo(() => TOOLS.filter((t) => t.status === "live"), []);
  const categories = useMemo(() => {
    const counts = new Map<ToolSection, number>();
    for (const t of TOOLS) if (t.status === "live") counts.set(t.section, (counts.get(t.section) ?? 0) + 1);
    return liveSections().map((sec) => ({
      cat: sec,
      count: counts.get(sec) ?? 0,
      meta: SECTION_META[sec],
    }));
  }, []);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return liveTools
      .filter((t) => [t.title, t.short, t.description, ...t.keywords].join(" ").toLowerCase().includes(q))
      .slice(0, 6);
  }, [query, liveTools]);
  const showPanel = searchOpen && query.trim().length > 0;

  const goSearch = (slug?: string) => router.push(slug ? `/tools/${slug}` : "/tools");

  return (
    <div>
      {/* HERO */}
      <section className="relative overflow-hidden px-5 pb-12 pt-14 md:pb-16 md:pt-20">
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

        <div className="relative mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-[1.02fr_0.98fr] lg:gap-6">
          <div className="text-center lg:text-left">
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
              className="mx-auto mt-5 max-w-2xl font-display text-5xl font-semibold leading-[1.06] tracking-tight md:text-6xl lg:mx-0"
            >
              Everything You Need. <em className="italic text-[var(--primary)]">One Powerful Toolkit.</em>
            </motion.h1>
            <motion.p
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.16 }}
              className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-[var(--desc)] lg:mx-0"
            >
              ToolQube brings together the most useful online tools — merge, split, compress, convert and
              organize PDFs, images, text and documents — all in one place. Free, private, running entirely in your browser.
            </motion.p>

            {/* tool search */}
            <motion.div
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.22 }}
              className="relative mx-auto mt-8 max-w-xl lg:mx-0"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget)) setSearchOpen(false);
              }}
            >
              <form
                role="search"
                onSubmit={(e) => {
                  e.preventDefault();
                  goSearch(results[0]?.slug);
                }}
              >
                <div className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--elevated)] p-2 pl-5 shadow-lg shadow-[rgba(var(--ink-rgb),0.08)] transition-shadow focus-within:shadow-xl focus-within:shadow-[rgba(var(--primary-rgb),0.15)]">
                  <Search size={18} className="shrink-0 text-[var(--muted)]" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSearchOpen(true);
                    }}
                    onFocus={() => setSearchOpen(true)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setSearchOpen(false);
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    placeholder="Search tools — try “merge”, “watermark”, “jpg”…"
                    aria-label="Search tools"
                    className="w-full bg-transparent py-2.5 text-[15px] outline-none placeholder:text-[var(--muted)]"
                  />
                  <button type="submit" className="btn btn-primary shrink-0 rounded-full px-5 py-2.5 text-sm">
                    Search
                  </button>
                </div>
              </form>
              {showPanel && (
                <div className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--elevated)] shadow-xl">
                  {results.length > 0 ? (
                    results.map((t) => (
                      <button
                        key={t.slug}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => goSearch(t.slug)}
                        className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-sm transition-colors hover:bg-[rgba(var(--ink-rgb),0.05)]"
                      >
                        <span className="font-semibold">{t.title}</span>
                        <span className="text-xs text-[var(--muted)]">{t.short}</span>
                      </button>
                    ))
                  ) : (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => goSearch()}
                      className="w-full px-5 py-3.5 text-left text-sm text-[var(--muted)] transition-colors hover:bg-[rgba(var(--ink-rgb),0.05)]"
                    >
                      No tools match “{query.trim()}” — <span className="font-semibold text-[var(--primary)]">browse all tools →</span>
                    </button>
                  )}
                </div>
              )}
            </motion.div>

            <motion.div
              initial={reduce ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.3 }}
              className="mt-7 flex flex-wrap items-center justify-center gap-3 lg:justify-start"
            >
              <Link href="/tools" className="btn btn-primary px-7 py-3.5 text-[15px]">
                Explore All Tools <ArrowRight size={17} />
              </Link>
              <Link href="/tools#categories" className="btn btn-ghost px-7 py-3.5 text-[15px]">
                Discover Categories
              </Link>
            </motion.div>
            <motion.p
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.6, delay: 0.42 }}
              className="mt-5 text-sm text-[var(--muted)]"
            >
              No sign-up · No uploads · No watermarks
            </motion.p>
          </div>

          <motion.div
            initial={reduce ? false : { opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.2 }}
            className="mt-4 lg:mt-0"
          >
            <HeroArt />
          </motion.div>
        </div>
      </section>

      {/* EXPLORE BY CATEGORY */}
      <section className="mx-auto max-w-6xl px-5 pb-16 md:pb-20">
        <Reveal className="mb-8 text-center">
          <p className="label-mono">Browse by category</p>
          <h2 className="mt-3 font-sans text-2xl font-bold tracking-tight md:text-3xl">Explore by category</h2>
          <p className="mx-auto mt-3 max-w-lg text-[15px] leading-relaxed text-[var(--desc)] md:text-base">
            {liveTools.length} live tools across {categories.length} categories. Jump straight to the kind of tool you need — every category, every tool, one place.
          </p>
        </Reveal>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((c, i) => (
            <Reveal key={c.cat} delay={i * 0.06}>
              <Link
                href={`/tools?cat=${c.cat}`}
                className="card group flex h-full flex-col p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
              >
                <span className={`mb-4 grid h-11 w-11 place-items-center rounded-xl ${`cat-${c.meta.accent}`}`}>
                  <c.meta.icon size={20} />
                </span>
                <h3 className="text-[17px] font-semibold transition-colors group-hover:text-[var(--primary)]">
                  {SECTION_LABELS[c.cat]}
                </h3>
                <p className="mt-1.5 flex-1 text-[15px] leading-relaxed text-[var(--desc)]">{c.meta.blurb}</p>
                <div className="mt-5 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--muted)]">
                    {c.count} {c.count === 1 ? "tool" : "tools"}
                  </span>
                  <ArrowRight size={16} className="text-[var(--primary)] transition-transform duration-300 group-hover:translate-x-1" />
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>

      {/* POPULAR TOOLS */}
      <section className="mx-auto max-w-6xl px-5 pb-16 md:pb-20">
        <Reveal className="mb-8 text-center">
          <p className="label-mono">Popular tools</p>
          <h2 className="mt-3 font-sans text-2xl font-bold tracking-tight md:text-3xl">Everything you need,<br className="hidden md:block" /> nothing you don&apos;t.</h2>
        </Reveal>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {popular.map((t, i) => (
            <Reveal key={t.slug} delay={i * 0.06}>
              <ToolCard tool={t} index={i} />
            </Reveal>
          ))}
          <Reveal delay={popular.length * 0.06}>
            <Link href="/tools" className="card group flex h-full flex-col items-center justify-center gap-3 p-5 text-center transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-[var(--elevated)] text-[var(--accent)]">
                <Search size={20} />
              </span>
              <span className="text-[15px] font-semibold">All {liveTools.length} tools</span>
              <span className="text-[15px] text-[var(--desc)]">Browse the full toolkit →</span>
            </Link>
          </Reveal>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="border-y border-[var(--line)] bg-[var(--surface)] py-16">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal className="mb-10 text-center">
            <p className="label-mono">How it works</p>
            <h2 className="mt-3 font-sans text-2xl font-bold tracking-tight md:text-3xl">Three steps. Zero friction.</h2>
          </Reveal>
          <div className="grid gap-6 md:grid-cols-3">
            {[
              { n: "01", t: "Drop your file", d: "Drag a PDF or image into any tool — no upload, no account, no waiting room." },
              { n: "02", t: "Tune & transform", d: "Choose pages, order, size and settings with a clean, visual interface." },
              { n: "03", t: "Download instantly", d: "Get your finished file immediately. Everything stays on your device." },
            ].map((s, i) => (
              <Reveal key={s.n} delay={i * 0.1}>
                <div className="card h-full p-6">
                  <span className="font-sans text-3xl font-bold text-[var(--secondary)]">{s.n}</span>
                  <h3 className="mt-3 text-lg font-semibold">{s.t}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--desc)]">{s.d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* WHY */}
      <section className="mx-auto max-w-6xl px-5 py-16">
        <Reveal className="mb-10 text-center">
          <p className="label-mono">Why ToolQube</p>
          <h2 className="mt-3 font-sans text-2xl font-bold tracking-tight md:text-3xl">Serious tools, effortless experience.</h2>
        </Reveal>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: ShieldCheck, t: "Private by default", d: "Files are processed locally in your browser. Nothing is uploaded, stored, or tracked." },
            { icon: Zap, t: "Instant results", d: "No queues and no waiting rooms. Drop a file and get your result in seconds." },
            { icon: InfinityIcon, t: "Free forever", d: "No accounts, watermarks, file limits, or premium tiers hiding features." },
            { icon: MonitorSmartphone, t: "Works everywhere", d: "Fully responsive — the same polished experience on any device." },
          ].map((f, i) => (
            <Reveal key={f.t} delay={i * 0.07}>
              <div className="card h-full p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
                <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl bg-[var(--elevated)] text-[var(--accent)]">
                  <f.icon size={19} />
                </div>
                <h3 className="text-[15px] font-semibold">{f.t}</h3>
                <p className="mt-1 text-[15px] leading-relaxed text-[var(--desc)]">{f.d}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* PRIVACY */}
      <section className="mx-auto max-w-6xl px-5 pb-16 md:pb-20">
        <Reveal>
          <div className="relative overflow-hidden rounded-3xl bg-[#1d2433] px-7 py-12 text-[#eef1f6] md:px-14 md:py-14">
            <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-[rgba(var(--secondary-rgb),0.2)] blur-3xl" />
            <div className="relative grid gap-10 md:grid-cols-[1.4fr_1fr] md:items-center">
              <div>
                <p className="label-mono !text-[var(--secondary)]">Privacy &amp; security</p>
                <h2 className="mt-4 font-sans text-2xl font-bold tracking-tight md:text-3xl">Your documents stay yours.</h2>
                <p className="mt-4 max-w-lg text-[15px] leading-relaxed text-[#eef1f6]/75">
                  ToolQube is built on a simple promise: your files never leave your device. All processing
                  happens inside your browser using open-source libraries — there is no server receiving,
                  storing, or even seeing your files. Close the tab and every trace is gone.
                </p>
                <ul className="mt-6 grid gap-2.5 text-sm text-[#eef1f6]/85">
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
      <section className="mx-auto max-w-3xl px-5 pb-20">
        <Reveal className="mb-8 text-center">
          <p className="label-mono">FAQ</p>
          <h2 className="mt-3 font-sans text-2xl font-bold tracking-tight md:text-3xl">Questions, answered.</h2>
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
      <section className="px-5 pb-20">
        <Reveal>
          <div className="card relative mx-auto max-w-4xl overflow-hidden px-8 py-14 text-center">
            <div aria-hidden className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full bg-[rgba(var(--secondary-rgb),0.15)] blur-3xl" />
            <h2 className="relative font-sans text-2xl font-bold tracking-tight md:text-3xl">Ready to simplify your files?</h2>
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
