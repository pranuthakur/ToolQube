# Universal Result Preview coverage

The audit follows every live tool from the registry through its tool component to the result card, shared tool shell, or existing inline display. Each row covers the tool's generated result. A tool with several export options receives the highest applicable status, with any download-only option called out in its row.

| Status | Meaning | Tools | Share |
| --- | --- | ---: | ---: |
| A | Generated file can be previewed | 174 | 46.5% |
| B | Generated text or structured result can be previewed | 135 | 36.1% |
| C | Existing interactive result display is sufficient | 52 | 13.9% |
| D | Preview is unsupported or not applicable | 13 | 3.5% |
| | **Live tools** | **374** | **100%** |

Shared previews cover **309 of 374 tools (82.6%)**. Including existing result displays, **361 of 374 tools (96.5%)** have a result inspection path.

Browser decoding and preview limits apply to each generated file. PDF previews cover visible pages and thumbnails. Office previews cover document text and basic tables, worksheet cells, or slide content. HTML and other markup appear as inert source. Unsupported files, including ZIP packages, remain downloadable. The native media renderers are available for compatible future results, with no dedicated audio or video tools in the live registry.

## PDF tools (98)

| Tool | Registry slug | Status | Result coverage |
| --- | --- | :---: | --- |
| Merge PDF | `merge-pdf` | A | Generated PDF pages. |
| Split PDF | `split-pdf` | A | Generated PDF, with ZIP fallback when exporting separate PDFs. |
| Organize PDF | `organize-pdf` | A | Generated PDF pages. |
| Extract PDF Pages | `extract-pages` | A | Generated PDF pages. |
| Rotate PDF | `rotate-pdf` | A | Generated PDF pages. |
| Optimize PDF | `compress-pdf` | A | Generated PDF pages. |
| Add Watermark | `watermark-pdf` | A | Generated PDF pages. |
| Page Numbers | `page-numbers` | A | Generated PDF pages. |
| Add Images to PDF | `add-images` | A | Generated PDF pages. |
| PDF to PNG | `pdf-to-png` | C | Page-image gallery with individual downloads. |
| Sign PDF | `sign-pdf` | A | Generated PDF pages. |
| PDF to Word | `pdf-to-word` | A | Generated DOCX content. |
| PDF Metadata Editor | `pdf-metadata-editor` | A | Generated PDF pages. |
| PDF to Text | `pdf-to-text` | C | Complete text, code, or structured result shown inline. |
| PDF Compare | `pdf-compare` | A | Generated PNG overlay and optional plain-text report. |
| PDF Crop | `pdf-crop` | A | Generated PDF pages. |
| PDF Header & Footer | `pdf-header-footer` | A | Generated PDF pages. |
| PDF Flatten | `pdf-flatten` | A | Generated PDF pages. |
| PDF Page Size Changer | `pdf-page-size-changer` | A | Generated PDF pages. |
| PDF Redaction | `pdf-redaction` | A | Generated PDF pages. |
| PDF OCR | `pdf-ocr` | B | Generated plain-text OCR export. |
| PDF Booklet Maker | `pdf-booklet` | A | Generated PDF pages. |
| PDF Page Label Editor | `pdf-page-labels` | A | Generated PDF pages. |
| PDF Bates Numbering | `pdf-bates-numbering` | A | Generated PDF pages. |
| Extract PDF Images | `extract-pdf-images` | D | ZIP export. Download remains available. |
| Remove PDF Annotations | `remove-pdf-annotations` | A | Generated PDF pages. |
| Add Links to PDF | `add-links-pdf` | A | Generated PDF pages. |
| PDF N-Up | `pdf-n-up` | A | Generated PDF pages. |
| PDF to Grayscale | `pdf-grayscale` | A | Generated PDF pages. |
| PDF to PDF/A | `pdf-to-pdfa` | A | Generated PDF pages. |
| Encrypt PDF | `encrypt-pdf` | D | Generated PDF requires a password to open. The preview shows the protected-file error and the download remains available. |
| Decrypt PDF | `decrypt-pdf` | A | Generated PDF pages. |
| PDF Repair | `pdf-repair` | A | Generated PDF pages. |
| PDF Page Background | `pdf-page-background` | A | Generated PDF pages. |
| PDF Poster Tiler | `pdf-poster-tiler` | A | Generated PDF pages. |
| PDF Mirror Pages | `pdf-mirror-pages` | A | Generated PDF pages. |
| PDF Page Scaling | `pdf-page-scaling` | A | Generated PDF pages. |
| PDF Page Alignment | `pdf-page-alignment` | A | Generated PDF pages. |
| PDF Blank Page Detector | `pdf-blank-page-detector` | B | Generated analysis report. |
| PDF Page Size Analyzer | `pdf-page-size-analyzer` | B | Generated analysis report. |
| PDF Margin Adjuster | `pdf-margin-adjuster` | A | Generated PDF pages. |
| PDF Page Box Inspector | `pdf-page-box-inspector` | B | Generated analysis report. |
| PDF Duplicate Page Detector | `pdf-duplicate-page-detector` | B | Generated analysis report. |
| PDF Font Inspector | `pdf-font-inspector` | B | Generated analysis report. |
| PDF Link Extractor | `pdf-link-extractor` | B | Generated analysis report. |
| PDF Annotation Inspector | `pdf-annotation-inspector` | B | Generated analysis report. |
| PDF Page Box Editor | `pdf-page-box-editor` | A | Generated PDF pages. |
| PDF Color Usage Analyzer | `pdf-color-usage-analyzer` | B | Generated analysis report. |
| PDF Ink Coverage Estimator | `pdf-ink-coverage-estimator` | B | Generated analysis report. |
| PDF Print Cost Calculator | `pdf-print-cost-calculator` | B | Generated analysis report. |
| PDF Attachment Extractor | `pdf-attachment-extractor` | D | ZIP export. Download remains available. |
| PDF Attachment Embedder | `pdf-attachment-embedder` | A | Generated PDF pages. |
| PDF Form Field Inspector | `pdf-form-field-inspector` | B | Generated analysis report. |
| PDF Form Data Exporter | `pdf-form-data-exporter` | B | Generated analysis report. |
| PDF Form Data Importer | `pdf-form-data-importer` | A | Generated PDF pages. |
| PDF Bookmark Editor | `pdf-bookmark-editor` | A | Generated PDF pages. |
| PDF Blank Page Inserter | `pdf-blank-page-inserter` | A | Generated PDF pages. |
| PDF Page Thumbnail Exporter | `pdf-thumbnail-exporter` | D | ZIP export. Download remains available. |
| PDF Page Number Extractor | `pdf-page-number-extractor` | B | Generated analysis report. |
| PDF Table of Contents Generator | `pdf-toc-generator` | A | Generated PDF pages. |
| PDF Contact Sheet Generator | `pdf-contact-sheet` | A | Generated PNG or PDF, depending on export choice. |
| PDF Page Text Density Analyzer | `pdf-page-text-density` | B | Generated analysis report. |
| PDF Page Color Classifier | `pdf-page-color-classifier` | B | Generated analysis report. |
| PDF JavaScript Action Inspector | `pdf-javascript-action-inspector` | B | Generated analysis report. |
| PDF Page Dimension Normalizer | `pdf-dimension-normalizer` | A | Generated PDF pages. |
| PDF Content Bounds Detector | `pdf-content-bounds` | B | Generated analysis report. |
| PDF Image Resolution Auditor | `pdf-image-resolution-auditor` | B | Generated analysis report. |
| PDF Metadata Comparator | `pdf-metadata-comparator` | C | Complete inline analysis, with a CSV export. |
| PDF Text Search and Locator | `pdf-text-search-locator` | B | Generated analysis report. |
| PDF Page Inventory | `pdf-page-inventory` | B | Generated analysis report. |
| PDF Broken Link Checker | `pdf-broken-link-checker` | B | Generated analysis report. |
| PDF Accessibility Inspector | `pdf-accessibility-inspector` | B | Generated analysis report. |
| PDF Optional Content Group Inspector | `pdf-ocg-inspector` | B | Generated analysis report. |
| PDF Page Range Repeater | `pdf-page-range-repeater` | A | Generated PDF pages. |
| PDF Page Interleaver | `pdf-page-interleaver` | A | Generated PDF pages. |
| PDF Text Layer Inspector | `pdf-text-layer-inspector` | B | Generated analysis report. |
| PDF Form Field Renamer | `pdf-form-field-renamer` | A | Generated PDF pages. |
| PDF Form Field Remover | `pdf-form-field-remover` | A | Generated PDF pages. |
| PDF Revision History Inspector | `pdf-revision-history-inspector` | B | Generated analysis report. |
| PDF Page Rotation Auditor | `pdf-page-rotation-auditor` | B | Generated analysis report. |
| PDF Digital Signature Inspector | `pdf-digital-signature-inspector` | B | Generated analysis report. |
| PDF Page Label Inspector | `pdf-page-label-inspector` | B | Generated analysis report. |
| PDF Bookmark Validator | `pdf-bookmark-validator` | B | Generated analysis report. |
| PDF Font Usage Mapper | `pdf-font-usage-mapper` | B | Generated analysis report. |
| PDF Page Resource Inspector | `pdf-page-resource-inspector` | B | Generated analysis report. |
| PDF Annotation Exporter | `pdf-annotation-exporter` | B | Generated analysis report. |
| PDF Annotation Type Filter | `pdf-annotation-type-filter` | A | Generated PDF pages. |
| PDF Form Required Field Checker | `pdf-form-required-field-checker` | B | Generated analysis report. |
| PDF Form Field Property Editor | `pdf-form-field-property-editor` | A | Generated PDF pages. |
| PDF Page Order Comparator | `pdf-page-order-comparator` | B | Generated analysis report. |
| PDF Page Range Extractor by Size | `pdf-page-range-extractor-by-size` | A | Generated PDF pages. |
| PDF Document Structure Inspector | `pdf-document-structure-inspector` | B | Generated analysis report. |
| PDF Print Settings Editor | `pdf-print-settings-editor` | A | Generated PDF pages. |
| PDF Named Destination Inspector | `pdf-named-destination-inspector` | B | Generated analysis report. |
| PDF Link Destination Editor | `pdf-link-destination-editor` | A | Generated PDF pages. |
| PDF Viewer Preferences Editor | `pdf-viewer-preferences-editor` | A | Generated PDF pages. |
| PDF Form Field Value Comparator | `pdf-form-field-value-comparator` | B | Generated analysis report. |
| PDF Page Content Fingerprint Exporter | `pdf-page-content-fingerprint-exporter` | B | Generated analysis report. |

