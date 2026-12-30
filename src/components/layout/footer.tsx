import Link from "next/link";
import { LogoMark } from "@/components/logo";
import { TOOLS, SECTION_LABELS, SECTION_ORDER } from "@/lib/tools";

export function Footer() {
  const live = TOOLS.filter((t) => t.status === "live");
  const liveSections = SECTION_ORDER.filter((s) => live.some((t) => t.section === s));
  return (
    <footer className="mt-24 border-t border-[var(--line)] bg-[var(--surface)]">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div>
          <div className="flex items-center gap-2.5">
            <LogoMark className="h-8 w-8" />
            <span className="font-display text-lg font-bold">
              Tool<span className="text-[var(--primary)]">Qube</span>
            </span>
          </div>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-[var(--muted)]">
            Everything You Need. One Powerful Toolkit. Free, private tools that run entirely in your browser.
          </p>
        </div>
        <div>
          <h3 className="label-mono mb-4">Popular tools</h3>
          <ul className="space-y-2.5 text-sm">
            {live.slice(0, 6).map((t) => (
              <li key={t.slug}>
                <Link href={`/tools/${t.slug}`} className="text-[var(--muted)] transition-colors hover:text-[var(--primary)]">
                  {t.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="label-mono mb-4">Company</h3>
          <ul className="space-y-2.5 text-sm">
            <li><Link href="/" className="text-[var(--muted)] transition-colors hover:text-[var(--primary)]">Home</Link></li>
            <li><Link href="/tools" className="text-[var(--muted)] transition-colors hover:text-[var(--primary)]">All tools</Link></li>
            <li><Link href="/features" className="text-[var(--muted)] transition-colors hover:text-[var(--primary)]">Features</Link></li>
            <li><Link href="/about" className="text-[var(--muted)] transition-colors hover:text-[var(--primary)]">About</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="label-mono mb-4">Categories</h3>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
            {liveSections.map((s) => (
              <li key={s}>
                <Link href={`/categories/${s}`} className="text-[var(--muted)] transition-colors hover:text-[var(--primary)]">
                  {SECTION_LABELS[s]}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-[var(--line)] py-5 text-center text-xs text-[var(--muted)]">
        © {new Date().getFullYear()} ToolQube — Made for your documents. All processing happens locally in your browser.
      </div>
    </footer>
  );
}
