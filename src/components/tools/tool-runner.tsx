"use client";

import { MergeTool, SplitTool, RotateTool, ExtractTool, OrganizeTool } from "./pdf-organize";
import { CompressTool, PdfToJpgTool, WatermarkTool, PageNumbersTool, AddImagesTool } from "./pdf-edit";
import { JpgToPdfTool, ImageToPdfTool } from "./image-tools";
import { PdfToExcelTool } from "./pdf-to-excel";

const COMPONENTS: Record<string, React.ComponentType> = {
  "merge-pdf": MergeTool,
  "split-pdf": SplitTool,
  "rotate-pdf": RotateTool,
  "extract-pages": ExtractTool,
  "organize-pdf": OrganizeTool,
  "compress-pdf": CompressTool,
  "pdf-to-jpg": PdfToJpgTool,
  "jpg-to-pdf": JpgToPdfTool,
  "image-to-pdf": ImageToPdfTool,
  "pdf-to-excel": PdfToExcelTool,
  "watermark-pdf": WatermarkTool,
  "page-numbers": PageNumbersTool,
  "add-images": AddImagesTool,
};

export function ToolRunner({ slug }: { slug: string }) {
  const C = COMPONENTS[slug];
  if (!C) return <p className="text-[var(--muted)]">This tool is not available yet.</p>;
  return <C />;
}
