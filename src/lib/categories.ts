import {
  Layers, MonitorSmartphone, PenLine, ArrowLeftRight, Minimize2, ShieldCheck,
  Code2, Music2, Video, Calculator, Wrench, Palette, type LucideIcon,
} from "lucide-react";
import { SECTION_ACCENT, type ToolSection } from "./tools";

/** Section presentation metadata shared by the homepage cards and category pages. */
export const SECTION_META: Record<ToolSection, { icon: LucideIcon; blurb: string; accent: string }> = {
  developer: { icon: Code2, blurb: "Format source and inspect developer data.", accent: SECTION_ACCENT.developer },
  audio: { icon: Music2, blurb: "Trim, adjust and visualize audio locally.", accent: SECTION_ACCENT.audio },
  video: { icon: Video, blurb: "Inspect local videos and export still frames.", accent: SECTION_ACCENT.video },
  calculator: { icon: Calculator, blurb: "Solve scientific, percentage and calendar calculations.", accent: SECTION_ACCENT.calculator },
  utility: { icon: Wrench, blurb: "Generate passwords and QR codes locally.", accent: SECTION_ACCENT.utility },
  color: { icon: Palette, blurb: "Create and export coordinated color palettes.", accent: SECTION_ACCENT.color },
  pdf: {
    icon: Layers,
    blurb: "Merge, split, reorder, rotate, optimize and secure PDFs.",
    accent: SECTION_ACCENT.pdf,
  },
  image: {
    icon: MonitorSmartphone,
    blurb: "Resize, convert and enhance your images.",
    accent: SECTION_ACCENT.image,
  },
  document: {
    icon: PenLine,
    blurb: "Work with documents across formats.",
    accent: SECTION_ACCENT.document,
  },
  converter: {
    icon: ArrowLeftRight,
    blurb: "Convert between PDFs, images, spreadsheets and more.",
    accent: SECTION_ACCENT.converter,
  },
  text: {
    icon: Minimize2,
    blurb: "Extract and manipulate text from any document.",
    accent: SECTION_ACCENT.text,
  },
  data: {
    icon: Layers,
    blurb: "Turn documents into clean, structured data.",
    accent: SECTION_ACCENT.data,
  },
  utilities: {
    icon: ShieldCheck,
    blurb: "Handy everyday helpers.",
    accent: SECTION_ACCENT.utilities,
  },
};

export interface CategoryFaq {
  q: string;
  a: string;
}

export interface CategoryContent {
  /** <title> body — the " · ToolQube" template suffix is applied by the layout. */
  seoTitle: string;
  /** Meta description (~150 chars). */
  description: string;
  /** Hero paragraph under the H1. */
  intro: string;
  /** "About this category" paragraphs. */
  overview: string[];
  /** Bullet list of common use cases. */
  useCases: string[];
  /** Supported input/output formats line. */
  formats: string;
  /** Honest limitation note shown on the page. */
  limitations: string;
  faqs: CategoryFaq[];
}

const PRIVACY = "Every tool on this page runs locally in your browser — files are processed on your device and never uploaded to a server.";

