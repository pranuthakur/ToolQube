import { TOOLS, type Tool } from "@/lib/tools";

/**
 * Deterministic internal-linking graph for tool pages.
 *
 * - REL_GROUPS: mutual workflow clusters — every member recommends the others.
 * - REL_PAIRS: extra undirected edges for reverse converters and
 *   cross-category workflows.
 * - Fallback: same subcategory, then same section, tie-broken by shared
 *   keywords and registry order. No randomness, no runtime services.
 */

const LIVE = TOOLS.filter((t) => t.status === "live");
const INDEX = new Map(LIVE.map((t, i) => [t.slug, i]));
const BY_SLUG = new Map(LIVE.map((t) => [t.slug, t]));

export const REL_GROUPS: string[][] = [
  // ---- PDF workflows ----
  ["merge-pdf", "split-pdf", "organize-pdf", "extract-pages", "rotate-pdf"],
  ["pdf-n-up", "pdf-booklet", "pdf-poster-tiler", "pdf-page-size-changer", "pdf-page-scaling", "pdf-crop"],
  ["compress-pdf", "pdf-to-pdfa", "pdf-repair", "pdf-grayscale"],
  ["sign-pdf", "watermark-pdf", "add-images", "page-numbers", "pdf-bates-numbering", "pdf-header-footer", "pdf-flatten", "pdf-metadata-editor"],
  ["pdf-form-field-property-editor", "pdf-form-field-renamer", "pdf-form-field-remover", "pdf-form-required-field-checker", "pdf-form-field-value-comparator", "pdf-form-data-importer", "pdf-form-data-exporter"],
  ["pdf-compare", "pdf-blank-page-detector", "pdf-duplicate-page-detector", "pdf-page-size-analyzer", "pdf-page-inventory", "pdf-metadata-comparator"],
  ["pdf-redaction", "encrypt-pdf", "decrypt-pdf", "pdf-javascript-action-inspector", "pdf-digital-signature-inspector", "pdf-revision-history-inspector"],
  ["pdf-bookmark-editor", "pdf-bookmark-validator", "pdf-toc-generator", "add-links-pdf", "pdf-link-destination-editor", "pdf-link-extractor", "pdf-broken-link-checker", "pdf-named-destination-inspector"],
  ["pdf-ocr", "extract-pdf-images", "pdf-text-search-locator", "pdf-attachment-extractor", "pdf-annotation-exporter", "pdf-thumbnail-exporter", "pdf-page-number-extractor", "pdf-page-range-extractor-by-size", "pdf-contact-sheet"],
  ["pdf-accessibility-inspector", "pdf-document-structure-inspector", "pdf-ocg-inspector"],
  ["pdf-to-word", "pdf-to-text", "pdf-to-png", "pdf-to-jpg", "pdf-to-excel"],
  ["pdf-page-labels", "pdf-page-background", "pdf-mirror-pages", "pdf-page-alignment", "pdf-margin-adjuster", "pdf-page-box-editor", "pdf-dimension-normalizer", "pdf-viewer-preferences-editor", "pdf-print-settings-editor", "pdf-attachment-embedder"],
  ["pdf-color-usage-analyzer", "pdf-ink-coverage-estimator", "pdf-print-cost-calculator", "pdf-page-text-density", "pdf-page-color-classifier", "pdf-content-bounds", "pdf-image-resolution-auditor", "pdf-text-layer-inspector", "pdf-page-rotation-auditor"],
  ["pdf-page-box-inspector", "pdf-font-inspector", "pdf-annotation-inspector", "pdf-form-field-inspector", "pdf-page-label-inspector", "pdf-font-usage-mapper", "pdf-page-resource-inspector"],
  ["pdf-blank-page-inserter", "pdf-page-range-repeater", "pdf-page-interleaver"],

  // ---- Image workflows ----
  ["image-resizer", "image-upscaler", "image-padding", "image-dpi-changer", "image-print-size-calculator", "image-aspect-ratio-analyzer"],
  ["image-compressor", "svg-optimizer", "image-sharpen", "image-noise-reducer", "image-median-filter", "image-clahe"],
  ["image-converter", "image-batch-convert", "image-to-base64", "gif-maker", "favicon-generator", "image-to-ico", "svg-to-png", "image-to-ascii", "image-mipmap-generator"],
  ["image-cropper", "image-circular-crop", "image-trim-transparent", "image-rotator", "image-flipper", "image-perspective-transform", "image-alignment-tool"],
  ["image-brightness-contrast", "image-hue-saturation", "image-white-balance", "image-exposure-correction", "image-levels-editor", "image-curves-editor"],
  ["image-tint", "image-duotone", "image-threshold", "image-posterize", "image-halftone", "image-vignette"],
  ["image-reflection", "image-film-grain", "image-solarization", "image-emboss", "image-dithering", "image-chromatic-aberration", "image-seamless-tile"],
  ["image-blur-pixelate", "image-focus-peaking", "image-motion-blur", "image-radial-blur"],
  ["image-background-remover", "image-background-color", "image-chroma-key", "image-alpha-mask-applicator", "image-alpha-extractor", "image-alpha-premultiplication-converter", "image-transparency-cleaner", "image-gradient-mask-generator"],
  ["image-watermark", "image-watermark-tiler", "image-annotator", "image-meme-generator", "image-redaction", "image-shadow-generator", "image-border-frame", "image-rounded-corners"],
  ["image-collage-maker", "image-splitter", "image-contact-sheet", "image-frame-mockup", "image-safe-area-overlay", "image-gradient-overlay", "image-nine-slice-generator", "image-sprite-sheet-slicer"],
  ["image-comparator", "image-histogram", "image-edge-detection", "image-color-blindness-simulator", "image-palette-contrast", "image-channel-clipping-analyzer", "image-texture-analyzer", "image-color-cast-analyzer", "image-fourier-spectrum", "image-jpeg-artifact-analyzer"],
  ["image-frequency-separation", "image-guided-filter", "image-gradient-magnitude-analyzer", "image-symmetry-analyzer", "image-noise-level-estimator", "image-seam-detector", "image-color-temperature-estimator"],
  ["image-metadata-viewer", "image-exif-remover", "image-color-palette", "image-color-picker"],
  ["image-channel-split", "image-channel-mixer", "image-false-color", "image-gradient-map", "image-lut-filter", "image-color-space", "image-histogram-equalize", "image-gamma-correction", "image-normal-map", "image-luminance-mask"],
  ["image-kernel-editor", "image-morphology", "image-local-contrast-enhancer", "image-lens-distortion", "image-lens-vignette-correction", "image-exposure-bracketing", "image-selective-color", "image-palette-recolor", "image-palette-quantizer"],

  // ---- Text workflows ----
  ["word-counter", "character-counter"],
  ["text-diff-checker", "text-list-comparator", "text-character-set-comparator", "text-longest-common-subsequence", "text-levenshtein-distance-calculator"],
  ["case-converter", "text-line-sorter", "text-line-ending-converter", "text-indentation-converter", "text-delimiter-transformer", "text-column-formatter", "text-word-wrap-formatter", "text-markdown-table-formatter", "text-markdown-heading-renumberer"],
  ["remove-duplicate-lines", "text-invisible-detector", "text-anonymizer", "text-find-replace", "text-find-replace-batch"],
  ["text-number-extractor", "text-email-extractor", "text-url-extractor", "text-column-extractor", "text-outline-generator", "text-sentence-splitter", "text-placeholder-extractor", "text-acronym-extractor", "text-markdown-link-extractor"],
  ["text-ngram-analyzer", "text-concordance", "text-readability", "text-line-frequency", "text-keyword-density", "text-sentence-length-analyzer", "text-repeated-phrase-finder", "text-punctuation-analyzer", "text-bracket-pair-validator", "text-duplicate-paragraph-finder", "text-markdown-reference-validator"],
  ["text-reverser", "url-slug-generator", "text-unicode-normalizer", "text-unicode-inspector", "text-template-generator", "text-paragraph-organizer", "markdown-editor", "regex-tester"],

  // ---- Converter workflows ----
  ["csv-to-json", "json-to-csv", "json-to-tsv", "tsv-to-json"],
  ["xml-to-json", "json-to-xml", "yaml-to-json", "json-to-yaml", "toml-to-json", "json-to-toml", "ini-to-json", "json-to-ini", "jsonl-to-json-array", "json-array-to-jsonl"],
  ["csv-to-xml", "xml-to-csv", "csv-to-markdown-table", "markdown-table-to-csv", "csv-to-sql-insert", "xml-to-yaml-converter"],
  ["srt-to-webvtt", "webvtt-to-srt", "srt-to-plain-text"],
  ["json-to-url-query-string", "url-query-string-to-json", "json-to-java-properties", "java-properties-to-json"],
  ["length-unit-converter", "weight-unit-converter", "temperature-converter", "digital-storage-converter", "speed-unit-converter", "number-base-converter", "fraction-to-decimal-converter", "decimal-to-fraction", "roman-numeral-converter", "unix-timestamp-converter"],
  ["rgb-to-cmyk", "cmyk-to-rgb-converter"],
  ["pdf-to-jpg", "pdf-to-excel", "jpg-to-pdf", "image-to-pdf"],

  // ---- Document workflows ----
  ["docx-to-pdf", "docx-to-html", "docx-to-markdown", "docx-to-text", "txt-to-docx", "html-to-docx", "markdown-to-docx"],
  ["docx-text-replacer", "docx-hyperlink-remover", "docx-tracked-changes-acceptor", "docx-tracked-changes-rejector", "docx-header-footer-remover", "docx-empty-paragraph-cleaner", "docx-metadata-cleaner", "docx-comment-remover"],
  ["docx-image-extractor", "docx-hyperlink-extractor", "docx-table-extractor", "docx-comment-extractor", "docx-heading-extractor", "docx-header-footer-extractor", "docx-footnote-extractor", "docx-endnote-extractor"],
  ["docx-inspector", "docx-tracked-changes-inspector", "docx-section-break-inspector", "docx-style-inspector", "docx-bookmark-inspector", "docx-field-code-inspector", "docx-toc-inspector", "docx-content-control-inspector", "docx-image-inventory", "docx-font-usage-inspector", "docx-language-inspector", "docx-page-break-inspector", "docx-list-numbering-inspector"],
  ["xlsx-sheet-merger", "xlsx-sheet-splitter", "xlsx-sheet-renamer", "xlsx-sheet-visibility-editor"],
  ["xlsx-duplicate-row-remover", "xlsx-empty-row-column-cleaner", "xlsx-cell-comment-remover", "xlsx-formula-to-value", "xlsx-row-column-visibility-editor", "xlsx-freeze-pane-editor"],
  ["xlsx-column-extractor", "xlsx-cell-comment-extractor", "xlsx-inspector", "xlsx-named-range-inspector", "xlsx-formula-inspector", "xlsx-hidden-sheet-inspector", "xlsx-data-validation-inspector", "xlsx-conditional-formatting-inspector", "xlsx-external-link-inspector", "xlsx-merged-cell-inspector", "xlsx-hyperlink-inspector", "xlsx-cell-format-inspector", "xlsx-workbook-protection-inspector"],
  ["pptx-slide-visibility-editor", "pptx-slide-dimensions-editor", "pptx-media-extractor", "pptx-text-extractor", "pptx-presentation-inspector", "pptx-hyperlink-inspector", "pptx-slide-layout-inspector", "pptx-alternative-text-inspector", "pptx-theme-inspector"],

  // ---- Developer workflows ----
  ["json-formatter", "jsonpath-explorer", "json-pointer-explorer", "json-diff-comparator", "json-schema-validator", "json-to-typescript-interface", "json-to-json-schema", "json-mock-data-generator"],
  ["javascript-beautifier", "css-beautifier", "html-beautifier", "sql-formatter", "javascript-minifier", "css-minifier", "html-minifier"],
  ["base64-encoder-decoder", "url-encoder-decoder", "html-entities"],
  ["jwt-generator", "jwt-decoder", "jwt-signature-verifier", "hash-generator", "hmac-generator"],
  ["uuid-generator", "hash-generator", "hmac-generator", "cron-expression-builder", "cron-expression-parser", "csp-builder", "http-request-builder", "gitignore-generator", "git-commit-message-builder", "sql-create-table-generator", "sql-query-parameterizer"],
  ["url-parser-builder", "http-header-parser", "env-file-validator", "robots-txt-validator", "xml-formatter-validator", "yaml-formatter-validator", "curl-command-parser", "openapi-specification-inspector", "dockerfile-inspector", "docker-compose-validator", "user-agent-parser", "http-status-explorer", "mime-type-explorer", "semantic-version-comparator", "css-specificity-calculator", "subnet-calculator"],

  // ---- Audio workflows ----
  ["audio-trimmer", "audio-splitter", "audio-merger", "audio-loop-maker"],
  ["audio-volume-adjuster", "audio-normalizer", "audio-compressor", "audio-fade-in-out"],
  ["audio-equalizer", "audio-echo-generator", "audio-reverb-tool", "audio-noise-gate", "audio-dc-offset-remover", "audio-phase-inverter"],
  ["stereo-to-mono-converter", "mono-to-stereo-converter", "audio-channel-extractor", "audio-stereo-balance-adjuster", "audio-stereo-width-adjuster"],
  ["audio-speed-changer", "audio-reverser", "audio-silence-remover", "audio-resampler", "audio-bit-depth-converter"],
  ["audio-waveform-visualizer", "audio-frequency-spectrum-analyzer", "audio-bpm-estimator", "audio-silence-generator", "tone-generator"],

  // ---- Video workflows ----
  ["video-trimmer", "video-cropper", "video-resizer", "video-rotator-flipper", "video-speed-changer"],
  ["video-merger", "video-splitter", "video-loop-maker", "video-fade-in-out"],
  ["video-watermark", "video-brightness-contrast-adjuster", "video-saturation-adjuster", "video-blur-tool", "video-border-padding", "video-aspect-ratio-converter", "video-color-temperature-adjuster", "video-sharpening-tool", "video-pixelation-tool", "video-timestamp-overlay"],
  ["video-audio-remover", "video-channel-mixer", "video-audio-extractor"],
  ["video-thumbnail-extractor", "video-frame-extractor", "video-contact-sheet-generator"],
  ["video-luminance-analyzer", "video-scene-change-detector", "video-metadata-inspector", "video-black-frame-detector", "video-to-gif", "video-freeze-frame-generator", "video-safe-area-overlay-generator"],

  // ---- Calculator workflows ----
  ["emi-calculator", "mortgage-calculator", "loan-affordability-calculator", "loan-prepayment-calculator", "simple-interest-calculator", "compound-interest-calculator"],
  ["sip-calculator", "compound-interest-calculator", "inflation-calculator", "savings-goal-calculator"],
  ["discount-calculator", "gst-calculator", "break-even-calculator", "profit-margin-markup-calculator", "tip-bill-split-calculator", "fuel-cost-calculator", "electricity-cost-calculator"],
  ["bmi-calculator", "calorie-calculator", "body-fat-estimator", "pace-calculator"],
  ["percentage-calculator", "scientific-calculator", "age-calculator", "date-difference-calculator", "salary-calculator", "time-duration-calculator", "average-calculator", "ratio-proportion-calculator"],

  // ---- Utility workflows ----
  ["random-number-generator", "random-name-picker", "random-team-generator", "decision-wheel"],
  ["qr-code-generator", "qr-code-reader", "barcode-generator", "wifi-qr-code-generator", "vcard-generator"],
  ["password-generator", "password-strength-checker", "secure-passphrase-generator"],
  ["stopwatch-countdown-timer", "pomodoro-timer", "world-clock-time-zone-planner", "business-days-calculator", "calendar-event-file-generator"],
  ["file-checksum-verifier", "file-signature-inspector", "bulk-file-renamer"],

  // ---- Color & design workflows ----
  ["color-code-converter", "color-palette-generator", "color-contrast-checker", "accessible-color-pair-generator"],
  ["css-gradient-generator", "css-box-shadow-generator", "css-border-radius-generator", "css-glassmorphism-generator", "css-text-shadow-generator"],
  ["css-transform-generator", "css-animation-generator", "css-flexbox-generator", "css-grid-generator", "css-filter-generator"],
];