## Image tools (119)

| Tool | Registry slug | Status | Result coverage |
| --- | --- | :---: | --- |
| Image Resizer | `image-resizer` | A | Generated raster image. |
| Image Compressor | `image-compressor` | A | Generated raster image. |
| Image Cropper | `image-cropper` | A | Generated raster image. |
| Image Rotator | `image-rotator` | A | Generated raster image. |
| Image Flipper | `image-flipper` | A | Generated raster image. |
| Image Converter | `image-converter` | A | Generated raster image. |
| Image Metadata Viewer | `image-metadata-viewer` | C | Existing visual inspection is the result. |
| Image Watermark | `image-watermark` | A | Generated raster image. |
| Image to Base64 | `image-to-base64` | C | Complete text, code, or structured result shown inline. |
| Image Color Palette | `image-color-palette` | C | Existing visual inspection is the result. |
| Image Blur & Pixelate | `image-blur-pixelate` | A | Generated raster image. |
| Image Collage Maker | `image-collage-maker` | A | Generated raster image. |
| Image Splitter | `image-splitter` | C | Generated tile images are displayed with individual downloads. |
| Image Color Picker | `image-color-picker` | C | Existing visual inspection is the result. |
| Image DPI Changer | `image-dpi-changer` | A | Generated raster image. |
| Image Annotator | `image-annotator` | A | Generated raster image. |
| Image Border & Frame | `image-border-frame` | A | Generated raster image. |
| Image Meme Generator | `image-meme-generator` | A | Generated raster image. |
| Image Redaction | `image-redaction` | A | Generated raster image. |
| Image Perspective Transform | `image-perspective-transform` | A | Generated raster image. |
| Image Background Color Changer | `image-background-color` | A | Generated raster image. |
| Image Shadow Generator | `image-shadow-generator` | A | Generated raster image. |
| Image Duotone Effect | `image-duotone` | A | Generated raster image. |
| Image Upscaler | `image-upscaler` | A | Generated raster image. |
| Image Sharpen | `image-sharpen` | A | Generated raster image. |
| Image Noise Reducer | `image-noise-reducer` | A | Generated raster image. |
| Image Background Remover | `image-background-remover` | A | Generated raster image. |
| Image Color Replacer | `image-color-replacer` | A | Generated raster image. |
| Image EXIF Remover | `image-exif-remover` | A | Generated raster image. |
| GIF Maker | `gif-maker` | C | Existing inline view plays the generated animation. |
| Image Side-by-Side Comparator | `image-comparator` | C | Existing interactive comparison includes the generated difference image. |
| Image Brightness & Contrast | `image-brightness-contrast` | A | Generated raster image. |
| Image Hue & Saturation | `image-hue-saturation` | A | Generated raster image. |
| Image Gradient Overlay | `image-gradient-overlay` | A | Generated raster image. |
| Image Rounded Corners | `image-rounded-corners` | A | Generated raster image. |
| Favicon Generator | `favicon-generator` | D | ZIP export. Download remains available. |
| SVG Optimizer | `svg-optimizer` | B | Generated markup is shown as inert source. Longer outputs can open the shared preview. |
| Image to ASCII Art | `image-to-ascii` | B | Generated ASCII art text. |
| Image Tint Generator | `image-tint` | A | Generated raster image. |
| Image Threshold | `image-threshold` | A | Generated raster image. |
| Image Posterize | `image-posterize` | A | Generated raster image. |
| Image Halftone | `image-halftone` | A | Generated raster image. |
| Image Vignette | `image-vignette` | A | Generated raster image. |
| Image Reflection | `image-reflection` | A | Generated raster image. |
| Image Padding / Canvas | `image-padding` | A | Generated raster image. |
| Image Contact Sheet | `image-contact-sheet` | A | Generated raster image. |
| Image to ICO | `image-to-ico` | A | Generated icon, where the browser decodes ICO. |
| Image Channel Splitter | `image-channel-split` | D | ZIP export. Download remains available. |
| Image Channel Mixer | `image-channel-mixer` | A | Generated raster image. |
| Image Histogram Viewer | `image-histogram` | A | Generated raster image. |
| Histogram Equalizer | `image-histogram-equalize` | A | Generated raster image. |
| Image Color Space | `image-color-space` | A | Generated raster image. |
| Image LUT Filter | `image-lut-filter` | A | Generated raster image. |
| Seamless Image Tile | `image-seamless-tile` | A | Generated raster image. |
| Circular Image Crop | `image-circular-crop` | A | Generated raster image. |
| Image Frame Mockup | `image-frame-mockup` | A | Generated raster image. |
| Image Palette Recolor | `image-palette-recolor` | A | Generated raster image. |
| Image Print Sheet | `image-print-sheet` | A | Generated raster image. |
| Image Batch Converter | `image-batch-convert` | D | ZIP export. Download remains available. |
| Image Lens Distortion Correction | `image-lens-distortion` | A | Generated raster image. |
| Image Film Grain Generator | `image-film-grain` | A | Generated raster image. |
| Image Solarization | `image-solarization` | A | Generated raster image. |
| Image Emboss Effect | `image-emboss` | A | Generated raster image. |
| Image Edge Detection | `image-edge-detection` | A | Generated raster image. |
| Image Dithering | `image-dithering` | A | Generated raster image. |
| Image White Balance Correction | `image-white-balance` | A | Generated raster image. |
| Image Exposure Correction | `image-exposure-correction` | A | Generated raster image. |
| Image Levels Editor | `image-levels-editor` | A | Generated raster image. |
| Image Alpha Channel Extractor | `image-alpha-extractor` | A | Generated raster image. |
| Image Chromatic Aberration Effect | `image-chromatic-aberration` | A | Generated raster image. |
| Image Curves Editor | `image-curves-editor` | A | Generated raster image. |
| Image Transparency Cleaner | `image-transparency-cleaner` | A | Generated raster image. |
| Image Safe Area Overlay | `image-safe-area-overlay` | A | Generated raster image. |
| Image Selective Color Editor | `image-selective-color` | A | Generated raster image. |
| Image Palette Quantizer | `image-palette-quantizer` | A | Generated raster image. |
| Image Alpha Mask Applicator | `image-alpha-mask-applicator` | A | Generated raster image. |
| Image Nine-Slice Generator | `image-nine-slice-generator` | C | All nine generated tiles are shown. The ZIP is downloadable. |
| Image Focus Peaking Analyzer | `image-focus-peaking` | A | Generated raster image. |
| SVG to PNG Converter | `svg-to-png` | A | Generated raster image. |
| Image Mipmap Generator | `image-mipmap-generator` | D | ZIP export. The first four generated levels are shown inline. |
| Image Transparent Margin Trimmer | `image-trim-transparent` | A | Generated raster image. |
| Image Color Blindness Simulator | `image-color-blindness-simulator` | A | Generated raster image. |
| Image Motion Blur Effect | `image-motion-blur` | A | Generated raster image. |
| Image Normal Map Generator | `image-normal-map` | A | Generated raster image. |
| Image Palette Contrast Analyzer | `image-palette-contrast` | B | Generated CSV report. |
| Image Luminance Mask Generator | `image-luminance-mask` | A | Generated raster image. |
| Image Convolution Kernel Editor | `image-kernel-editor` | A | Generated raster image. |
| Image Sprite Sheet Slicer | `image-sprite-sheet-slicer` | D | ZIP export. Up to 16 generated sprites are shown inline. |
| Image Pixel-Art Outline Generator | `image-pixel-outline` | A | Generated raster image. |
| Image Channel Clipping Analyzer | `image-channel-clipping-analyzer` | B | Generated CSV report. |
| Image Print Size Calculator | `image-print-size-calculator` | B | Generated CSV report. |
| Image False Color Generator | `image-false-color` | A | Generated raster image. |
| Image Gradient Map Editor | `image-gradient-map` | A | Generated raster image. |
| Image Exposure Bracketing Generator | `image-exposure-bracketing` | D | ZIP export. Download remains available. |
| Image Morphology Editor | `image-morphology` | A | Generated raster image. |
| Image Chroma Key | `image-chroma-key` | A | Generated raster image. |
| Image Aspect Ratio Analyzer | `image-aspect-ratio-analyzer` | B | Generated CSV report. |
| Image Watermark Tiler | `image-watermark-tiler` | A | Generated raster image. |
| Image Texture Analyzer | `image-texture-analyzer` | B | Generated CSV report. |
| Image Color Cast Analyzer | `image-color-cast-analyzer` | C | Complete JSON report shown inline. |
| Image Median Filter | `image-median-filter` | A | Generated raster image. |
| Image CLAHE Enhancer | `image-clahe` | A | Generated raster image. |
| Image Gamma Correction | `image-gamma-correction` | A | Generated raster image. |
| Image Fourier Spectrum Analyzer | `image-fourier-spectrum` | A | Generated raster image. |
| Image Radial Blur | `image-radial-blur` | A | Generated raster image. |
| Image Lens Vignette Correction | `image-lens-vignette-correction` | A | Generated raster image. |
| Image JPEG Artifact Analyzer | `image-jpeg-artifact-analyzer` | A | Generated raster image. |
| Image Defocus Estimator | `image-defocus-estimator` | C | Complete JSON report shown inline. |
| Image Frequency Separation | `image-frequency-separation` | A | Generated raster image. |
| Image Guided Filter | `image-guided-filter` | A | Generated raster image. |
| Image Local Contrast Enhancer | `image-local-contrast-enhancer` | A | Generated raster image. |
| Image Gradient Magnitude Analyzer | `image-gradient-magnitude-analyzer` | A | Generated raster image. |
| Image Symmetry Analyzer | `image-symmetry-analyzer` | A | Generated raster image. |
| Image Noise Level Estimator | `image-noise-level-estimator` | A | Generated raster image. |
| Image Seam Detector | `image-seam-detector` | A | Generated raster image. |
| Image Color Temperature Estimator | `image-color-temperature-estimator` | A | Generated raster image. |
| Image Gradient Mask Generator | `image-gradient-mask-generator` | A | Generated raster image. |
| Image Alpha Premultiplication Converter | `image-alpha-premultiplication-converter` | A | Generated appearance PNG. Exact TQRGBA1 pixel data is download-only. |
| Image Alignment Tool | `image-alignment-tool` | A | Generated raster image. |

