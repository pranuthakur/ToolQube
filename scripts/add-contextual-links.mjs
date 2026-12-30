#!/usr/bin/env node
/**
 * One-off: inserts curated contextual-link use-case bullets into SEO records.
 * Each entry adds one useCases bullet of the form `"<sentence with [Label](/tools/slug)>"`.
 * Scoped to the slug's record block; verifies the block exists and is unique.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "src/lib/seo/categories");

// slug -> contextual use-case bullet (must contain exactly one [label](/tools/x) link)
const LINKS = {
  // PDF
  "merge-pdf": "Next step: shrink the combined file with [Compress PDF](/tools/compress-pdf) or rearrange pages first with [Organize PDF](/tools/organize-pdf).",
  "split-pdf": "After splitting, recombine selected parts with [Merge PDF](/tools/merge-pdf) or extract a range with [Extract Pages](/tools/extract-pages).",
  "compress-pdf": "If pages need reordering first, try [Organize PDF](/tools/organize-pdf); to merge compressed files, use [Merge PDF](/tools/merge-pdf).",
  "organize-pdf": "Once pages are ordered, compress the result with [Compress PDF](/tools/compress-pdf) or merge it with other files via [Merge PDF](/tools/merge-pdf).",
  "pdf-to-word": "Round-trip the result back to PDF with [DOCX to PDF](/tools/docx-to-pdf) when you need a fixed-layout document again.",
  "pdf-ocr": "Extract the recognized text directly with [PDF to Text](/tools/pdf-to-text) or count words in the output with [Word Counter](/tools/word-counter).",
  // Image
  "image-resizer": "Reduce the file size afterwards with [Image Compressor](/tools/image-compressor) or convert formats via [Image Converter](/tools/image-converter).",
  "image-converter": "Optimize the converted file with [Image Compressor](/tools/image-compressor) or resize it for a target with [Image Resizer](/tools/image-resizer).",
  "svg-to-png": "Shrink the source vector first with [SVG Optimizer](/tools/svg-optimizer) or convert other formats via [Image Converter](/tools/image-converter).",
  "favicon-generator": "Prepare the source image dimensions first with [Image Resizer](/tools/image-resizer) for sharper icons.",
  "gif-maker": "Convert the result to other formats with [Image Converter](/tools/image-converter) or compress it with [Image Compressor](/tools/image-compressor).",
  "image-to-base64": "Decode the value back with [Base64 Encoder & Decoder](/tools/base64-encoder-decoder) when you need the reverse.",
  // Converter
  "csv-to-json": "Go back to CSV with [JSON to CSV](/tools/json-to-csv) or inspect the structure with [JSON Formatter](/tools/json-formatter).",
  "json-to-csv": "Return to JSON with [CSV to JSON](/tools/csv-to-json) or validate the source first with [JSON Formatter](/tools/json-formatter).",
  "json-formatter": "Export the cleaned JSON to a spreadsheet with [JSON to CSV](/tools/json-to-csv) or compare two documents with [JSON Diff & Comparator](/tools/json-diff-comparator).",
  "xml-formatter-validator": "Convert the validated XML with [XML to JSON](/tools/xml-to-json) or produce XML from JSON with [JSON to XML](/tools/json-to-xml).",
  "yaml-formatter-validator": "Turn the YAML into JSON with [YAML to JSON](/tools/yaml-to-json) or generate YAML from JSON with [JSON to YAML](/tools/json-to-yaml).",
  "markdown-table-to-csv": "Format the table markup first with [Text Markdown Table Formatter](/tools/text-markdown-table-formatter) for consistent output.",
  "csv-to-markdown-table": "Tidy the Markdown table with [Text Markdown Table Formatter](/tools/text-markdown-table-formatter) before publishing.",
  "csv-to-sql-insert": "Generate the matching table DDL with [SQL CREATE TABLE Generator](/tools/sql-create-table-generator) or format queries with [SQL Formatter](/tools/sql-formatter).",
  // Text
  "word-counter": "Check the character count too with [Character Counter](/tools/character-counter) or analyze readability with [Text Readability](/tools/text-readability).",
  "character-counter": "Pair with [Word Counter](/tools/word-counter) for the full count breakdown of your text.",
  "text-diff-checker": "Measure exact edit distance with [Text Levenshtein Distance Calculator](/tools/text-levenshtein-distance-calculator) or find repeated phrases with [Text Repeated Phrase Finder](/tools/text-repeated-phrase-finder).",
  "regex-tester": "Apply the pattern across a whole document with [Text Find & Replace Batch](/tools/text-find-replace-batch) once it is proven.",
  // Document
  "docx-to-pdf": "Combine the PDF with others using [Merge PDF](/tools/merge-pdf) or reduce its size with [Compress PDF](/tools/compress-pdf).",
  "docx-to-text": "Count the extracted words with [Word Counter](/tools/word-counter) or clean the text with [Text Find & Replace](/tools/text-find-replace).",
  "txt-to-docx": "Convert the finished DOCX to PDF with [DOCX to PDF](/tools/docx-to-pdf) for distribution.",
  "html-to-docx": "Turn the DOCX into PDF afterwards with [DOCX to PDF](/tools/docx-to-pdf) or edit text inside it with [DOCX Text Replacer](/tools/docx-text-replacer).",
  "markdown-to-docx": "Produce a PDF from the DOCX with [DOCX to PDF](/tools/docx-to-pdf) or convert to Markdown with [DOCX to Markdown](/tools/docx-to-markdown).",
  "markdown-editor": "Export the document as DOCX with [Markdown to DOCX](/tools/markdown-to-docx) or as Markdown from an existing DOCX via [DOCX to Markdown](/tools/docx-to-markdown).",
  "docx-to-markdown": "Continue editing the Markdown with [Markdown Editor](/tools/markdown-editor) or rebuild a DOCX with [Markdown to DOCX](/tools/markdown-to-docx).",
  "xlsx-column-extractor": "Parse the extracted CSV into JSON with [CSV to JSON](/tools/csv-to-json) for further processing.",
  "docx-table-extractor": "Convert the table data to JSON with [CSV to JSON](/tools/csv-to-json) or to a Markdown table with [CSV to Markdown Table](/tools/csv-to-markdown-table).",
  "pptx-media-extractor": "Trim the extracted clips with [Video Trimmer](/tools/video-trimmer) or inspect them with [Video Metadata Inspector](/tools/video-metadata-inspector).",
  // Developer
  "json-formatter": "Push the data into a spreadsheet with [JSON to CSV](/tools/json-to-csv) or generate TypeScript types with [JSON to TypeScript Interface](/tools/json-to-typescript-interface).",
  "json-diff-comparator": "Validate the result against a schema with [JSON Schema Validator](/tools/json-schema-validator) or format it with [JSON Formatter](/tools/json-formatter).",
  "json-schema-validator": "Generate a schema from sample data with [JSON to JSON Schema Generator](/tools/json-to-json-schema) or pretty-print the document with [JSON Formatter](/tools/json-formatter).",
  "url-encoder-decoder": "Parse and rebuild URLs visually with [URL Parser & Builder](/tools/url-parser-builder) or inspect headers with [HTTP Header Parser](/tools/http-header-parser).",
  "jwt-decoder": "Verify a token's signature with [JWT Signature Verifier](/tools/jwt-signature-verifier) or mint a new token with [JWT Generator](/tools/jwt-generator).",
  "http-request-builder": "Convert the request into a cURL command with [cURL Command Parser](/tools/curl-command-parser) or inspect its headers with [HTTP Header Parser](/tools/http-header-parser).",
  "curl-command-parser": "Rebuild the request visually with [HTTP Request Builder](/tools/http-request-builder) or inspect headers with [HTTP Header Parser](/tools/http-header-parser).",
  "xml-formatter-validator": "Decode entities safely with [HTML Entities Encoder & Decoder](/tools/html-entities) or convert the XML with [XML to JSON](/tools/xml-to-json).",
  "robots-txt-validator": "Harden the site with a policy from [CSP Builder](/tools/csp-builder) after fixing the rules.",
  // Audio
  "audio-trimmer": "Split the file into segments with [Audio Splitter](/tools/audio-splitter) or join clips with [Audio Merger](/tools/audio-merger).",
  "audio-normalizer": "Fine-tune loudness afterwards with [Audio Volume Adjuster](/tools/audio-volume-adjuster) or balance dynamics with [Audio Compressor](/tools/audio-compressor).",
  "audio-merger": "Trim each source first with [Audio Trimmer](/tools/audio-trimmer) or normalize levels with [Audio Normalizer](/tools/audio-normalizer).",
  // Video
  "video-trimmer": "Merge the trimmed clips with [Video Merger](/tools/video-merger) or extract a still with [Video Frame Extractor](/tools/video-frame-extractor).",
  "video-audio-extractor": "Edit the extracted audio with [Audio Trimmer](/tools/audio-trimmer), normalize it with [Audio Normalizer](/tools/audio-normalizer) or adjust volume with [Audio Volume Adjuster](/tools/audio-volume-adjuster).",
  "video-frame-extractor": "Resize the stills with [Image Resizer](/tools/image-resizer) or compress them with [Image Compressor](/tools/image-compressor).",
  "video-thumbnail-extractor": "Resize the thumbnail with [Image Resizer](/tools/image-resizer) for platform requirements.",
  "video-to-gif": "Trim the source clip first with [Video Trimmer](/tools/video-trimmer) or convert images to GIF with [GIF Maker](/tools/gif-maker).",
  "video-merger": "Trim sources beforehand with [Video Trimmer](/tools/video-trimmer) or split long videos with [Video Splitter](/tools/video-splitter).",
  // Calculator
  "mortgage-calculator": "Compare loan tenures with [EMI Calculator](/tools/emi-calculator) or estimate the maximum loan with [Loan Affordability Calculator](/tools/loan-affordability-calculator).",
  "emi-calculator": "Plan extra payments with [Loan Prepayment Calculator](/tools/loan-prepayment-calculator) or compare mortgages with [Mortgage Calculator](/tools/mortgage-calculator).",
  "bmi-calculator": "Estimate daily calories with [Calorie Calculator](/tools/calorie-calculator) or body fat with [Body Fat Estimator](/tools/body-fat-estimator).",
  "sip-calculator": "Project inflation-adjusted costs with [Inflation Calculator](/tools/inflation-calculator) or see compound growth with [Compound Interest Calculator](/tools/compound-interest-calculator).",
  "compound-interest-calculator": "Plan recurring investments with [SIP Calculator](/tools/sip-calculator) or a savings target with [Savings Goal Calculator](/tools/savings-goal-calculator).",
  // Utility
  "password-generator": "Check the strength of any password with [Password Strength Checker](/tools/password-strength-checker) or try a [Secure Passphrase Generator](/tools/secure-passphrase-generator).",
  "password-strength-checker": "Generate a stronger password with [Password Generator](/tools/password-generator) or a memorable passphrase with [Secure Passphrase Generator](/tools/secure-passphrase-generator).",
  "qr-code-generator": "Make a Wi-Fi join code with [Wi-Fi QR Code Generator](/tools/wifi-qr-code-generator) or read a code back with [QR Code Reader](/tools/qr-code-reader).",
  "pomodoro-timer": "Track focus sessions alongside a countdown with [Stopwatch & Countdown Timer](/tools/stopwatch-countdown-timer).",
  // Color
  "color-code-converter": "Build a gradient from the color with [CSS Gradient Generator](/tools/css-gradient-generator) or a palette with [Color Palette Generator](/tools/color-palette-generator).",
  "color-contrast-checker": "Generate an accessible pair automatically with [Accessible Color Pair Generator](/tools/accessible-color-pair-generator).",
  "color-palette-generator": "Verify contrast for the palette with [Color Contrast Checker](/tools/color-contrast-checker) or convert swatches with [Color Code Converter](/tools/color-code-converter).",
  "css-gradient-generator": "Pick the exact color values with [Color Code Converter](/tools/color-code-converter) first.",
  "css-flexbox-generator": "Try a different layout engine with [CSS Grid Generator](/tools/css-grid-generator) or preview transforms with [CSS Transform Generator](/tools/css-transform-generator).",
  "css-animation-generator": "Combine with transitions from [CSS Transform Generator](/tools/css-transform-generator) or layout from [CSS Flexbox Generator](/tools/css-flexbox-generator).",
};

const files = fs.readdirSync(DIR).filter((f) => f.endsWith(".ts"));
const contents = new Map(files.map((f) => [f, fs.readFileSync(path.join(DIR, f), "utf8")]));

let applied = 0;
const problems = [];
for (const [slug, bullet] of Object.entries(LINKS)) {
  // locate the record block
  let file = null, start = -1, end = -1;
  for (const [f, src] of contents) {
    const i = src.indexOf(`"${slug}": {`);
    if (i >= 0) {
      if (start >= 0) { problems.push(`${slug}: found in multiple files`); break; }
      file = f; start = i;
      // block ends at the next `\n  "` at 2-space indent or end of object — find closing `},\n` followed by two-space quote or `};`
      const rest = src.slice(i);
      const m = rest.match(/\n  \},\n/);
      end = i + (m ? m.index + m[0].length : rest.length);
    }
  }
  if (!file) { problems.push(`${slug}: record not found`); continue; }
  const block = contents.get(file).slice(start, end);
  // find useCases array inside the block
  const uc = block.match(/useCases:\s*\[([\s\S]*?)\n    \],/);
  if (!uc) { problems.push(`${slug}: no useCases array in block`); continue; }
  const items = uc[1];
  // insert before closing bracket, after last item
  const insertion = `      ${JSON.stringify(bullet)},\n`;
  const newBlock = block.replace(uc[0], uc[0].replace(/\n    \],/, `,\n${insertion}    ],`));
  if (newBlock === block) { problems.push(`${slug}: insertion failed`); continue; }
  contents.set(file, contents.get(file).slice(0, start) + newBlock + contents.get(file).slice(end));
  applied++;
}

for (const [f, src] of contents) fs.writeFileSync(path.join(DIR, f), src);
console.log(`Applied ${applied}/${Object.keys(LINKS).length} contextual-link bullets.`);
if (problems.length) { console.log("PROBLEMS:"); problems.forEach((p) => console.log("  " + p)); process.exit(1); }
