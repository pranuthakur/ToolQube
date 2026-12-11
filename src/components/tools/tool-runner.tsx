"use client";

import { Component, type ReactNode } from "react";
import dynamic from "next/dynamic";

const loading = () => (
  <div className="card animate-pulse p-6 md:p-8" aria-busy="true" aria-label="Loading tool">
    <div className="h-5 w-40 rounded bg-[var(--line)]" />
    <div className="mt-4 h-24 rounded-xl bg-[var(--line)]" />
    <div className="mt-4 h-11 w-36 rounded-lg bg-[var(--line)]" />
  </div>
);

const MergeTool = dynamic(() => import("./pdf-organize").then((m) => m.MergeTool), { loading });
const SplitTool = dynamic(() => import("./pdf-organize").then((m) => m.SplitTool), { loading });
const RotateTool = dynamic(() => import("./pdf-organize").then((m) => m.RotateTool), { loading });
const ExtractTool = dynamic(() => import("./pdf-organize").then((m) => m.ExtractTool), { loading });
const OrganizeTool = dynamic(() => import("./pdf-organize").then((m) => m.OrganizeTool), { loading });

const CompressTool = dynamic(() => import("./pdf-edit").then((m) => m.CompressTool), { loading });
const PdfToJpgTool = dynamic(() => import("./pdf-edit").then((m) => m.PdfToJpgTool), { loading });
const WatermarkTool = dynamic(() => import("./pdf-edit").then((m) => m.WatermarkTool), { loading });
const PageNumbersTool = dynamic(() => import("./pdf-edit").then((m) => m.PageNumbersTool), { loading });
const AddImagesTool = dynamic(() => import("./pdf-edit").then((m) => m.AddImagesTool), { loading });

const JpgToPdfTool = dynamic(() => import("./image-tools").then((m) => m.JpgToPdfTool), { loading });
const ImageToPdfTool = dynamic(() => import("./image-tools").then((m) => m.ImageToPdfTool), { loading });

const PdfToExcelTool = dynamic(() => import("./pdf-to-excel").then((m) => m.PdfToExcelTool), { loading });