## Document tools (69)

| Tool | Registry slug | Status | Result coverage |
| --- | --- | :---: | --- |
| DOCX to PDF | `docx-to-pdf` | A | Generated PDF pages. |
| DOCX to HTML | `docx-to-html` | B | Complete generated HTML source, including the downloaded document wrapper. |
| DOCX to Text | `docx-to-text` | C | Complete text, code, or structured result shown inline. |
| TXT to DOCX | `txt-to-docx` | A | Generated DOCX content. |
| RTF to Text | `rtf-to-text` | C | Complete text, code, or structured result shown inline. |
| HTML to DOCX | `html-to-docx` | A | Generated DOCX content. |
| Markdown to DOCX | `markdown-to-docx` | A | Generated DOCX content. |
| DOCX to Markdown | `docx-to-markdown` | C | Complete text, code, or structured result shown inline. |
| DOCX Document Inspector | `docx-inspector` | B | Generated Open XML inspection or extraction report. |
| DOCX Image Extractor | `docx-image-extractor` | D | ZIP export. Download remains available. |
| DOCX Metadata Cleaner | `docx-metadata-cleaner` | A | Generated DOCX content. |
| DOCX Hyperlink Extractor | `docx-hyperlink-extractor` | B | Generated Open XML inspection or extraction report. |
| DOCX Table Extractor | `docx-table-extractor` | B | Generated Open XML inspection or extraction report. |
| XLSX Workbook Inspector | `xlsx-inspector` | B | Generated Open XML inspection or extraction report. |
| XLSX Duplicate Row Remover | `xlsx-duplicate-row-remover` | A | Generated workbook cells. |
| XLSX Sheet Splitter | `xlsx-sheet-splitter` | D | ZIP export. Download remains available. |
| XLSX Sheet Merger | `xlsx-sheet-merger` | A | Generated workbook cells. |
| PPTX Media Extractor | `pptx-media-extractor` | D | ZIP export. Download remains available. |
| DOCX Text Replacer | `docx-text-replacer` | A | Generated DOCX content. |
| DOCX Comment Extractor | `docx-comment-extractor` | B | Generated Open XML inspection or extraction report. |
| DOCX Comment Remover | `docx-comment-remover` | A | Generated DOCX content. |
| DOCX Tracked Changes Inspector | `docx-tracked-changes-inspector` | B | Generated Open XML inspection or extraction report. |
| DOCX Heading Extractor | `docx-heading-extractor` | B | Generated Open XML inspection or extraction report. |
| DOCX Section Break Inspector | `docx-section-break-inspector` | B | Generated Open XML inspection or extraction report. |
| DOCX Style Inspector | `docx-style-inspector` | B | Generated Open XML inspection or extraction report. |
| XLSX Sheet Renamer | `xlsx-sheet-renamer` | A | Generated workbook cells. |
| XLSX Empty Row and Column Cleaner | `xlsx-empty-row-column-cleaner` | A | Generated workbook cells. |
| XLSX Column Extractor | `xlsx-column-extractor` | B | Generated Open XML inspection or extraction report. |
| XLSX Named Range Inspector | `xlsx-named-range-inspector` | B | Generated Open XML inspection or extraction report. |
| XLSX Formula Inspector | `xlsx-formula-inspector` | B | Generated Open XML inspection or extraction report. |
| PPTX Text Extractor | `pptx-text-extractor` | B | Generated Open XML inspection or extraction report. |
| PPTX Presentation Inspector | `pptx-presentation-inspector` | B | Generated Open XML inspection or extraction report. |
| DOCX Header and Footer Extractor | `docx-header-footer-extractor` | B | Generated Open XML inspection or extraction report. |
| DOCX Header and Footer Remover | `docx-header-footer-remover` | A | Generated DOCX content. |
| DOCX Footnote Extractor | `docx-footnote-extractor` | B | Generated Open XML inspection or extraction report. |
| DOCX Endnote Extractor | `docx-endnote-extractor` | B | Generated Open XML inspection or extraction report. |
| DOCX Bookmark Inspector | `docx-bookmark-inspector` | B | Generated Open XML inspection or extraction report. |
| DOCX Field Code Inspector | `docx-field-code-inspector` | B | Generated Open XML inspection or extraction report. |
| DOCX Table of Contents Inspector | `docx-toc-inspector` | B | Generated Open XML inspection or extraction report. |
| XLSX Hidden Sheet Inspector | `xlsx-hidden-sheet-inspector` | B | Generated Open XML inspection or extraction report. |
| XLSX Sheet Visibility Editor | `xlsx-sheet-visibility-editor` | A | Generated workbook cells. |
| XLSX Data Validation Inspector | `xlsx-data-validation-inspector` | B | Generated Open XML inspection or extraction report. |
| XLSX Conditional Formatting Inspector | `xlsx-conditional-formatting-inspector` | B | Generated Open XML inspection or extraction report. |
| XLSX External Link Inspector | `xlsx-external-link-inspector` | B | Generated Open XML inspection or extraction report. |
| XLSX Merged Cell Inspector | `xlsx-merged-cell-inspector` | B | Generated Open XML inspection or extraction report. |
| PPTX Hyperlink Inspector | `pptx-hyperlink-inspector` | B | Generated Open XML inspection or extraction report. |
| PPTX Slide Visibility Editor | `pptx-slide-visibility-editor` | A | Generated slide content. |
| DOCX Content Control Inspector | `docx-content-control-inspector` | B | Generated Open XML inspection or extraction report. |
| DOCX Hyperlink Remover | `docx-hyperlink-remover` | A | Generated DOCX content. |
| DOCX Image Inventory | `docx-image-inventory` | B | Generated Open XML inspection or extraction report. |
| DOCX Font Usage Inspector | `docx-font-usage-inspector` | B | Generated Open XML inspection or extraction report. |
| DOCX Language Inspector | `docx-language-inspector` | B | Generated Open XML inspection or extraction report. |
| DOCX Empty Paragraph Cleaner | `docx-empty-paragraph-cleaner` | A | Generated DOCX content. |
| DOCX Page Break Inspector | `docx-page-break-inspector` | B | Generated Open XML inspection or extraction report. |
| XLSX Cell Comment Extractor | `xlsx-cell-comment-extractor` | B | Generated Open XML inspection or extraction report. |
| XLSX Cell Comment Remover | `xlsx-cell-comment-remover` | A | Generated workbook cells. |
| XLSX Hyperlink Inspector | `xlsx-hyperlink-inspector` | B | Generated Open XML inspection or extraction report. |
| XLSX Formula to Value Converter | `xlsx-formula-to-value` | A | Generated workbook cells. |
| XLSX Row and Column Visibility Editor | `xlsx-row-column-visibility-editor` | A | Generated workbook cells. |
| XLSX Freeze Pane Editor | `xlsx-freeze-pane-editor` | A | Generated workbook cells. |
| PPTX Slide Layout Inspector | `pptx-slide-layout-inspector` | B | Generated Open XML inspection or extraction report. |
| PPTX Alternative Text Inspector | `pptx-alternative-text-inspector` | B | Generated Open XML inspection or extraction report. |
| DOCX Tracked Changes Acceptor | `docx-tracked-changes-acceptor` | A | Generated DOCX content. |
| DOCX Tracked Changes Rejector | `docx-tracked-changes-rejector` | A | Generated DOCX content. |
| DOCX List Numbering Inspector | `docx-list-numbering-inspector` | B | Generated Open XML inspection or extraction report. |
| XLSX Cell Format Inspector | `xlsx-cell-format-inspector` | B | Generated Open XML inspection or extraction report. |
| XLSX Workbook Protection Inspector | `xlsx-workbook-protection-inspector` | B | Generated Open XML inspection or extraction report. |
| PPTX Slide Dimensions Editor | `pptx-slide-dimensions-editor` | A | Generated slide content. |
| PPTX Theme Inspector | `pptx-theme-inspector` | B | Generated Open XML inspection or extraction report. |

