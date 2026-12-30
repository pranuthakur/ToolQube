import { PDF_SEO } from "./categories/pdf";
import { IMAGE_SEO } from "./categories/image";
import { TEXT_SEO } from "./categories/text";
import { CONVERTER_SEO } from "./categories/converter";
import { DOCUMENT_SEO } from "./categories/document";
import { DEVELOPER_SEO } from "./categories/developer";
import { AUDIO_SEO } from "./categories/audio";
import { VIDEO_SEO } from "./categories/video";
import { CALCULATOR_SEO } from "./categories/calculator";
import { UTILITY_SEO } from "./categories/utility";
import { COLOR_SEO } from "./categories/color";
import type { ToolSeoContent } from "./tool-seo-types";

/** Single source of truth for per-tool on-page SEO content, keyed by tool slug. */
export const TOOL_SEO: Record<string, ToolSeoContent> = {
  ...PDF_SEO,
  ...IMAGE_SEO,
  ...TEXT_SEO,
  ...CONVERTER_SEO,
  ...DOCUMENT_SEO,
  ...DEVELOPER_SEO,
  ...AUDIO_SEO,
  ...VIDEO_SEO,
  ...CALCULATOR_SEO,
  ...UTILITY_SEO,
  ...COLOR_SEO,
};

export function getToolSeo(slug: string): ToolSeoContent | undefined {
  return TOOL_SEO[slug];
}
