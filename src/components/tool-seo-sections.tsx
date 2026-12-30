import type { ToolSeoContent } from "@/lib/seo/tool-seo-types";
import { SeoInline } from "@/components/seo-inline";

/**
 * Server-rendered on-page SEO content for a tool page: how-to steps, use
 * cases, formats/limitations and FAQs. Pure HTML — no client JavaScript,
 * native <details> for FAQs so everything is crawlable and keyboard-accessible.
 */
export function ToolSeoSections({ seo, toolTitle }: { seo: ToolSeoContent; toolTitle: string }) {
  return (
    <div className="mt-14 space-y-12">
      <section>
        <h2 id="seo-how-to" className="font-sans text-2xl font-bold tracking-tight">
          How to use {toolTitle}
        </h2>
        <ol className="mt-4 max-w-3xl list-decimal space-y-2.5 pl-6 text-[15px] leading-relaxed text-[var(--desc)] marker:font-semibold marker:text-[var(--primary)]">
          {seo.howToUse.map((step) => <li key={step}><SeoInline text={step} /></li>)}
        </ol>
      </section>

      <section>
        <h2 id="seo-use-cases" className="font-sans text-2xl font-bold tracking-tight">
          Common use cases
        </h2>
        <ul className="mt-4 max-w-3xl space-y-2.5 text-[15px] leading-relaxed text-[var(--desc)]">
          {seo.useCases.map((u) => (
            <li key={u} className="flex gap-2.5">
              <span className="mt-0.5 font-bold text-[var(--primary)]" aria-hidden>✓</span>
              <SeoInline text={u} />
            </li>
          ))}
        </ul>
      </section>

      {(seo.supportedFormats || seo.limitations) && (
        <section>
          <h2 id="seo-formats" className="font-sans text-2xl font-bold tracking-tight">
            Formats &amp; limitations
          </h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {seo.supportedFormats && (
              <div className="seo-panel p-5">
                <h3 className="text-[15px] font-semibold">Supported formats</h3>
                <p className="mt-3 text-[15px] leading-relaxed text-[var(--desc)]"><SeoInline text={seo.supportedFormats} /></p>
              </div>
            )}
            {seo.limitations && (
              <div className="seo-panel p-5">
                <h3 className="text-[15px] font-semibold">Good to know</h3>
                <p className="mt-3 text-[15px] leading-relaxed text-[var(--muted)]"><SeoInline text={seo.limitations} /></p>
              </div>
            )}
          </div>
        </section>
      )}

      <section>
        <h2 id="seo-faq" className="font-sans text-2xl font-bold tracking-tight">
          Frequently asked questions
        </h2>
        <div className="mt-4 max-w-3xl space-y-3">
          {seo.faqs.map((f) => (
            <details key={f.q} className="seo-panel group p-5">
              <summary className="cursor-pointer list-none text-[15px] font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
                {f.q}
              </summary>
              <p className="mt-3 text-[15px] leading-relaxed text-[var(--desc)]"><SeoInline text={f.a} /></p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
