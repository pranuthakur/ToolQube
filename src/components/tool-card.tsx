"use client";

import Link from "next/link";
import { motion } from "motion/react";
import {
  Combine, Split, LayoutGrid, Scissors, RotateCw, Shrink,
  ImageDown, Image, Images, Stamp, ListOrdered, ImagePlus, Lock, LockOpen,
  ArrowRight, Clock, FileSpreadsheet,
} from "lucide-react";
import type { Tool } from "@/lib/tools";
import { cn } from "@/lib/utils";

const ICONS: Record<string, React.ComponentType<{ size?: number | string; className?: string }>> = {
  combine: Combine, split: Split, "layout-grid": LayoutGrid, scissors: Scissors,
  "rotate-cw": RotateCw, shrink: Shrink, "image-down": ImageDown, image: Image,
  images: Images, stamp: Stamp, "list-ordered": ListOrdered, "image-plus": ImagePlus,
  lock: Lock, "lock-open": LockOpen, "file-spreadsheet": FileSpreadsheet,
};

const TINTS = [
  "bg-[rgba(var(--primary-rgb),0.12)] text-[var(--primary)]",
  "bg-[rgba(var(--secondary-rgb),0.18)] text-[var(--secondary)]",
  "bg-[rgba(var(--accent-rgb),0.16)] text-[var(--accent)]",
  "bg-[rgba(var(--primary-rgb),0.08)] text-[var(--primary-strong)]",
];

export function ToolCard({ tool, index = 0 }: { tool: Tool; index?: number }) {
  const Icon = ICONS[tool.icon] ?? FileIcon;
  const tint = TINTS[index % TINTS.length];
  const inner = (
    <motion.div
      whileHover={{ y: -5 }}
      transition={{ type: "spring", stiffness: 300, damping: 22 }}
      className={cn(
        "card group flex h-full flex-col p-6",
        tool.status === "soon" && "opacity-70"
      )}
    >
      <div className={cn("mb-5 grid h-12 w-12 place-items-center rounded-xl transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3", tint)}>
        <Icon size={22} />
      </div>
      <div className="flex items-center gap-2">
        <h3 className="font-display text-lg font-semibold">{tool.title}</h3>
        {tool.status === "soon" && (
          <span className="rounded-full bg-[var(--line)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--muted)]">
            Soon
          </span>
        )}
      </div>
      <p className="mt-1.5 flex-1 text-sm leading-relaxed text-[var(--muted)]">{tool.short}</p>
      {tool.status === "live" ? (
        <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--primary)] opacity-0 transition-all duration-300 group-hover:opacity-100 group-hover:translate-x-1">
          Open tool <ArrowRight size={15} />
        </span>
      ) : (
        <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-[var(--muted)]">
          <Clock size={14} /> Coming soon
        </span>
      )}
    </motion.div>
  );

  if (tool.status === "soon") {
    return <div aria-disabled="true">{inner}</div>;
  }
  return <Link href={`/tools/${tool.slug}`}>{inner}</Link>;
}

function FileIcon(props: { size?: number | string }) {
  return <Image {...props} />;
}