const ImageResizeTool = dynamic(() => import("./image-resize").then((m) => m.ImageResizeTool), { loading });
const ImageCompressTool = dynamic(() => import("./image-compress").then((m) => m.ImageCompressTool), { loading });
const ImageCropTool = dynamic(() => import("./image-transform").then((m) => m.CropTool), { loading });
const ImageRotateTool = dynamic(() => import("./image-transform").then((m) => m.RotateImgTool), { loading });
const ImageFlipTool = dynamic(() => import("./image-transform").then((m) => m.FlipTool), { loading });
const ImageConvertTool = dynamic(() => import("./image-transform").then((m) => m.ConvertImgTool), { loading });
const ImageMetadataTool = dynamic(() => import("./image-metadata").then((m) => m.MetadataTool), { loading });
const WordCounterTool = dynamic(() => import("./text-tools").then((m) => m.WordCounterTool), { loading });
const CharacterCounterTool = dynamic(() => import("./text-tools").then((m) => m.CharacterCounterTool), { loading });
const CaseConverterTool = dynamic(() => import("./text-tools").then((m) => m.CaseConverterTool), { loading });
const TextReverserTool = dynamic(() => import("./text-tools").then((m) => m.TextReverserTool), { loading });
const MarkdownTool = dynamic(() => import("./markdown-editor").then((m) => m.MarkdownTool), { loading });
const DocxToPdfTool = dynamic(() => import("./document-tools").then((m) => m.DocxToPdfTool), { loading });
const DocxToHtmlTool = dynamic(() => import("./document-tools").then((m) => m.DocxToHtmlTool), { loading });
const DocxToTextTool = dynamic(() => import("./document-tools").then((m) => m.DocxToTextTool), { loading });
const TxtToDocxTool = dynamic(() => import("./document-tools").then((m) => m.TxtToDocxTool), { loading });
const RtfToTextTool = dynamic(() => import("./document-tools").then((m) => m.RtfToTextTool), { loading });
const PdfToPngTool = dynamic(() => import("./pdf-to-png").then((m) => m.PdfToPngTool), { loading });
const SignTool = dynamic(() => import("./sign-pdf").then((m) => m.SignTool), { loading });
const ImgWatermarkTool = dynamic(() => import("./image-watermark").then((m) => m.ImgWatermarkTool), { loading });
const TextDiffTool = dynamic(() => import("./text-diff").then((m) => m.TextDiffTool), { loading });
const CsvToJsonTool = dynamic(() => import("./csv-to-json").then((m) => m.CsvToJsonTool), { loading });
const PdfToWordTool = dynamic(() => import("./pdf-to-word").then((m) => m.PdfToWordTool), { loading });
const PdfMetadataTool = dynamic(() => import("./pdf-metadata").then((m) => m.PdfMetadataTool), { loading });
const ImageToBase64Tool = dynamic(() => import("./image-to-base64").then((m) => m.ImageToBase64Tool), { loading });
const DedupLinesTool = dynamic(() => import("./text-clean").then((m) => m.DedupLinesTool), { loading });
const JsonToCsvTool = dynamic(() => import("./json-to-csv").then((m) => m.JsonToCsvTool), { loading });
const ImageColorPaletteTool = dynamic(() => import("./image-color-palette").then((m) => m.ImageColorPaletteTool), { loading });
const ImageBlurPixelateTool = dynamic(() => import("./image-blur-pixelate").then((m) => m.ImageBlurPixelateTool), { loading });
const PdfToTextTool = dynamic(() => import("./pdf-to-text").then((m) => m.PdfToTextTool), { loading });
const HtmlToDocxTool = dynamic(() => import("./html-to-docx").then((m) => m.HtmlToDocxTool), { loading });
const ImageCollageTool = dynamic(() => import("./image-advanced").then((m) => m.ImageCollageTool), { loading });
const ImageSplitterTool = dynamic(() => import("./image-advanced").then((m) => m.ImageSplitterTool), { loading });
const ImageColorPickerTool = dynamic(() => import("./image-advanced").then((m) => m.ImageColorPickerTool), { loading });
const ImageDpiChangerTool = dynamic(() => import("./image-advanced").then((m) => m.ImageDpiChangerTool), { loading });
const PdfCompareTool = dynamic(() => import("./pdf-compare").then((m) => m.PdfCompareTool), { loading });
const PdfCropTool = dynamic(() => import("./pdf-crop").then((m) => m.PdfCropTool), { loading });
const ImageAnnotatorTool = dynamic(() => import("./image-creative").then((m) => m.ImageAnnotatorTool), { loading });
const ImageBorderTool = dynamic(() => import("./image-creative").then((m) => m.ImageBorderTool), { loading });
const ImageMemeTool = dynamic(() => import("./image-creative").then((m) => m.ImageMemeTool), { loading });
const ImageRedactionTool = dynamic(() => import("./image-creative").then((m) => m.ImageRedactionTool), { loading });
const ImagePerspectiveTransformTool = dynamic(() => import("./image-effects").then((m) => m.ImagePerspectiveTransformTool), { loading });
const ImageBackgroundColorTool = dynamic(() => import("./image-effects").then((m) => m.ImageBackgroundColorTool), { loading });
const ImageShadowGeneratorTool = dynamic(() => import("./image-effects").then((m) => m.ImageShadowGeneratorTool), { loading });
const ImageDuotoneTool = dynamic(() => import("./image-effects").then((m) => m.ImageDuotoneTool), { loading });
const PdfHeaderFooterTool = dynamic(() => import("./pdf-header-footer").then((m) => m.PdfHeaderFooterTool), { loading });
const ImageUpscalerTool = dynamic(() => import("./image-batch").then((m) => m.ImageUpscalerTool), { loading });
const ImageSharpenTool = dynamic(() => import("./image-batch").then((m) => m.ImageSharpenTool), { loading });
const ImageNoiseReducerTool = dynamic(() => import("./image-batch").then((m) => m.ImageNoiseReducerTool), { loading });
const ImageBackgroundRemoverTool = dynamic(() => import("./image-batch").then((m) => m.ImageBackgroundRemoverTool), { loading });
const ImageColorReplacerTool = dynamic(() => import("./image-batch").then((m) => m.ImageColorReplacerTool), { loading });
const ImageExifRemoverTool = dynamic(() => import("./image-exif-gif").then((m) => m.ImageExifRemoverTool), { loading });
const GifMakerTool = dynamic(() => import("./image-exif-gif").then((m) => m.GifMakerTool), { loading });
const ImageComparatorTool = dynamic(() => import("./image-comparator").then((m) => m.ImageComparatorTool), { loading });
const PdfFlattenTool = dynamic(() => import("./pdf-batch").then((m) => m.PdfFlattenTool), { loading });
const PdfPageSizeChangerTool = dynamic(() => import("./pdf-batch").then((m) => m.PdfPageSizeChangerTool), { loading });
const PdfRedactionTool = dynamic(() => import("./pdf-batch").then((m) => m.PdfRedactionTool), { loading });

