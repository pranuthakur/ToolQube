/** Structured on-page SEO content for a single live tool. */
export interface ToolSeoFaq {
  q: string;
  a: string;
}

export interface ToolSeoContent {
  /** <title> body — the layout's " · ToolQube" template suffix is applied. */
  seoTitle: string;
  /** Meta description used for <meta name="description"> and OG/Twitter. */
  metaDescription: string;
  /** Short intro paragraph shown under the H1/tool description area. */
  introduction: string;
  /** Ordered usage steps matching the actual tool UI. */
  howToUse: string[];
  /** Practical use cases reflecting real capabilities. */
  useCases: string[];
  /** Accepted inputs / produced outputs, where relevant. */
  supportedFormats?: string;
  /** Honest constraints (memory, codecs, approximations), where relevant. */
  limitations?: string;
  /** 2–4 genuine questions answered against real functionality. */
  faqs: ToolSeoFaq[];
}
