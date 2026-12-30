"use client";

import Link from "next/link";
import { memo } from "react";
import { ArrowRight, Clock } from "lucide-react";
import type { Tool } from "@/lib/tools";
import { SECTION_ACCENT } from "@/lib/tools";
import { ToolIcon } from "@/components/tool-icons";

export const ToolCard = memo(function ToolCard({ tool, iconMask, linkProps }: {
  tool: Tool;
  iconMask?: string;
  linkProps?: Pick<React.ComponentProps<typeof Link>, "tabIndex" | "onNavigate">;
}) {
  const accent = `cat-${SECTION_ACCENT[tool.section]}`;
  const className = "card tool-card";
  const title = <h3>{tool.title}</h3>;
  const inner = (
    <>
      <span className={accent} style={iconMask ? { "--tool-icon": iconMask } as React.CSSProperties : undefined}>
        {!iconMask && <ToolIcon icon={tool.icon} size={20} />}
      </span>
      <div>
        {tool.status === "soon" ? (
          <div className="flex items-center gap-2">
            {title}
            <span className="shrink-0 rounded-full border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--muted)]">
              Soon
            </span>
          </div>
        ) : title}
        <p>{tool.short}</p>
      </div>
      {tool.status === "live" ? (
        !iconMask && <ArrowRight size={16} aria-hidden className="tool-arrow" />
      ) : (
        <Clock size={15} aria-hidden className="mt-1.5 shrink-0 text-[var(--muted)]" />
      )}
    </>
  );

  if (tool.status === "soon") {
    return <div className={className + " opacity-70"} aria-disabled="true">{inner}</div>;
  }
  return <Link className={className} prefetch={false} href={`/tools/${tool.slug}`} {...linkProps}>{inner}</Link>;
});
