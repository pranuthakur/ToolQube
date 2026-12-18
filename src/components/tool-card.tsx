"use client";

import Link from "next/link";
import { motion } from "motion/react";
import {
  Combine, Split, LayoutGrid, Scissors, RotateCw, Shrink,
  ImageDown, Image, Images, Stamp, ListOrdered, ImagePlus, Lock, LockOpen,
  ArrowRight, CalendarDays, Clock, FileSpreadsheet, Scaling,
  Crop, FlipHorizontal2, ArrowLeftRight, ScanSearch,
  WholeWord, ALargeSmall, CaseSensitive, Undo2, NotebookPen,
  FileText, FileCode, FileType, FileInput, FileOutput,
  FileImage, Signature, GitCompareArrows, FileJson,
  ScanText, Tags, Binary, CopyX, Sheet, Palette, ScanEye, Grid2X2, Pipette, Ruler, FileDiff,
  Sun, Droplets, Blend, Squircle, Globe, Shapes, Contrast, Layers, Grip,
  Aperture, FlipVertical2, Expand, AppWindow, SlidersHorizontal, BarChart3,
  Wand2, SlidersVertical, Circle, MonitorSmartphone, Printer, Files,
  BookOpen, Hash, Eraser, Link as LinkIcon, BadgeCheck, Wrench, PaintBucket,
  Type, Braces, ArrowDownAZ, Replace,
  AlignCenter, Activity,
  MoveRight, Volume2, FileVideo, Calculator, QrCode,
} from "lucide-react";
import type { Tool } from "@/lib/tools";
import { SECTION_ACCENT } from "@/lib/tools";
import { cn } from "@/lib/utils";

const ICONS: Record<string, React.ComponentType<{ size?: number | string; className?: string }>> = {
  volume: Volume2, sliders: SlidersHorizontal, "file-video": FileVideo, calculator: Calculator, qr: QrCode, clock: Clock, calendar: CalendarDays,
  combine: Combine, split: Split, "layout-grid": LayoutGrid, scissors: Scissors,
  "rotate-cw": RotateCw, shrink: Shrink, "image-down": ImageDown, image: Image,
  images: Images, stamp: Stamp, "list-ordered": ListOrdered, "image-plus": ImagePlus,
  lock: Lock, "lock-open": LockOpen, "file-spreadsheet": FileSpreadsheet,
  scaling: Scaling,
  crop: Crop, flip: FlipHorizontal2, "arrow-left-right": ArrowLeftRight, inspect: ScanSearch,
  "whole-word": WholeWord, "a-large-small": ALargeSmall, "case-sensitive": CaseSensitive,
  "undo-2": Undo2, "notebook-pen": NotebookPen,
  "file-text": FileText, "file-code": FileCode, "file-type": FileType,
  "file-input": FileInput, "file-output": FileOutput,
  "file-image": FileImage, signature: Signature, "git-compare": GitCompareArrows,
  "file-json": FileJson, "scan-text": ScanText, tags: Tags, binary: Binary,
  palette: Palette, scan: ScanEye,
  "grid-split": Grid2X2, pipette: Pipette, ruler: Ruler, "file-diff": FileDiff,
  "copy-x": CopyX, sheet: Sheet,
  sun: Sun, droplets: Droplets, blend: Blend, squircle: Squircle, globe: Globe,
  shapes: Shapes, contrast: Contrast, layers: Layers, grip: Grip, aperture: Aperture,
  "flip-vertical": FlipVertical2, expand: Expand, "app-window": AppWindow,
  "sliders-horizontal": SlidersHorizontal, "bar-chart-3": BarChart3,
  "wand-2": Wand2, "sliders-vertical": SlidersVertical, circle: Circle,
  "monitor-smartphone": MonitorSmartphone, printer: Printer, files: Files,
  "book-open": BookOpen, hash: Hash, eraser: Eraser, link: LinkIcon,
  "badge-check": BadgeCheck, wrench: Wrench, "paint-bucket": PaintBucket,
  type: Type, braces: Braces, "arrow-down-a-z": ArrowDownAZ, replace: Replace,
  "align-center": AlignCenter, activity: Activity, "scan-search": ScanSearch,
  "move-right": MoveRight,
};

export function ToolCard({ tool }: { tool: Tool; index?: number }) {
  const Icon = ICONS[tool.icon] ?? FileIcon;
  const accent = `cat-${SECTION_ACCENT[tool.section]}`;
  const inner = (
    <motion.div
      whileHover={{ y: -3 }}
      transition={{ type: "spring", stiffness: 320, damping: 24 }}
      className={cn(
        "card group flex h-full flex-col p-5 transition-shadow duration-200 hover:shadow-lg",
        tool.status === "soon" && "opacity-70"
      )}
    >
      <div className="flex items-start gap-3">
        <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl", accent)}>
          <Icon size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold leading-snug">{tool.title}</h3>
            {tool.status === "soon" && (
              <span className="shrink-0 rounded-full border border-[var(--line)] bg-[var(--surface)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--muted)]">
                Soon
              </span>
            )}
          </div>
          <p className="mt-1.5 line-clamp-2 text-[15px] leading-relaxed text-[var(--desc)]">{tool.short}</p>
        </div>
        {tool.status === "live" ? (
          <ArrowRight
            size={16}
            aria-hidden
            className="mt-1 shrink-0 text-[var(--muted)] transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--primary)]"
          />
        ) : (
          <Clock size={15} aria-hidden className="mt-1.5 shrink-0 text-[var(--muted)]" />
        )}
      </div>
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