## Converter tools (39)

| Tool | Registry slug | Status | Result coverage |
| --- | --- | :---: | --- |
| PDF to JPG | `pdf-to-jpg` | C | Page-image gallery with individual downloads. |
| PDF to Excel | `pdf-to-excel` | A | Generated workbook cells. |
| JPG to PDF | `jpg-to-pdf` | A | Generated PDF pages. |
| Image to PDF | `image-to-pdf` | A | Generated PDF pages. |
| CSV to JSON | `csv-to-json` | C | Complete text, code, or structured result shown inline. |
| JSON to CSV | `json-to-csv` | C | Complete text, code, or structured result shown inline. |
| XML to JSON | `xml-to-json` | C | Complete text, code, or structured result shown inline. |
| YAML to JSON | `yaml-to-json` | C | Complete text, code, or structured result shown inline. |
| JSON to XML Converter | `json-to-xml` | C | Complete text, code, or structured result shown inline. |
| TOML to JSON Converter | `toml-to-json` | C | Complete text, code, or structured result shown inline. |
| Unix Timestamp Converter | `unix-timestamp-converter` | C | Complete JSON report shown inline. |
| Number Base Converter | `number-base-converter` | C | Complete inline analysis, with a CSV export. |
| JSON to TOML Converter | `json-to-toml` | C | Complete text, code, or structured result shown inline. |
| Decimal to Fraction Converter | `decimal-to-fraction` | C | Complete text, code, or structured result shown inline. |
| JSON Lines to JSON Array Converter | `jsonl-to-json-array` | B | Generated text, source, or analysis export. |
| JSON to YAML Converter | `json-to-yaml` | B | Generated text, source, or analysis export. |
| JSON Array to JSON Lines Converter | `json-array-to-jsonl` | B | Generated text, source, or analysis export. |
| CSV to XML Converter | `csv-to-xml` | B | Generated text, source, or analysis export. |
| XML to CSV Converter | `xml-to-csv` | B | Generated text, source, or analysis export. |
| HTML Entities Encoder and Decoder | `html-entities` | B | Generated text, source, or analysis export. |
| JSON to TSV Converter | `json-to-tsv` | B | Generated text, source, or analysis export. |
| TSV to JSON Converter | `tsv-to-json` | B | Generated text, source, or analysis export. |
| CSV to Markdown Table | `csv-to-markdown-table` | B | Generated text, source, or analysis export. |
| Markdown Table to CSV | `markdown-table-to-csv` | B | Generated text, source, or analysis export. |
| JSON to INI Converter | `json-to-ini` | B | Generated text, source, or analysis export. |
| INI to JSON Converter | `ini-to-json` | B | Generated text, source, or analysis export. |
| SRT to WebVTT Converter | `srt-to-webvtt` | B | Generated text, source, or analysis export. |
| WebVTT to SRT Converter | `webvtt-to-srt` | B | Generated text, source, or analysis export. |
| SRT to Plain Text Converter | `srt-to-plain-text` | B | Generated text, source, or analysis export. |
| JSON to URL Query String | `json-to-url-query-string` | B | Generated text, source, or analysis export. |
| URL Query String to JSON | `url-query-string-to-json` | B | Generated text, source, or analysis export. |
| JSON to Java Properties | `json-to-java-properties` | B | Generated text, source, or analysis export. |
| Java Properties to JSON | `java-properties-to-json` | B | Generated text, source, or analysis export. |
| RGB to CMYK Converter | `rgb-to-cmyk` | B | Generated text, source, or analysis export. |
| CMYK to RGB Converter | `cmyk-to-rgb-converter` | C | Complete text, code, or structured result shown inline. |
| Fraction to Decimal Converter | `fraction-to-decimal-converter` | C | Complete text, code, or structured result shown inline. |
| Roman Numeral Converter | `roman-numeral-converter` | C | Complete text, code, or structured result shown inline. |
| CSV to SQL INSERT Converter | `csv-to-sql-insert` | C | Complete text, code, or structured result shown inline. |
| XML to YAML Converter | `xml-to-yaml-converter` | C | Complete text, code, or structured result shown inline. |