const ImageBrightnessTool = dynamic(() => import("./image-adjust").then((m) => m.ImageBrightnessTool), { loading });
const ImageHueSatTool = dynamic(() => import("./image-adjust").then((m) => m.ImageHueSatTool), { loading });
const ImageGradientOverlayTool = dynamic(() => import("./image-adjust").then((m) => m.ImageGradientOverlayTool), { loading });
const ImageRoundedCornersTool = dynamic(() => import("./image-adjust").then((m) => m.ImageRoundedCornersTool), { loading });
const FaviconGeneratorTool = dynamic(() => import("./image-adjust").then((m) => m.FaviconGeneratorTool), { loading });
const SvgOptimizerTool = dynamic(() => import("./image-adjust").then((m) => m.SvgOptimizerTool), { loading });
const AsciiArtTool = dynamic(() => import("./image-adjust").then((m) => m.AsciiArtTool), { loading });
const ImageTintTool = dynamic(() => import("./image-adjust").then((m) => m.ImageTintTool), { loading });
const ImageThresholdTool = dynamic(() => import("./image-adjust").then((m) => m.ImageThresholdTool), { loading });
const ImagePosterizeTool = dynamic(() => import("./image-adjust").then((m) => m.ImagePosterizeTool), { loading });
const ImageColorSpaceTool = dynamic(() => import("./image-adjust2").then((m) => m.ImageColorSpaceTool), { loading });
const ImageLutTool = dynamic(() => import("./image-adjust2").then((m) => m.ImageLutTool), { loading });
const ImageHistogramTool = dynamic(() => import("./image-adjust2").then((m) => m.ImageHistogramTool), { loading });
const ImageHistogramEqualizeTool = dynamic(() => import("./image-adjust2").then((m) => m.ImageHistogramEqualizeTool), { loading });
const ImageVignetteTool = dynamic(() => import("./image-fx").then((m) => m.ImageVignetteTool), { loading });
const ImageHalftoneTool = dynamic(() => import("./image-fx").then((m) => m.ImageHalftoneTool), { loading });
const ImageReflectionTool = dynamic(() => import("./image-fx").then((m) => m.ImageReflectionTool), { loading });
const ImagePaddingTool = dynamic(() => import("./image-fx").then((m) => m.ImagePaddingTool), { loading });
const ImageCircularCropTool = dynamic(() => import("./image-fx").then((m) => m.ImageCircularCropTool), { loading });
const ImageSeamlessTileTool = dynamic(() => import("./image-fx").then((m) => m.ImageSeamlessTileTool), { loading });
const ImageMockupTool = dynamic(() => import("./image-fx").then((m) => m.ImageMockupTool), { loading });
const ContactSheetTool = dynamic(() => import("./image-gen").then((m) => m.ContactSheetTool), { loading });
const ImageIcoTool = dynamic(() => import("./image-gen").then((m) => m.ImageIcoTool), { loading });
const ImageChannelSplitTool = dynamic(() => import("./image-gen").then((m) => m.ImageChannelSplitTool), { loading });
const ImageChannelMixerTool = dynamic(() => import("./image-gen").then((m) => m.ImageChannelMixerTool), { loading });
const ImagePaletteRecolorTool = dynamic(() => import("./image-gen").then((m) => m.ImagePaletteRecolorTool), { loading });
const ImagePrintSheetTool = dynamic(() => import("./image-gen").then((m) => m.ImagePrintSheetTool), { loading });
const ImageBatchConvertTool = dynamic(() => import("./image-gen").then((m) => m.ImageBatchConvertTool), { loading });
const PdfOcrTool = dynamic(() => import("./pdf-advanced").then((m) => m.PdfOcrTool), { loading });
const PdfBookletTool = dynamic(() => import("./pdf-advanced").then((m) => m.PdfBookletTool), { loading });
const PdfPageLabelsTool = dynamic(() => import("./pdf-advanced").then((m) => m.PdfPageLabelsTool), { loading });
const PdfBatesTool = dynamic(() => import("./pdf-advanced").then((m) => m.PdfBatesTool), { loading });
const PdfExtractImagesTool = dynamic(() => import("./pdf-advanced").then((m) => m.PdfExtractImagesTool), { loading });
const PdfRemoveAnnotationsTool = dynamic(() => import("./pdf-advanced").then((m) => m.PdfRemoveAnnotationsTool), { loading });
const PdfAddLinksTool = dynamic(() => import("./pdf-advanced").then((m) => m.PdfAddLinksTool), { loading });
const PdfNUpTool = dynamic(() => import("./pdf-more").then((m) => m.PdfNUpTool), { loading });
const PdfGrayscaleTool = dynamic(() => import("./pdf-more").then((m) => m.PdfGrayscaleTool), { loading });
const PdfAConverterTool = dynamic(() => import("./pdf-more").then((m) => m.PdfAConverterTool), { loading });
const PdfEncryptTool = dynamic(() => import("./pdf-security").then((m) => m.PdfEncryptTool), { loading });
const PdfDecryptTool = dynamic(() => import("./pdf-security").then((m) => m.PdfDecryptTool), { loading });
const PdfRepairTool = dynamic(() => import("./pdf-more").then((m) => m.PdfRepairTool), { loading });
const PdfPageBackgroundTool = dynamic(() => import("./pdf-more").then((m) => m.PdfPageBackgroundTool), { loading });
const UrlSlugTool = dynamic(() => import("./text-more").then((m) => m.UrlSlugTool), { loading });
const RegexTesterTool = dynamic(() => import("./text-more").then((m) => m.RegexTesterTool), { loading });
const LineSorterTool = dynamic(() => import("./text-more").then((m) => m.LineSorterTool), { loading });
const TextFindReplaceTool = dynamic(() => import("./text-more").then((m) => m.TextFindReplaceTool), { loading });
const XmlToJsonTool = dynamic(() => import("./convert-more").then((m) => m.XmlToJsonTool), { loading });
const YamlToJsonTool = dynamic(() => import("./convert-more").then((m) => m.YamlToJsonTool), { loading });
const MarkdownToDocxTool = dynamic(() => import("./docx-md").then((m) => m.MarkdownToDocxTool), { loading });
const DocxToMarkdownTool = dynamic(() => import("./docx-md").then((m) => m.DocxToMarkdownTool), { loading });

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
  "watermark-pdf": WatermarkTool,
  "page-numbers": PageNumbersTool,
  "add-images": AddImagesTool,
  "pdf-to-excel": PdfToExcelTool,
  "image-resizer": ImageResizeTool,
  "image-compressor": ImageCompressTool,
  "image-cropper": ImageCropTool,
  "image-rotator": ImageRotateTool,
  "image-flipper": ImageFlipTool,
  "image-converter": ImageConvertTool,
  "image-metadata-viewer": ImageMetadataTool,
  "word-counter": WordCounterTool,
  "character-counter": CharacterCounterTool,
  "case-converter": CaseConverterTool,
  "text-reverser": TextReverserTool,
  "markdown-editor": MarkdownTool,
  "docx-to-pdf": DocxToPdfTool,
  "docx-to-html": DocxToHtmlTool,
  "docx-to-text": DocxToTextTool,
  "txt-to-docx": TxtToDocxTool,
  "rtf-to-text": RtfToTextTool,
  "pdf-to-png": PdfToPngTool,
  "sign-pdf": SignTool,
  "image-watermark": ImgWatermarkTool,
  "text-diff-checker": TextDiffTool,
  "csv-to-json": CsvToJsonTool,
  "pdf-to-word": PdfToWordTool,
  "pdf-metadata-editor": PdfMetadataTool,
  "image-to-base64": ImageToBase64Tool,
  "remove-duplicate-lines": DedupLinesTool,
  "json-to-csv": JsonToCsvTool,
  "image-color-palette": ImageColorPaletteTool,
  "image-blur-pixelate": ImageBlurPixelateTool,
  "pdf-to-text": PdfToTextTool,
  "html-to-docx": HtmlToDocxTool,
  "image-collage-maker": ImageCollageTool,
  "image-splitter": ImageSplitterTool,
  "image-color-picker": ImageColorPickerTool,
  "image-dpi-changer": ImageDpiChangerTool,
  "pdf-compare": PdfCompareTool,
  "pdf-crop": PdfCropTool,
  "image-annotator": ImageAnnotatorTool,
  "image-border-frame": ImageBorderTool,
  "image-meme-generator": ImageMemeTool,
  "image-redaction": ImageRedactionTool,
  "image-perspective-transform": ImagePerspectiveTransformTool,
  "image-background-color": ImageBackgroundColorTool,
  "image-shadow-generator": ImageShadowGeneratorTool,
  "image-duotone": ImageDuotoneTool,
  "pdf-header-footer": PdfHeaderFooterTool,
  "image-upscaler": ImageUpscalerTool,
  "image-sharpen": ImageSharpenTool,
  "image-noise-reducer": ImageNoiseReducerTool,
  "image-background-remover": ImageBackgroundRemoverTool,
  "image-color-replacer": ImageColorReplacerTool,
  "image-exif-remover": ImageExifRemoverTool,
  "gif-maker": GifMakerTool,
  "image-comparator": ImageComparatorTool,
  "pdf-flatten": PdfFlattenTool,
  "pdf-page-size-changer": PdfPageSizeChangerTool,
  "pdf-redaction": PdfRedactionTool,
  "image-brightness-contrast": ImageBrightnessTool,
  "image-hue-saturation": ImageHueSatTool,
  "image-gradient-overlay": ImageGradientOverlayTool,
  "image-rounded-corners": ImageRoundedCornersTool,
  "favicon-generator": FaviconGeneratorTool,
  "svg-optimizer": SvgOptimizerTool,
  "image-to-ascii": AsciiArtTool,
  "image-tint": ImageTintTool,
  "image-threshold": ImageThresholdTool,
  "image-posterize": ImagePosterizeTool,
  "image-halftone": ImageHalftoneTool,
  "image-vignette": ImageVignetteTool,
  "image-reflection": ImageReflectionTool,
  "image-padding": ImagePaddingTool,
  "image-contact-sheet": ContactSheetTool,
  "image-to-ico": ImageIcoTool,
  "image-channel-split": ImageChannelSplitTool,
  "image-channel-mixer": ImageChannelMixerTool,
  "image-histogram": ImageHistogramTool,
  "image-histogram-equalize": ImageHistogramEqualizeTool,
  "image-color-space": ImageColorSpaceTool,
  "image-lut-filter": ImageLutTool,
  "image-seamless-tile": ImageSeamlessTileTool,
  "image-circular-crop": ImageCircularCropTool,
  "image-frame-mockup": ImageMockupTool,
  "image-palette-recolor": ImagePaletteRecolorTool,
  "image-print-sheet": ImagePrintSheetTool,
  "image-batch-convert": ImageBatchConvertTool,
  "pdf-ocr": PdfOcrTool,
  "pdf-booklet": PdfBookletTool,
  "pdf-page-labels": PdfPageLabelsTool,
  "pdf-bates-numbering": PdfBatesTool,
  "extract-pdf-images": PdfExtractImagesTool,
  "remove-pdf-annotations": PdfRemoveAnnotationsTool,
  "add-links-pdf": PdfAddLinksTool,
  "pdf-n-up": PdfNUpTool,
  "pdf-grayscale": PdfGrayscaleTool,
  "pdf-to-pdfa": PdfAConverterTool,
  "encrypt-pdf": PdfEncryptTool,
  "decrypt-pdf": PdfDecryptTool,
  "pdf-repair": PdfRepairTool,
  "pdf-page-background": PdfPageBackgroundTool,
  "url-slug-generator": UrlSlugTool,
  "regex-tester": RegexTesterTool,
  "text-line-sorter": LineSorterTool,
  "text-find-replace": TextFindReplaceTool,
  "xml-to-json": XmlToJsonTool,
  "yaml-to-json": YamlToJsonTool,
  "markdown-to-docx": MarkdownToDocxTool,
  "docx-to-markdown": DocxToMarkdownTool,
};

class ToolErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="card p-8 text-center">
          <p className="font-semibold">This tool failed to load.</p>
          <p className="mt-1 text-sm text-[var(--muted)]">Please refresh the page and try again.</p>
          <button className="btn btn-primary mt-4 px-5 py-2.5 text-sm" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function ToolRunner({ slug }: { slug: string }) {
  const C = COMPONENTS[slug];
  if (!C) return <p className="text-[var(--muted)]">This tool is not available yet.</p>;
  return (
    <ToolErrorBoundary key={slug}>
      <C />
    </ToolErrorBoundary>
  );
}
