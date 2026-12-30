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

export const TOOL_ICONS: Record<string, React.ComponentType<{ size?: number | string; className?: string }>> = {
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

export function ToolIcon({ icon, size = 20, className }: { icon: string; size?: number | string; className?: string }) {
  const Icon = TOOL_ICONS[icon] ?? Image;
  return <Icon size={size} className={className} />;
}