## Text tools (49)

| Tool | Registry slug | Status | Result coverage |
| --- | --- | :---: | --- |
| Word Counter | `word-counter` | C | Complete text, code, or structured result shown inline. |
| Character Counter | `character-counter` | C | Complete text, code, or structured result shown inline. |
| Case Converter | `case-converter` | C | Complete text, code, or structured result shown inline. |
| Text Reverser | `text-reverser` | C | Complete text, code, or structured result shown inline. |
| Markdown Editor | `markdown-editor` | C | Complete text, code, or structured result shown inline. |
| Text Diff Checker | `text-diff-checker` | C | Complete text, code, or structured result shown inline. |
| Remove Duplicate Lines | `remove-duplicate-lines` | C | Complete text, code, or structured result shown inline. |
| URL Slug Generator | `url-slug-generator` | C | Complete text, code, or structured result shown inline. |
| Regex Tester | `regex-tester` | C | Complete text, code, or structured result shown inline. |
| Text Line Sorter | `text-line-sorter` | C | Complete text, code, or structured result shown inline. |
| Text Find & Replace | `text-find-replace` | C | Complete text, code, or structured result shown inline. |
| Text N-Gram Analyzer | `text-ngram-analyzer` | B | Generated text, source, or analysis export. |
| Text Concordance Generator | `text-concordance` | B | Generated text, source, or analysis export. |
| Text Readability Analyzer | `text-readability` | C | Complete inline analysis, with a CSV export. |
| Text Unicode Inspector | `text-unicode-inspector` | B | Generated text, source, or analysis export. |
| Text Invisible Character Detector | `text-invisible-detector` | B | Generated text, source, or analysis export. |
| Text Unicode Normalizer | `text-unicode-normalizer` | C | Complete text, code, or structured result shown inline. |
| Text Column Extractor | `text-column-extractor` | B | Generated text, source, or analysis export. |
| Text Line Frequency Counter | `text-line-frequency` | B | Generated text, source, or analysis export. |
| Text Template Generator | `text-template-generator` | C | Complete text, code, or structured result shown inline. |
| Text Anonymizer | `text-anonymizer` | C | Complete text, code, or structured result shown inline. |
| Text Column Formatter | `text-column-formatter` | B | Generated text, source, or analysis export. |
| Text Outline Generator | `text-outline-generator` | C | Complete text, code, or structured result shown inline. |
| Text Sentence Splitter | `text-sentence-splitter` | B | Generated text, source, or analysis export. |
| Text Keyword Density Analyzer | `text-keyword-density` | B | Generated text, source, or analysis export. |
| Text Placeholder Extractor | `text-placeholder-extractor` | B | Generated text, source, or analysis export. |
| Text Markdown Table Formatter | `text-markdown-table-formatter` | C | Complete text, code, or structured result shown inline. |
| Text List Comparator | `text-list-comparator` | B | Generated text, source, or analysis export. |
| Text Find and Replace Batch | `text-find-replace-batch` | B | Generated text, source, or analysis export. |
| Text Line Ending Converter | `text-line-ending-converter` | B | Generated text, source, or analysis export. |
| Text Indentation Converter | `text-indentation-converter` | B | Generated text, source, or analysis export. |
| Text Delimiter Transformer | `text-delimiter-transformer` | B | Generated text, source, or analysis export. |
| Text Character Set Comparator | `text-character-set-comparator` | B | Generated text, source, or analysis export. |
| Text Sentence Length Analyzer | `text-sentence-length-analyzer` | B | Generated text, source, or analysis export. |
| Text Paragraph Organizer | `text-paragraph-organizer` | B | Generated text, source, or analysis export. |
| Text Acronym Extractor | `text-acronym-extractor` | B | Generated text, source, or analysis export. |
| Text Markdown Link Extractor | `text-markdown-link-extractor` | B | Generated text, source, or analysis export. |
| Text Repeated Phrase Finder | `text-repeated-phrase-finder` | B | Generated text, source, or analysis export. |
| Text Longest Common Subsequence | `text-longest-common-subsequence` | B | Generated text, source, or analysis export. |
| Text Levenshtein Distance Calculator | `text-levenshtein-distance-calculator` | B | Generated text, source, or analysis export. |
| Text Punctuation Analyzer | `text-punctuation-analyzer` | B | Generated text, source, or analysis export. |
| Text Number Extractor | `text-number-extractor` | B | Generated text, source, or analysis export. |
| Text Email Extractor | `text-email-extractor` | B | Generated text, source, or analysis export. |
| Text URL Extractor | `text-url-extractor` | B | Generated text, source, or analysis export. |
| Text Markdown Heading Renumberer | `text-markdown-heading-renumberer` | B | Generated text, source, or analysis export. |
| Text Word Wrap Formatter | `text-word-wrap-formatter` | C | Complete text, code, or structured result shown inline. |
| Text Bracket Pair Validator | `text-bracket-pair-validator` | C | Complete text, code, or structured result shown inline. |
| Text Duplicate Paragraph Finder | `text-duplicate-paragraph-finder` | B | Generated JSON report. The cleaned text is shown inline. |
| Text Markdown Reference Validator | `text-markdown-reference-validator` | C | Complete text, code, or structured result shown inline. |