/** Undirected cross-category / reverse-converter edges. */
export const REL_PAIRS: [string, string][] = [
  ["docx-to-pdf", "merge-pdf"], ["docx-to-pdf", "compress-pdf"],
  ["merge-pdf", "compress-pdf"], ["organize-pdf", "compress-pdf"],
  ["image-to-pdf", "merge-pdf"], ["image-to-pdf", "organize-pdf"],
  ["jpg-to-pdf", "merge-pdf"],
  ["pdf-to-jpg", "image-resizer"], ["pdf-to-jpg", "image-compressor"],
  ["video-frame-extractor", "image-resizer"], ["video-frame-extractor", "image-compressor"],
  ["video-thumbnail-extractor", "image-resizer"],
  ["video-audio-extractor", "audio-trimmer"], ["video-audio-extractor", "audio-normalizer"], ["video-audio-extractor", "audio-volume-adjuster"],
  ["json-formatter", "json-to-csv"], ["json-formatter", "csv-to-json"],
  ["color-code-converter", "css-gradient-generator"], ["color-code-converter", "color-palette-generator"],
  ["docx-to-text", "word-counter"],
  ["markdown-to-docx", "docx-to-pdf"], ["markdown-editor", "markdown-to-docx"], ["markdown-editor", "docx-to-markdown"],
  ["docx-to-markdown", "markdown-editor"],
  ["svg-to-png", "svg-optimizer"], ["svg-to-png", "image-converter"],
  ["favicon-generator", "image-resizer"],
  ["gif-maker", "image-converter"],
  ["image-converter", "image-compressor"], ["image-converter", "image-resizer"],
  ["image-resizer", "image-compressor"],
  ["pdf-ocr", "pdf-to-text"], ["pdf-ocr", "word-counter"],
  ["video-to-gif", "video-trimmer"], ["video-to-gif", "gif-maker"],
  ["txt-to-docx", "docx-to-pdf"], ["html-to-docx", "docx-to-pdf"],
  ["xlsx-column-extractor", "csv-to-json"],
  ["docx-table-extractor", "csv-to-json"],
  ["pptx-media-extractor", "video-trimmer"],
  ["url-encoder-decoder", "url-parser-builder"],
  ["markdown-table-to-csv", "text-markdown-table-formatter"],
  ["csv-to-markdown-table", "text-markdown-table-formatter"],
  ["image-to-base64", "base64-encoder-decoder"],
  ["xml-formatter-validator", "xml-to-json"], ["xml-formatter-validator", "json-to-xml"],
  ["yaml-formatter-validator", "yaml-to-json"], ["yaml-formatter-validator", "json-to-yaml"],
  ["json-schema-validator", "json-to-json-schema"], ["json-schema-validator", "json-formatter"],
  ["csv-to-sql-insert", "sql-create-table-generator"], ["csv-to-sql-insert", "sql-formatter"],
  ["robots-txt-validator", "csp-builder"],
  ["http-request-builder", "curl-command-parser"], ["http-request-builder", "http-header-parser"],
  ["jwt-decoder", "hash-generator"],
  ["password-generator", "qr-code-generator"],
];