export const CATEGORY_CONTENT: Partial<Record<ToolSection, CategoryContent>> = {
  pdf: {
    seoTitle: "Free Online PDF Tools",
    description: "98 free online PDF tools: merge, split, compress, convert, sign, redact, OCR and inspect PDFs — private, in-browser processing, no uploads.",
    intro: `From everyday organization to deep document inspection, the PDF toolkit covers the full workflow — merge, split, compress, convert, secure and audit PDFs, all processed locally in your browser.`,
    overview: [
      "The PDF category is the largest part of ToolQube, covering the complete PDF lifecycle: combining and splitting files, reordering and rotating pages, compressing and optimizing for size, converting to and from other formats, adding security like passwords and redaction, and signing documents.",
      "Beyond everyday tasks, a large set of inspector and analyzer tools expose what is inside a PDF — fonts, images, links, annotations, form fields, metadata and page structure — without changing the file. This makes the category useful both for quick fixes and for auditing documents before sharing them.",
    ],
    useCases: [
      "Merge several PDFs into one document or split a single PDF into separate files",
      "Compress and optimize PDFs to reduce file size for email or upload limits",
      "Convert PDFs to Word, text or images, or turn images and documents into PDF",
      "Add watermarks, page numbers, headers and footers, or sign a document",
      "Inspect fonts, links, annotations, form fields and metadata inside a PDF",
    ],
    formats: "PDF input and output throughout, with conversion to and from DOCX, TXT, HTML, JPG, PNG and more where the tool supports it.",
    limitations: "Very large PDFs are limited by your device's memory since processing happens in the browser. Scanning/image-only PDFs need the OCR tool to extract text.",
    faqs: [
      { q: "Can I merge and split PDFs for free?", a: "Yes. Merge PDF combines multiple files in your chosen order, and Split PDF can extract a page range or split every page into its own file, downloaded as a ZIP." },
      { q: "Will compressing a PDF reduce its quality?", a: "Optimize PDF targets file size while preserving the document's appearance. Results vary — PDFs that are mostly vector text may already be efficient." },
      { q: "Can I read text from a scanned PDF?", a: "Use the PDF OCR tool, which recognizes text in image-based pages and adds a selectable text layer." },
      { q: "Are my PDFs uploaded anywhere?", a: "No. All PDF processing runs locally in your browser using open-source libraries. Files never leave your device." },
      { q: "Can I inspect what's inside a PDF without editing it?", a: "Yes — the inspector tools report fonts, images, links, annotations, form fields, bookmarks, metadata and page boxes without modifying the file." },
    ],
  },
  image: {
    seoTitle: "Free Online Image Tools",
    description: "119 free online image tools: resize, compress, convert, crop, filter, remove backgrounds and inspect images — private, in-browser processing.",
    intro: `Resize, convert, retouch and analyze images with a toolkit that covers everyday edits and deep pixel-level work — all processed locally in your browser.`,
    overview: [
      "The image category spans the full range of photo and graphic work: resizing, cropping, rotating and flipping; compressing and converting between JPG, PNG, WebP and more; applying filters, effects and color adjustments; and generating assets like favicons, sprites and collages.",
      "A large inspection and analysis layer — histograms, channel splitters, EXIF viewers, color-space and noise analyzers — lets you understand an image before or after editing it. Background removal, watermarking, redaction and batch conversion round out the production workflow.",
    ],
    useCases: [
      "Resize, compress and convert images for web, social media or print",
      "Crop, rotate, flip and apply filters or effects to photos",
      "Remove backgrounds, add watermarks or redact sensitive areas",
      "Inspect metadata, histograms, channels and color information",
      "Generate favicons, GIFs, collages, memes and other image assets",
    ],
    formats: "JPG, JPEG, PNG, WebP, GIF and SVG input where supported, with export to common web and print formats including ICO and Base64.",
    limitations: "Processing is local, so extremely large images are limited by device memory. Background removal and upscaling produce best results on clear, well-lit subjects.",
    faqs: [
      { q: "How do I compress an image without losing quality?", a: "Image Compressor reduces file size while letting you choose the quality level, and Image Resizer can shrink dimensions first — often the biggest size win." },
      { q: "Which image formats can I convert between?", a: "The converter handles JPG, PNG, WebP, GIF and SVG in the combinations each tool supports, including SVG to PNG and batch conversion." },
      { q: "Can I remove an image background?", a: "Yes — Image Background Remover works locally in your browser with no upload." },
      { q: "Are my photos uploaded to a server?", a: "No. Every image tool processes files on your device. Nothing is sent over the network." },
      { q: "Can I batch-convert many images at once?", a: "Image Batch Converter processes multiple files in one session, and Image Batch tools keep everything local." },
    ],
  },
  text: {
    seoTitle: "Free Online Text Tools",
    description: "49 free online text tools: word and character counters, case conversion, diff checking, regex testing, extraction and readability analysis.",
    intro: `Count, clean, compare and analyze text with utilities built for writers, developers and researchers — processing happens entirely in your browser.`,
    overview: [
      "The text category covers the everyday utilities — word and character counting, case conversion, find and replace, sorting and deduplication — plus deeper analysis tools like readability scoring, keyword density, n-gram analysis and readability metrics.",
      "Extraction tools pull structured data out of plain text: emails, URLs, numbers, Markdown links and placeholders, while comparison tools like diff checkers, Levenshtein distance and longest-common-subsequence find exactly what changed between two texts.",
    ],
    useCases: [
      "Count words, characters and reading statistics for documents or posts",
      "Convert case, remove duplicates, sort lines and clean up pasted text",
      "Test regular expressions and validate bracket pairs before shipping code",
      "Extract emails, URLs, numbers and other patterns from text",
      "Compare two texts and measure readability, keyword density and more",
    ],
    formats: "Plain text input and output; several tools also understand and emit Markdown.",
    limitations: "Tools operate on text you paste or load — there is no document upload pipeline in this category. Very large inputs are limited by browser memory.",
    faqs: [
      { q: "Is the word counter accurate for essays and articles?", a: "Word Counter and Character Counter report standard counts instantly as you type or paste, with no sign-up." },
      { q: "Can I compare two blocks of text?", a: "Text Diff Checker highlights additions and removals line by line, and Text List Comparator handles structured lists." },
      { q: "Does the regex tester support real regex syntax?", a: "Yes — Regex Tester evaluates patterns against your sample text with match highlighting." },
      { q: "Is my text sent anywhere?", a: "No. All text processing happens in your browser; pasted content never leaves your device." },
    ],
  },
  converter: {
    seoTitle: "Free Online File & Data Converters",
    description: "44 free online converters: PDF to images/Excel, CSV/JSON/XML/YAML/TOML conversion, unit conversion, timestamps, subtitles and color spaces.",
    intro: `Convert files and data between formats — documents, structured data, units, subtitles and color models — entirely in your browser, no uploads required.`,
    overview: [
      "The converter category handles format translation in both directions: PDFs to JPG, Excel and back; images to PDF; and structured data formats like CSV, JSON, XML, YAML, TOML, INI and JSON Lines converted between each other.",
      "It also covers everyday conversions developers and creators need: Unix timestamps, number bases, fractions and decimals, Roman numerals, RGB/CMYK color values, HTML entities, URL query strings, SRT/WebVTT subtitles, Markdown tables and SQL INSERT statements — plus unit converters for length, weight, temperature, digital storage and speed.",
    ],
    useCases: [
      "Convert PDFs to images or Excel, and images or documents to PDF",
      "Translate between CSV, JSON, XML, YAML, TOML and INI data formats",
      "Convert units for length, weight, temperature, storage and speed",
      "Transform timestamps, number bases, fractions, Roman numerals and colors",
      "Convert subtitles between SRT and WebVTT, or tables between CSV and Markdown",
    ],
    formats: "PDF, JPG, XLSX, CSV, JSON, XML, YAML, TOML, INI, SRT, VTT, Markdown, SQL and common unit/color systems.",
    limitations: "Each converter supports the specific formats listed on its page. Complex spreadsheet features like formulas and macros may not survive conversion.",
    faqs: [
      { q: "Can I convert a PDF to Excel?", a: "PDF to Excel extracts table data into a spreadsheet, and the reverse direction is covered by document tools where supported." },
      { q: "Which data formats can I convert between?", a: "CSV, JSON, XML, YAML, TOML, INI and JSON Lines are supported across a matrix of pairwise converters." },
      { q: "Do unit converters work offline?", a: "Yes — length, weight, temperature, digital storage and speed converters all run locally in the browser." },
      { q: "Are converted files uploaded anywhere?", a: "No. Conversion happens entirely on your device; your files are never sent to a server." },
    ],
  },
  document: {
    seoTitle: "Free Online Document Tools",
    description: "69 free online document tools for DOCX, XLSX and PPTX: convert, extract, inspect, clean and edit Word, Excel and PowerPoint files locally.",
    intro: `Deep toolkit for Word, Excel and PowerPoint files — conversion, extraction, inspection and cleanup, all processed locally without uploading a single document.`,
    overview: [
      "The document category focuses on the Microsoft Office formats: DOCX, XLSX and PPTX. Tools convert between formats (DOCX to PDF, HTML, Text, Markdown and back), extract content like images, tables, comments, footnotes and headers, and inspect document internals such as styles, fonts, tracked changes and metadata.",
      "A large set of cleanup tools removes or fixes common problems — empty paragraphs, duplicate rows, hidden sheets, broken links and leftover metadata — which makes the category useful before sharing or archiving documents.",
    ],
    useCases: [
      "Convert DOCX files to PDF, HTML, Markdown or plain text",
      "Extract text, tables, images, comments and media from Office documents",
      "Inspect styles, fonts, tracked changes, named ranges and formulas in XLSX",
      "Clean documents by removing metadata, comments, empty rows and hidden content",
      "Edit slide visibility, dimensions and themes in PPTX presentations",
    ],
    formats: "DOCX, XLSX, PPTX, TXT, HTML, Markdown and PDF where the specific tool supports them.",
    limitations: "Tools target the OpenXML formats (DOCX/XLSX/PPTX), not legacy .doc/.xls/.ppt. Very complex workbooks with advanced formulas may behave differently after conversion.",
    faqs: [
      { q: "Can I convert Word documents to PDF?", a: "DOCX to PDF converts locally in your browser — no upload, no watermark." },
      { q: "Can I extract images or tables from a DOCX?", a: "Yes — dedicated tools extract images, tables, hyperlinks, comments, footnotes and more from Word documents." },
      { q: "Do the Excel tools support formulas?", a: "Inspectors report formulas and named ranges, and XLSX Formula to Value Converter can replace formulas with their computed values." },
      { q: "Can I remove personal metadata from a document?", a: "DOCX Metadata Cleaner strips document metadata, and related tools remove comments, headers and tracked changes." },
      { q: "Are my documents uploaded to a server?", a: "No. All document processing runs locally on your device." },
    ],
  },
  developer: {
    seoTitle: "Free Online Developer Tools",
    description: "48 free online developer tools: JSON formatter/validator, code beautifiers & minifiers, Base64, JWT, hashes, cron, HTTP and SQL utilities.",
    intro: `Format, validate, encode and inspect the data and protocols you work with — JSON, code, tokens, hashes and HTTP — all running locally in your browser.`,
    overview: [
      "The developer category is a workbench for everyday engineering tasks: JSON formatting and validation, code beautifiers and minifiers for JavaScript, CSS, HTML, XML, YAML and SQL, plus encoders and decoders for Base64, URL, HTML entities and Unix timestamps.",
      "Inspection and generation tools cover JWT decode/verify/generate, hash and HMAC generation, UUIDs, cron expressions, HTTP headers and status codes, subnet and permission calculators, CSS specificity, robots.txt and CSP builders, .env validation and SQL helpers — all running locally.",
    ],
    useCases: [
      "Format, validate, diff and explore JSON, YAML, XML and SQL",
      "Beautify or minify JavaScript, CSS, HTML and other source code",
      "Encode and decode Base64, URLs, HTML entities and timestamps",
      "Decode, verify and generate JWTs; create hashes, UUIDs and HMACs",
      "Inspect HTTP headers, subnets, cron expressions and file signatures",
    ],
    formats: "JSON, JSON Lines, YAML, XML, TOML, SQL, JavaScript, CSS, HTML, JWT, Base64, cron syntax and HTTP concepts.",
    limitations: "These are client-side utilities, not a hosted API — no data leaves your browser. Some inspectors parse well-formed input; malformed files may produce partial results.",
    faqs: [
      { q: "Is the JSON formatter private?", a: "Yes — JSON Formatter & Validator, JSONPath Explorer and related tools all run locally; nothing is sent to a server." },
      { q: "Can I decode a JWT safely?", a: "JWT Decoder shows header and payload locally. For verification, JWT Signature Verifier checks signatures without exposing your token anywhere." },
      { q: "Which languages does the beautifier support?", a: "JavaScript, CSS, HTML, XML, YAML, SQL and JSON all have dedicated formatter or minifier tools." },
      { q: "Can I generate test data?", a: "JSON Mock Data Generator creates structured mock JSON locally for development and testing." },
    ],
  },
  audio: {
    seoTitle: "Free Online Audio Tools",
    description: "29 free online audio tools: trim, merge, fade, normalize, adjust volume and EQ, convert formats, remove silence and analyze audio locally.",
    intro: `Edit and analyze audio files in your browser — trim, merge, fade, normalize and inspect, all processed locally without uploading a thing.`,
    overview: [
      "The audio category covers the core editing workflow: trimming, splitting, merging, looping and reversing tracks; adjusting volume, speed, pitch-related properties, fades and channel layout (stereo to mono and back); and applying EQ, compression and normalization.",
      "Analysis tools visualize waveforms and frequency spectra, estimate BPM, detect silence and noise, and measure properties like DC offset — useful for cleaning up recordings before publishing or further editing.",
    ],
    useCases: [
      "Trim, split, merge and loop audio clips",
      "Adjust volume, speed, fades and stereo balance",
      "Apply EQ, compression, normalization and noise gating",
      "Convert between sample rates and bit depths, stereo and mono",
      "Visualize waveforms and frequency spectra, estimate BPM",
    ],
    formats: "Common compressed and uncompressed audio formats decodable by the browser, with WAV export where the tool supports it.",
    limitations: "Very long or high-resolution audio is limited by device memory. Format support depends on what your browser can decode; exporting to some formats may not be available for every tool.",
    faqs: [
      { q: "Can I trim and merge audio files for free?", a: "Audio Trimmer cuts clips to exact ranges and Audio Merger combines multiple files — all processed locally." },
      { q: "How do I make audio louder or quieter?", a: "Audio Volume Adjuster scales levels, Audio Normalizer evens out loudness, and Audio Compressor controls dynamic range." },
      { q: "Can I remove silence or background noise?", a: "Audio Silence Remover detects and cuts silent sections, and Audio Noise Gate reduces noise between sounds." },
      { q: "Are my audio files uploaded anywhere?", a: "No. Every audio tool processes files on your device; nothing is transmitted." },
    ],
  },
  video: {
    seoTitle: "Free Online Video Tools",
    description: "32 free online video tools: trim, crop, resize, convert to GIF, extract frames and audio, merge, split and inspect videos locally.",
    intro: `Trim, convert, inspect and extract from video files — processing happens on your device, never on a server.`,
    overview: [
      "The video category covers practical editing tasks: trimming, cropping, resizing, rotating and flipping; changing speed; converting to GIF or extracting audio; merging and splitting clips; and applying adjustments like brightness, saturation, blur and color temperature.",
      "Analysis tools inspect video without modifying it — metadata, black-frame and scene-change detection, luminance and safe-area overlays, thumbnails and contact sheets — so you can evaluate footage before editing or publishing.",
    ],
    useCases: [
      "Trim, crop, resize, rotate and flip video clips",
      "Convert video to GIF or extract audio tracks",
      "Merge or split videos and adjust playback speed",
      "Apply brightness, saturation, blur and color adjustments",
      "Extract thumbnails, detect scene changes and inspect metadata",
    ],
    formats: "Formats your browser can decode (typically MP4/WebM and common codecs), with export to web-friendly formats where supported.",
    limitations: "Video processing is memory-intensive and runs locally, so very large or long files may be limited by your device. Codec support depends on the browser; some exports re-encode to a compatible format.",
    faqs: [
      { q: "Can I trim a video without uploading it?", a: "Video Trimmer cuts clips to exact ranges entirely in your browser." },
      { q: "How do I convert a video to GIF?", a: "Video to GIF creates an animated GIF from your chosen clip, and Video Loop Maker makes seamless loops." },
      { q: "Can I extract audio or thumbnails from a video?", a: "Video to Audio Extractor pulls the audio track, and Video Thumbnail/Frame Extractor saves still images." },
      { q: "Can I merge two videos?", a: "Video Merger combines clips in order, and Video Splitter divides a file into segments." },
      { q: "Are videos uploaded to a server?", a: "No. All video processing happens on your device." },
    ],
  },
  calculator: {
    seoTitle: "Free Online Calculators",
    description: "28 free online calculators: EMI, mortgage, SIP, GST, percentage, scientific, BMI, salary, loan and everyday math — instant results.",
    intro: `Instant calculations for finance, health, dates and everyday math — press Calculate for each result, no sign-up, all computed in your browser.`,
    overview: [
      "The calculator category covers personal finance — EMI, home loan, mortgage, SIP, compound and simple interest, inflation, salary, GST, discount and loan affordability — alongside everyday tools like percentage, scientific, average and ratio calculators.",
      "Health and planning calculators include BMI, body fat, calorie and pace calculators, while date and time tools handle age, date differences, time duration and business days. All results are computed instantly in your browser.",
    ],
    useCases: [
      "Calculate EMI, mortgage payments, SIP returns and loan affordability",
      "Work out GST, discounts, profit margins, tips and salary figures",
      "Check BMI, body fat, calories and running pace",
      "Compute percentages, scientific expressions, ratios and averages",
      "Find age, date differences, durations and business days",
    ],
    formats: "Numeric inputs with instant on-page results; no files or formats involved.",
    limitations: "Calculations are estimates for planning purposes — EMI, tax and health figures should be verified against official sources before financial or medical decisions.",
    faqs: [
      { q: "Can I calculate my EMI or home loan payment?", a: "EMI Calculator, Mortgage Calculator and Loan Affordability Calculator compute payments from principal, rate and tenure instantly." },
      { q: "Is the SIP calculator accurate?", a: "SIP Calculator projects returns from monthly investment, expected return and tenure using standard compounding — an estimate, not financial advice." },
      { q: "Can I calculate GST or discounts?", a: "GST Calculator, Discount Calculator and Profit Margin & Markup Calculator handle the common business math." },
      { q: "Do calculators work without an account?", a: "Yes — every calculator runs in your browser with no sign-up and no data stored." },
    ],
  },
  utility: {
    seoTitle: "Free Online Utility Tools",
    description: "20 free online utilities: password and QR generators, timers, checksums, random pickers, file renaming and signature inspection — all local.",
    intro: `Everyday helpers that generate, measure and inspect — passwords, QR codes, timers, checksums and file utilities — all processed locally.`,
    overview: [
      "The utility category gathers small but essential tools: password and passphrase generators with strength checking, QR code generation and reading (including Wi-Fi and vCard codes), timers and stopwatches, random number and name pickers, and a decision wheel.",
      "File utilities include checksum verification, file signature inspection, bulk file renaming and calendar event file generation — practical helpers for security, organization and scheduling.",
    ],
    useCases: [
      "Generate strong passwords and passphrases, check their strength",
      "Create and read QR codes, including Wi-Fi and contact (vCard) codes",
      "Use stopwatches, countdown timers, Pomodoro and world clocks",
      "Verify file checksums and inspect file signatures",
      "Pick random names or teams, spin a decision wheel, rename files in bulk",
    ],
    formats: "Text, QR/barcode images, calendar files (.ics) and direct file processing for utilities that accept files.",
    limitations: "Generated passwords are shown once in your browser — copy them somewhere safe. QR readers work best with clear, well-lit codes.",
    faqs: [
      { q: "Are generated passwords stored anywhere?", a: "No — Password Generator creates passwords locally in your browser and never transmits or stores them." },
      { q: "Can I create a Wi-Fi QR code?", a: "Wi-Fi QR Code Generator encodes your network details so guests can scan to connect." },
      { q: "How do I verify a file's checksum?", a: "File Checksum Verifier computes hashes of your file locally and compares them to the expected value." },
      { q: "Can I rename multiple files at once?", a: "Bulk File Renamer processes multiple files in one session, entirely on your device." },
    ],
  },
  color: {
    seoTitle: "Free Online Color & Design Tools",
    description: "14 free online color and design tools: palette generation, contrast checking, color conversion and CSS generators for gradients, shadows and layouts.",
    intro: `Build palettes, check contrast and generate production-ready CSS — color tools and design utilities in one place, all processed locally.`,
    overview: [
      "The color & design category starts with color fundamentals: palette generation, color code conversion between hex, RGB, HSL and other models, and contrast checking including accessible color pairs for WCAG-conscious design.",
      "The CSS generator suite produces copy-paste-ready styles: gradients, box shadows, border radius, glassmorphism, text shadows, transforms, animations, filters, flexbox and grid layouts — bridging color choices to working CSS.",
    ],
    useCases: [
      "Generate and convert color palettes across hex, RGB, HSL and CMYK",
      "Check contrast ratios and find accessible color pairs",
      "Generate CSS gradients, shadows, radius and glassmorphism styles",
      "Produce CSS for transforms, animations, filters and text effects",
      "Build flexbox and grid layouts visually",
    ],
    formats: "Hex, RGB, HSL, HSV and CMYK color values; CSS output for all generator tools.",
    limitations: "Contrast results are a guide — always verify accessibility in context. Generated CSS uses standard properties; vendor prefixes are not included.",
    faqs: [
      { q: "How do I check if two colors have enough contrast?", a: "Color Contrast Checker computes the WCAG contrast ratio, and Accessible Color Pair Generator suggests compliant pairs." },
      { q: "Can I convert between color formats?", a: "Color Code Converter translates between hex, RGB, HSL, HSV and CMYK values instantly." },
      { q: "Do the CSS generators output real code?", a: "Yes — every generator produces copy-ready CSS you can paste into your stylesheet." },
      { q: "Can I build flexbox or grid layouts visually?", a: "CSS Flexbox Generator and CSS Grid Generator provide visual controls that output the corresponding CSS." },
    ],
  },
};

export function categoryContent(section: ToolSection): CategoryContent | undefined {
  return CATEGORY_CONTENT[section];
}
