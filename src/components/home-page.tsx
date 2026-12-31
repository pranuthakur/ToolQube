"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import * as Accordion from "@radix-ui/react-accordion";
import { ArrowRight, ShieldCheck, Zap, Infinity as InfinityIcon, MonitorSmartphone, ChevronDown, Search } from "lucide-react";
import { matchesToolQuery, popularTools, TOOLS, SECTION_LABELS, liveSections, type ToolSection } from "@/lib/tools";
import { SECTION_META } from "@/lib/categories";
import { ToolCard } from "@/components/tool-card";
import { HeroArt } from "@/components/hero-art";
import { Reveal, RevealGroup } from "@/components/reveal";

const FAQS = [
  { q: "Are my files uploaded to a server?", a: "No. Every tool runs entirely in your browser using client-side libraries. Your files are read and processed locally — they never touch the network after the page loads. Eligible PDFs and processed results may remain in your browser's local storage; you can view and delete them through Saved Files." },
  { q: "Is ToolQube really free?", a: "Yes — completely free, with no accounts, watermarks, or premium tiers." },
  { q: "Why did my file size not shrink when compressing?", a: "Compression works best on PDFs with large embedded images. If your file is mostly vector text it's likely already efficient — we always show exact before/after sizes." },
  { q: "Which image formats can I convert to PDF?", a: "JPG, JPEG, PNG and WebP are supported. You can mix formats, reorder images, rotate them, and control page size, orientation, margins and quality." },
  { q: "Can I use ToolQube on my phone?", a: "Absolutely. The site is fully responsive and touch-friendly on phones, tablets and desktops." },
  { q: "What happens to my files when I close the tab?", a: "Closing the tab does not clear local browser storage. Eligible PDFs and processed results may remain on your device until you delete them through Saved Files." },
];

export default function HomePage() {
  const hero = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = hero.current;
    if (!el || !("IntersectionObserver" in window)) return;
    let visible = false;
    const update = () => el.toggleAttribute("data-paused", !visible || document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    observer.observe(el);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const popular = popularTools();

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
  return (
    <RevealGroup>
      {/* HERO */}
      <section ref={hero} className="relative overflow-hidden px-5 pb-12 pt-14 md:pb-16 md:pt-20">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div
            className="hero-drift-left absolute -left-24 top-24 h-72 w-72 rounded-full bg-[rgba(var(--secondary-rgb),0.18)] blur-3xl"
          />
          <div
            className="hero-drift-right absolute -right-24 top-40 h-80 w-80 rounded-full bg-[rgba(var(--primary-rgb),0.14)] blur-3xl"
          />
        </div>

        <div className="relative mx-auto grid max-w-6xl items-center gap-10 lg:grid-cols-[1.02fr_0.98fr] lg:gap-6">
          {/* Keep the suggestion panel above the animated artwork on narrow screens. */}
          <div className="hero-in z-10 text-center lg:text-left">
            <p className="label-mono">
              Free · Private · In your browser
            </p>
            <h1 className="mx-auto mt-5 max-w-2xl font-display text-5xl font-semibold leading-[1.06] tracking-tight md:text-6xl lg:mx-0">
              Everything You Need. <em className="italic text-[var(--primary)]">One Powerful Toolkit.</em>
            </h1>
            <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-[var(--desc)] lg:mx-0">
              ToolQube brings together the most useful online tools — merge, split, compress, convert and
              organize PDFs, images, text and documents — all in one place. Free, private, running entirely in your browser.
            </p>

            <HomeSearch liveTools={liveTools} />

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
              <Link prefetch={false} href="/tools" className="btn btn-primary px-7 py-3.5 text-[15px]">
                Explore All Tools <ArrowRight size={17} />
              </Link>
              <Link prefetch={false} href="/tools#categories" className="btn btn-ghost px-7 py-3.5 text-[15px]">
                Discover Categories
              </Link>
            </div>
            <p className="mt-5 text-sm text-[var(--muted)]">
              No sign-up · No uploads · No watermarks
            </p>
          </div>

          <div className="hero-in mt-4 lg:mt-0">
            <HeroArt />
          </div>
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
                prefetch={false}
                href={`/categories/${c.cat}`}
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
              <ToolCard tool={t} />
            </Reveal>
          ))}
          <Reveal delay={popular.length * 0.06}>
            <Link prefetch={false} href="/tools" className="card group flex h-full flex-col items-center justify-center gap-3 p-5 text-center transition-all duration-300 hover:-translate-y-1 hover:shadow-lg">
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
              { n: "03", t: "Download instantly", d: "Get your finished file immediately. Processed results may be saved to local browser storage — manage them in Saved Files." },
            ].map((s, i) => (
              <Reveal key={s.n} delay={i * 0.1}>
                <div className="card h-full p-6">
                  <span className="font-sans text-3xl font-bold text-[var(--primary-strong)]">{s.n}</span>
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
            { icon: ShieldCheck, t: "Private by default", d: "Files are processed locally in your browser. Nothing is uploaded or tracked — eligible PDFs and results may remain in local browser storage and can be managed through Saved Files." },
            { icon: Zap, t: "Instant results", d: "No queues and no waiting rooms. Drop a file and get your result in seconds." },
            { icon: InfinityIcon, t: "Free forever", d: "No accounts, watermarks, or premium tiers hiding features." },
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
                  ToolQube is built on local processing: your files never leave your device. All processing
                  happens inside your browser using open-source libraries — there is no server receiving,
                  storing, or even seeing your files. Eligible PDFs and processed results may remain in
                  your browser's local storage; manage and delete them through Saved Files.
                </p>
                <ul className="mt-6 grid gap-2.5 text-sm text-[#eef1f6]/85">
                  {["No file uploads to any server", "No accounts or personal data collected", "No tracking on your documents", "Some already-loaded tools may work offline; loading additional tools or assets can require an internet connection"].map((x) => (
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
            <Link prefetch={false} href="/tools" className="btn btn-primary relative mt-8 px-8 py-3.5 text-[15px]">
              Browse all tools <ArrowRight size={17} />
            </Link>
          </div>
        </Reveal>
      </section>
    </RevealGroup>
  );
}

function HomeSearch({ liveTools }: { liveTools: typeof TOOLS }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  // Pick up input entered while the server-rendered form waited for React.
  useEffect(() => {
    const el = input.current;
    if (el?.value) {
      setQuery(el.value);
      setSearchOpen(document.activeElement === el);
    }
  }, []);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches: typeof TOOLS = [];
    if (!q) return matches;
    for (const tool of liveTools) {
      if (matchesToolQuery(tool, q)) matches.push(tool);
      if (matches.length === 6) break;
    }
    return matches;
  }, [query, liveTools]);
  const showPanel = searchOpen && query.trim().length > 0;

  const goSearch = (slug?: string) => router.push(slug ? `/tools/${slug}` : "/tools");

  return (
    <div
      className="relative z-10 mx-auto mt-8 max-w-xl lg:mx-0"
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
            ref={input}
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
    </div>
  );
}