const GROUP_MATES = new Map<string, Set<string>>();
REL_GROUPS.forEach((g) => {
  for (const s of g) {
    const set = GROUP_MATES.get(s) ?? new Set<string>();
    for (const o of g) if (o !== s) set.add(o);
    GROUP_MATES.set(s, set);
  }
});

function keywordScore(a: Tool, b: Tool): number {
  const set = new Set(a.keywords.map((k) => k.toLowerCase()));
  let n = 0;
  for (const k of b.keywords) if (set.has(k.toLowerCase())) n++;
  return Math.min(n * 4, 16);
}

export interface RelatedPick {
  tool: Tool;
  /** Why this tool is suggested — "Same workflow", "Pairs well with", "Same category", "Same section". */
  reason: string;
}

const RELATED_LIMIT = 6;

/**
 * Deterministic related tools for a live tool slug.
 * Returns up to RELATED_LIMIT live tools, never the tool itself,
 * ordered by relevance score then registry order.
 */
export function getRelatedPicks(slug: string): RelatedPick[] {
  const tool = BY_SLUG.get(slug);
  if (!tool) return [];
  const mates = GROUP_MATES.get(slug) ?? new Set<string>();
  const scored: { tool: Tool; score: number; reason: string; idx: number }[] = [];
  const seen = new Set<string>([slug]);

  const consider = (s: string, base: number, reason: string) => {
    if (seen.has(s)) return;
    const cand = BY_SLUG.get(s);
    if (!cand) return;
    seen.add(s);
    scored.push({ tool: cand, score: base + keywordScore(tool, cand), reason, idx: INDEX.get(s)! });
  };

  for (const s of mates) consider(s, 100, "Same workflow");
  for (const [a, b] of REL_PAIRS) {
    if (a === slug) consider(b, 110, "Pairs well with");
    else if (b === slug) consider(a, 110, "Pairs well with");
  }
  for (const cand of LIVE) {
    if (cand.slug === slug || seen.has(cand.slug)) continue;
    if (cand.section === tool.section && cand.category === tool.category) {
      consider(cand.slug, 50, "Same category");
    }
  }
  for (const cand of LIVE) {
    if (cand.slug === slug || seen.has(cand.slug)) continue;
    if (cand.section === tool.section) consider(cand.slug, 15, "Same section");
  }

  scored.sort((x, y) => y.score - x.score || x.idx - y.idx);
  return scored.slice(0, RELATED_LIMIT).map(({ tool: t, reason }) => ({ tool: t, reason }));
}

/** Back-compat helper returning just the tools. */
export function getRelatedTools(slug: string): Tool[] {
  return getRelatedPicks(slug).map((p) => p.tool);
}

export function getRelatedSlugs(slug: string): string[] {
  return getRelatedPicks(slug).map((p) => p.tool.slug);
}
