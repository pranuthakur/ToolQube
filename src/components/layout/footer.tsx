import Link from "next/link";
import { FileText } from "lucide-react";
import { TOOLS } from "@/lib/tools";

export function Footer() {
  const live = TOOLS.filter((t) => t.status === "live");
  return (
    <footer className="mt-24 border-t border-[var(--line)] bg-[var(--surface)]">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <div className="flex items-center gap-2.5 font-display text-lg font-bold">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--primary-fill)] text-white">
              <FileText size={15} />
            </span>
            PDFNOVA
          </div>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-[var(--muted)]">
            Your PDFs. Handled Beautifully. Free, private PDF tools that run entirely in your browser.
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
            <li><Link href="/tools" className="text-[var(--muted)] transition-colors hover:text-[var(--primary)]">All tools</Link></li>
            <li><Link href="/features" className="text-[var(--muted)] transition-colors hover:text-[var(--primary)]">Features</Link></li>
            <li><Link href="/about" className="text-[var(--muted)] transition-colors hover:text-[var(--primary)]">About</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-[var(--line)] py-5 text-center text-xs text-[var(--muted)]">
        © {new Date().getFullYear()} PDFNOVA — Made for your documents. All processing happens locally in your browser.
      </div>
    </footer>
  );
}
