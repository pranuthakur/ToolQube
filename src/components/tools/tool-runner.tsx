"use client";

import { Component, type ReactNode, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";

const loading = () => (
  <div className="card animate-pulse p-6 md:p-8" data-tool-loading="true" aria-busy="true" aria-label="Loading tool">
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
const ImageLensDistortionTool = dynamic(() => import("./image-lab").then((m) => m.ImageLensDistortionTool), { loading });
const ImageFilmGrainTool = dynamic(() => import("./image-lab").then((m) => m.ImageFilmGrainTool), { loading });
const ImageSolarizationTool = dynamic(() => import("./image-lab").then((m) => m.ImageSolarizationTool), { loading });
const ImageEmbossTool = dynamic(() => import("./image-lab").then((m) => m.ImageEmbossTool), { loading });
const ImageEdgeDetectionTool = dynamic(() => import("./image-lab").then((m) => m.ImageEdgeDetectionTool), { loading });
const ImageDitheringTool = dynamic(() => import("./image-lab").then((m) => m.ImageDitheringTool), { loading });
const ImageWhiteBalanceTool = dynamic(() => import("./image-lab").then((m) => m.ImageWhiteBalanceTool), { loading });
const ImageExposureTool = dynamic(() => import("./image-lab").then((m) => m.ImageExposureTool), { loading });
const ImageLevelsTool = dynamic(() => import("./image-lab").then((m) => m.ImageLevelsTool), { loading });
const ImageAlphaExtractorTool = dynamic(() => import("./image-lab").then((m) => m.ImageAlphaExtractorTool), { loading });
const PdfPosterTilerTool = dynamic(() => import("./pdf-expansion").then((m) => m.PdfPosterTilerTool), { loading });
const PdfMirrorPagesTool = dynamic(() => import("./pdf-expansion").then((m) => m.PdfMirrorPagesTool), { loading });
const PdfPageScalingTool = dynamic(() => import("./pdf-expansion").then((m) => m.PdfPageScalingTool), { loading });
const PdfPageAlignmentTool = dynamic(() => import("./pdf-expansion").then((m) => m.PdfPageAlignmentTool), { loading });
const PdfBlankPageDetectorTool = dynamic(() => import("./pdf-expansion").then((m) => m.PdfBlankPageDetectorTool), { loading });
const PdfPageSizeAnalyzerTool = dynamic(() => import("./pdf-expansion").then((m) => m.PdfPageSizeAnalyzerTool), { loading });
const ImageChromaticAberrationTool = dynamic(() => import("./image-lab").then((m) => m.ImageChromaticAberrationTool), { loading });
const ImageCurvesEditorTool = dynamic(() => import("./image-lab").then((m) => m.ImageCurvesEditorTool), { loading });
const ImageTransparencyCleanerTool = dynamic(() => import("./image-lab").then((m) => m.ImageTransparencyCleanerTool), { loading });
const ImageSafeAreaTool = dynamic(() => import("./image-lab").then((m) => m.ImageSafeAreaTool), { loading });
const ImageSelectiveColorTool = dynamic(() => import("./image-expansion").then((m) => m.ImageSelectiveColorTool), { loading });
const ImagePaletteQuantizerTool = dynamic(() => import("./image-expansion").then((m) => m.ImagePaletteQuantizerTool), { loading });
const ImageAlphaMaskApplicatorTool = dynamic(() => import("./image-expansion").then((m) => m.ImageAlphaMaskApplicatorTool), { loading });
const ImageNineSliceTool = dynamic(() => import("./image-expansion").then((m) => m.ImageNineSliceTool), { loading });
const ImageFocusPeakingTool = dynamic(() => import("./image-expansion").then((m) => m.ImageFocusPeakingTool), { loading });
const SvgToPngTool = dynamic(() => import("./image-expansion").then((m) => m.SvgToPngTool), { loading });
const ImageMipmapTool = dynamic(() => import("./image-expansion").then((m) => m.ImageMipmapTool), { loading });
const ImageTrimTransparentTool = dynamic(() => import("./image-expansion").then((m) => m.ImageTrimTransparentTool), { loading });
const ImageColorBlindnessTool = dynamic(() => import("./image-expansion").then((m) => m.ImageColorBlindnessTool), { loading });
const ImageMotionBlurTool = dynamic(() => import("./image-expansion").then((m) => m.ImageMotionBlurTool), { loading });
const ImageNormalMapTool = dynamic(() => import("./image-expansion-b4").then((m) => m.ImageNormalMapTool), { loading });
const ImagePaletteContrastTool = dynamic(() => import("./image-expansion-b4").then((m) => m.ImagePaletteContrastTool), { loading });
const ImageLuminanceMaskTool = dynamic(() => import("./image-expansion-b4").then((m) => m.ImageLuminanceMaskTool), { loading });
const ImageKernelEditorTool = dynamic(() => import("./image-expansion-b4").then((m) => m.ImageKernelEditorTool), { loading });
const PdfMarginAdjusterTool = dynamic(() => import("./pdf-expansion-b4").then((m) => m.PdfMarginAdjusterTool), { loading });
const PdfPageBoxInspectorTool = dynamic(() => import("./pdf-expansion-b4").then((m) => m.PdfPageBoxInspectorTool), { loading });
const PdfDuplicatePageDetectorTool = dynamic(() => import("./pdf-expansion-b4").then((m) => m.PdfDuplicatePageDetectorTool), { loading });
const PdfFontInspectorTool = dynamic(() => import("./pdf-expansion-b4").then((m) => m.PdfFontInspectorTool), { loading });
const PdfLinkExtractorTool = dynamic(() => import("./pdf-expansion-b4").then((m) => m.PdfLinkExtractorTool), { loading });
const PdfAnnotationInspectorTool = dynamic(() => import("./pdf-expansion-b4").then((m) => m.PdfAnnotationInspectorTool), { loading });
const PdfPageBoxEditorTool = dynamic(() => import("./pdf-expansion-b5").then((m) => m.PdfPageBoxEditorTool), { loading });
const PdfColorUsageAnalyzerTool = dynamic(() => import("./pdf-expansion-b5").then((m) => m.PdfColorUsageAnalyzerTool), { loading });
const PdfInkCoverageEstimatorTool = dynamic(() => import("./pdf-expansion-b5").then((m) => m.PdfInkCoverageEstimatorTool), { loading });
const PdfPrintCostCalculatorTool = dynamic(() => import("./pdf-expansion-b5").then((m) => m.PdfPrintCostCalculatorTool), { loading });
const PdfAttachmentExtractorTool = dynamic(() => import("./pdf-expansion-b5").then((m) => m.PdfAttachmentExtractorTool), { loading });
const PdfAttachmentEmbedderTool = dynamic(() => import("./pdf-expansion-b5").then((m) => m.PdfAttachmentEmbedderTool), { loading });
const PdfFormFieldInspectorTool = dynamic(() => import("./pdf-expansion-b5").then((m) => m.PdfFormFieldInspectorTool), { loading });
const PdfFormDataExporterTool = dynamic(() => import("./pdf-expansion-b5").then((m) => m.PdfFormDataExporterTool), { loading });
const TextNgramAnalyzerTool = dynamic(() => import("./text-expansion-b5").then((m) => m.TextNgramAnalyzerTool), { loading });
const TextConcordanceTool = dynamic(() => import("./text-expansion-b5").then((m) => m.TextConcordanceTool), { loading });
const TextReadabilityAnalyzerTool = dynamic(() => import("./text-expansion-b6").then((m) => m.TextReadabilityAnalyzerTool), { loading });
const TextUnicodeInspectorTool = dynamic(() => import("./text-expansion-b6").then((m) => m.TextUnicodeInspectorTool), { loading });
const TextInvisibleDetectorTool = dynamic(() => import("./text-expansion-b6").then((m) => m.TextInvisibleDetectorTool), { loading });
const TextUnicodeNormalizerTool = dynamic(() => import("./text-expansion-b6").then((m) => m.TextUnicodeNormalizerTool), { loading });
const TextColumnExtractorTool = dynamic(() => import("./text-expansion-b6").then((m) => m.TextColumnExtractorTool), { loading });
const TextLineFrequencyTool = dynamic(() => import("./text-expansion-b6").then((m) => m.TextLineFrequencyTool), { loading });
const JsonToXmlTool = dynamic(() => import("./converter-expansion-b6").then((m) => m.JsonToXmlTool), { loading });
const TomlToJsonTool = dynamic(() => import("./converter-expansion-b6").then((m) => m.TomlToJsonTool), { loading });
const UnixTimestampConverterTool = dynamic(() => import("./converter-expansion-b6").then((m) => m.UnixTimestampConverterTool), { loading });
const NumberBaseConverterTool = dynamic(() => import("./converter-expansion-b6").then((m) => m.NumberBaseConverterTool), { loading });
const DocxInspectorTool = dynamic(() => import("./office-expansion-b7").then((m) => m.DocxInspectorTool), { loading });
const DocxImageExtractorTool = dynamic(() => import("./office-expansion-b7").then((m) => m.DocxImageExtractorTool), { loading });
const DocxMetadataCleanerTool = dynamic(() => import("./office-expansion-b7").then((m) => m.DocxMetadataCleanerTool), { loading });
const DocxHyperlinkExtractorTool = dynamic(() => import("./office-expansion-b7").then((m) => m.DocxHyperlinkExtractorTool), { loading });
const DocxTableExtractorTool = dynamic(() => import("./office-expansion-b7").then((m) => m.DocxTableExtractorTool), { loading });
const XlsxInspectorTool = dynamic(() => import("./office-expansion-b7").then((m) => m.XlsxInspectorTool), { loading });
const XlsxDuplicateRowRemoverTool = dynamic(() => import("./office-expansion-b7").then((m) => m.XlsxDuplicateRowRemoverTool), { loading });
const XlsxSheetSplitterTool = dynamic(() => import("./office-expansion-b7").then((m) => m.XlsxSheetSplitterTool), { loading });
const XlsxSheetMergerTool = dynamic(() => import("./office-expansion-b7").then((m) => m.XlsxSheetMergerTool), { loading });
const PptxMediaExtractorTool = dynamic(() => import("./office-expansion-b7").then((m) => m.PptxMediaExtractorTool), { loading });
const PdfFormDataImporterTool = dynamic(() => import("./final-expansion").then((m) => m.PdfFormDataImporterTool), { loading });
const PdfBookmarkEditorTool = dynamic(() => import("./final-expansion").then((m) => m.PdfBookmarkEditorTool), { loading });
const PdfBlankPageInserterTool = dynamic(() => import("./final-expansion").then((m) => m.PdfBlankPageInserterTool), { loading });
const PdfThumbnailExporterTool = dynamic(() => import("./final-expansion").then((m) => m.PdfThumbnailExporterTool), { loading });
const ImageSpriteSheetSlicerTool = dynamic(() => import("./final-expansion").then((m) => m.ImageSpriteSheetSlicerTool), { loading });
const ImagePixelOutlineTool = dynamic(() => import("./final-expansion").then((m) => m.ImagePixelOutlineTool), { loading });
const TextTemplateGeneratorTool = dynamic(() => import("./final-expansion").then((m) => m.TextTemplateGeneratorTool), { loading });
const TextAnonymizerTool = dynamic(() => import("./final-expansion").then((m) => m.TextAnonymizerTool), { loading });
const JsonToTomlTool = dynamic(() => import("./final-expansion").then((m) => m.JsonToTomlTool), { loading });
const DecimalToFractionTool = dynamic(() => import("./final-expansion").then((m) => m.DecimalToFractionTool), { loading });
const PdfPageNumberExtractorTool = dynamic(() => import("./pdf-expansion-250-b1").then((m) => m.PdfPageNumberExtractorTool), { loading });
const PdfTocGeneratorTool = dynamic(() => import("./pdf-expansion-250-b1").then((m) => m.PdfTocGeneratorTool), { loading });
const PdfContactSheetGeneratorTool = dynamic(() => import("./pdf-expansion-250-b1").then((m) => m.PdfContactSheetGeneratorTool), { loading });
const PdfPageTextDensityTool = dynamic(() => import("./pdf-expansion-250-b1").then((m) => m.PdfPageTextDensityTool), { loading });
const PdfPageColorClassifierTool = dynamic(() => import("./pdf-expansion-250-b1").then((m) => m.PdfPageColorClassifierTool), { loading });
const PdfJavascriptActionInspectorTool = dynamic(() => import("./pdf-expansion-250-b1").then((m) => m.PdfJavascriptActionInspectorTool), { loading });
const PdfDimensionNormalizerTool = dynamic(() => import("./pdf-expansion-250-b1").then((m) => m.PdfDimensionNormalizerTool), { loading });
const PdfContentBoundsDetectorTool = dynamic(() => import("./pdf-expansion-250-b1").then((m) => m.PdfContentBoundsDetectorTool), { loading });
const PdfImageResolutionAuditorTool = dynamic(() => import("./pdf-expansion-250-b1").then((m) => m.PdfImageResolutionAuditorTool), { loading });
const PdfMetadataComparatorTool = dynamic(() => import("./pdf-expansion-250-b1").then((m) => m.PdfMetadataComparatorTool), { loading });
const PdfBrokenLinkCheckerTool = dynamic(() => import("./pdf-expansion-300-b1").then((m) => m.PdfBrokenLinkCheckerTool), { loading });
const PdfAccessibilityInspectorTool = dynamic(() => import("./pdf-expansion-300-b1").then((m) => m.PdfAccessibilityInspectorTool), { loading });
const PdfOcgInspectorTool = dynamic(() => import("./pdf-expansion-300-b1").then((m) => m.PdfOcgInspectorTool), { loading });
const PdfPageRangeRepeaterTool = dynamic(() => import("./pdf-expansion-300-b1").then((m) => m.PdfPageRangeRepeaterTool), { loading });
const PdfPageInterleaverTool = dynamic(() => import("./pdf-expansion-300-b1").then((m) => m.PdfPageInterleaverTool), { loading });
const PdfTextLayerInspectorTool = dynamic(() => import("./pdf-expansion-300-b1").then((m) => m.PdfTextLayerInspectorTool), { loading });
const PdfFormFieldRenamerTool = dynamic(() => import("./pdf-expansion-300-b1").then((m) => m.PdfFormFieldRenamerTool), { loading });
const PdfFormFieldRemoverTool = dynamic(() => import("./pdf-expansion-300-b1").then((m) => m.PdfFormFieldRemoverTool), { loading });
const PdfRevisionHistoryInspectorTool = dynamic(() => import("./pdf-expansion-300-b1").then((m) => m.PdfRevisionHistoryInspectorTool), { loading });
const PdfPageRotationAuditorTool = dynamic(() => import("./pdf-expansion-300-b1").then((m) => m.PdfPageRotationAuditorTool), { loading });
const PdfDigitalSignatureInspectorTool = dynamic(() => import("./pdf-expansion-300-b2").then((m) => m.PdfDigitalSignatureInspectorTool), { loading });
const ImageColorCastAnalyzerTool = dynamic(() => import("./image-expansion-300-b2").then((m) => m.ImageColorCastAnalyzerTool), { loading });
const ImageMedianFilterTool = dynamic(() => import("./image-expansion-300-b2").then((m) => m.ImageMedianFilterTool), { loading });
const ImageClaheTool = dynamic(() => import("./image-expansion-300-b2").then((m) => m.ImageClaheTool), { loading });
const ImageGammaCorrectionTool = dynamic(() => import("./image-expansion-300-b2").then((m) => m.ImageGammaCorrectionTool), { loading });
const ImageFourierSpectrumAnalyzerTool = dynamic(() => import("./image-expansion-300-b2").then((m) => m.ImageFourierSpectrumAnalyzerTool), { loading });
const ImageRadialBlurTool = dynamic(() => import("./image-expansion-300-b2").then((m) => m.ImageRadialBlurTool), { loading });
const ImageLensVignetteCorrectionTool = dynamic(() => import("./image-expansion-300-b2").then((m) => m.ImageLensVignetteCorrectionTool), { loading });
const ImageJpegArtifactAnalyzerTool = dynamic(() => import("./image-expansion-300-b2").then((m) => m.ImageJpegArtifactAnalyzerTool), { loading });
const ImageDefocusEstimatorTool = dynamic(() => import("./image-expansion-300-b2").then((m) => m.ImageDefocusEstimatorTool), { loading });
const TextLineEndingConverterTool = dynamic(() => import("./text-expansion-300-b3").then((m) => m.TextLineEndingConverterTool), { loading });
const TextIndentationConverterTool = dynamic(() => import("./text-expansion-300-b3").then((m) => m.TextIndentationConverterTool), { loading });
const TextDelimiterTransformerTool = dynamic(() => import("./text-expansion-300-b3").then((m) => m.TextDelimiterTransformerTool), { loading });
const TextCharacterSetComparatorTool = dynamic(() => import("./text-expansion-300-b3").then((m) => m.TextCharacterSetComparatorTool), { loading });
const TextSentenceLengthAnalyzerTool = dynamic(() => import("./text-expansion-300-b3").then((m) => m.TextSentenceLengthAnalyzerTool), { loading });
const TextParagraphOrganizerTool = dynamic(() => import("./text-expansion-300-b3").then((m) => m.TextParagraphOrganizerTool), { loading });
const TextAcronymExtractorTool = dynamic(() => import("./text-expansion-300-b3").then((m) => m.TextAcronymExtractorTool), { loading });
const TextMarkdownLinkExtractorTool = dynamic(() => import("./text-expansion-300-b3").then((m) => m.TextMarkdownLinkExtractorTool), { loading });
const JsonToTsvTool = dynamic(() => import("./text-expansion-300-b3").then((m) => m.JsonToTsvTool), { loading });
const TsvToJsonTool = dynamic(() => import("./text-expansion-300-b3").then((m) => m.TsvToJsonTool), { loading });
const CsvToMarkdownTableTool = dynamic(() => import("./converter-expansion-300-b4").then((m) => m.CsvToMarkdownTableTool), { loading });
const MarkdownTableToCsvTool = dynamic(() => import("./converter-expansion-300-b4").then((m) => m.MarkdownTableToCsvTool), { loading });
const JsonToIniTool = dynamic(() => import("./converter-expansion-300-b4").then((m) => m.JsonToIniTool), { loading });
const IniToJsonTool = dynamic(() => import("./converter-expansion-300-b4").then((m) => m.IniToJsonTool), { loading });
const SrtToWebVttTool = dynamic(() => import("./converter-expansion-300-b4").then((m) => m.SrtToWebVttTool), { loading });
const DocxHeaderFooterExtractorTool = dynamic(() => import("./office-expansion-300-b4").then((m) => m.DocxHeaderFooterExtractorTool), { loading });
const DocxHeaderFooterRemoverTool = dynamic(() => import("./office-expansion-300-b4").then((m) => m.DocxHeaderFooterRemoverTool), { loading });
const DocxFootnoteExtractorTool = dynamic(() => import("./office-expansion-300-b4").then((m) => m.DocxFootnoteExtractorTool), { loading });
const DocxEndnoteExtractorTool = dynamic(() => import("./office-expansion-300-b4").then((m) => m.DocxEndnoteExtractorTool), { loading });
const DocxBookmarkInspectorTool = dynamic(() => import("./office-expansion-300-b4").then((m) => m.DocxBookmarkInspectorTool), { loading });
const DocxFieldCodeInspectorTool = dynamic(() => import("./office-expansion-300-b5").then((m) => m.DocxFieldCodeInspectorTool), { loading });
const DocxTocInspectorTool = dynamic(() => import("./office-expansion-300-b5").then((m) => m.DocxTocInspectorTool), { loading });
const XlsxHiddenSheetInspectorTool = dynamic(() => import("./office-expansion-300-b5").then((m) => m.XlsxHiddenSheetInspectorTool), { loading });
const XlsxSheetVisibilityEditorTool = dynamic(() => import("./office-expansion-300-b5").then((m) => m.XlsxSheetVisibilityEditorTool), { loading });
const XlsxDataValidationInspectorTool = dynamic(() => import("./office-expansion-300-b5").then((m) => m.XlsxDataValidationInspectorTool), { loading });
const XlsxConditionalFormattingInspectorTool = dynamic(() => import("./office-expansion-300-b5").then((m) => m.XlsxConditionalFormattingInspectorTool), { loading });
const XlsxExternalLinkInspectorTool = dynamic(() => import("./office-expansion-300-b5").then((m) => m.XlsxExternalLinkInspectorTool), { loading });
const XlsxMergedCellInspectorTool = dynamic(() => import("./office-expansion-300-b5").then((m) => m.XlsxMergedCellInspectorTool), { loading });
const PptxHyperlinkInspectorTool = dynamic(() => import("./office-expansion-300-b5").then((m) => m.PptxHyperlinkInspectorTool), { loading });
const PptxSlideVisibilityEditorTool = dynamic(() => import("./office-expansion-300-b5").then((m) => m.PptxSlideVisibilityEditorTool), { loading });
const PdfTextSearchLocatorTool = dynamic(() => import("./pdf-expansion-250-b2").then((m) => m.PdfTextSearchLocatorTool), { loading });
const PdfPageInventoryTool = dynamic(() => import("./pdf-expansion-250-b2").then((m) => m.PdfPageInventoryTool), { loading });
const ImageChannelClippingAnalyzerTool = dynamic(() => import("./image-expansion-250-b2").then((m) => m.ImageChannelClippingAnalyzerTool), { loading });
const ImagePrintSizeCalculatorTool = dynamic(() => import("./image-expansion-250-b2").then((m) => m.ImagePrintSizeCalculatorTool), { loading });
const ImageFalseColorGeneratorTool = dynamic(() => import("./image-expansion-250-b2").then((m) => m.ImageFalseColorGeneratorTool), { loading });
const ImageGradientMapEditorTool = dynamic(() => import("./image-expansion-250-b2").then((m) => m.ImageGradientMapEditorTool), { loading });
const ImageExposureBracketingGeneratorTool = dynamic(() => import("./image-expansion-250-b2").then((m) => m.ImageExposureBracketingGeneratorTool), { loading });
const ImageMorphologyEditorTool = dynamic(() => import("./image-expansion-250-b2").then((m) => m.ImageMorphologyEditorTool), { loading });
const ImageChromaKeyTool = dynamic(() => import("./image-expansion-250-b2").then((m) => m.ImageChromaKeyTool), { loading });
const ImageAspectRatioAnalyzerTool = dynamic(() => import("./image-expansion-250-b2").then((m) => m.ImageAspectRatioAnalyzerTool), { loading });
const ImageWatermarkTilerTool = dynamic(() => import("./image-expansion-250-b3").then((m) => m.ImageWatermarkTilerTool), { loading });
const ImageTextureAnalyzerTool = dynamic(() => import("./image-expansion-250-b3").then((m) => m.ImageTextureAnalyzerTool), { loading });
const TextColumnFormatterTool = dynamic(() => import("./text-expansion-250-b3-a").then((m) => m.TextColumnFormatterTool), { loading });
const TextOutlineGeneratorTool = dynamic(() => import("./text-expansion-250-b3-a").then((m) => m.TextOutlineGeneratorTool), { loading });
const TextSentenceSplitterTool = dynamic(() => import("./text-expansion-250-b3-a").then((m) => m.TextSentenceSplitterTool), { loading });
const TextKeywordDensityAnalyzerTool = dynamic(() => import("./text-expansion-250-b3-a").then((m) => m.TextKeywordDensityAnalyzerTool), { loading });
const TextPlaceholderExtractorTool = dynamic(() => import("./text-expansion-250-b3-b").then((m) => m.TextPlaceholderExtractorTool), { loading });
const TextMarkdownTableFormatterTool = dynamic(() => import("./text-expansion-250-b3-b").then((m) => m.TextMarkdownTableFormatterTool), { loading });
const TextListComparatorTool = dynamic(() => import("./text-expansion-250-b3-b").then((m) => m.TextListComparatorTool), { loading });
const TextFindReplaceBatchTool = dynamic(() => import("./text-expansion-250-b3-b").then((m) => m.TextFindReplaceBatchTool), { loading });
const JsonLinesToArrayTool = dynamic(() => import("./converter-expansion-250-b4").then((m) => m.JsonLinesToArrayTool), { loading });
const JsonToYamlTool = dynamic(() => import("./converter-expansion-250-b4").then((m) => m.JsonToYamlTool), { loading });
const JsonArrayToLinesTool = dynamic(() => import("./converter-expansion-250-b4").then((m) => m.JsonArrayToLinesTool), { loading });
const CsvToXmlTool = dynamic(() => import("./converter-expansion-250-b4").then((m) => m.CsvToXmlTool), { loading });
const XmlToCsvTool = dynamic(() => import("./converter-expansion-250-b4").then((m) => m.XmlToCsvTool), { loading });
const HtmlEntitiesTool = dynamic(() => import("./converter-expansion-250-b4").then((m) => m.HtmlEntitiesTool), { loading });
const DocxTextReplacerTool = dynamic(() => import("./office-expansion-250-b4").then((m) => m.DocxTextReplacerTool), { loading });
const DocxCommentExtractorTool = dynamic(() => import("./office-expansion-250-b4").then((m) => m.DocxCommentExtractorTool), { loading });
const DocxCommentRemoverTool = dynamic(() => import("./office-expansion-250-b4").then((m) => m.DocxCommentRemoverTool), { loading });
const DocxTrackedChangesInspectorTool = dynamic(() => import("./office-expansion-250-b4").then((m) => m.DocxTrackedChangesInspectorTool), { loading });
const DocxHeadingExtractorTool = dynamic(() => import("./office-expansion-250-b5").then((m) => m.DocxHeadingExtractorTool), { loading });
const DocxSectionBreakInspectorTool = dynamic(() => import("./office-expansion-250-b5").then((m) => m.DocxSectionBreakInspectorTool), { loading });
const DocxStyleInspectorTool = dynamic(() => import("./office-expansion-250-b5").then((m) => m.DocxStyleInspectorTool), { loading });
const XlsxSheetRenamerTool = dynamic(() => import("./office-expansion-250-b5").then((m) => m.XlsxSheetRenamerTool), { loading });
const XlsxEmptyRowColumnCleanerTool = dynamic(() => import("./office-expansion-250-b5").then((m) => m.XlsxEmptyRowColumnCleanerTool), { loading });
const XlsxColumnExtractorTool = dynamic(() => import("./office-expansion-250-b5").then((m) => m.XlsxColumnExtractorTool), { loading });
const XlsxNamedRangeInspectorTool = dynamic(() => import("./office-expansion-250-b5").then((m) => m.XlsxNamedRangeInspectorTool), { loading });
const XlsxFormulaInspectorTool = dynamic(() => import("./office-expansion-250-b5").then((m) => m.XlsxFormulaInspectorTool), { loading });
const PptxTextExtractorTool = dynamic(() => import("./office-expansion-250-b5").then((m) => m.PptxTextExtractorTool), { loading });
const PptxPresentationInspectorTool = dynamic(() => import("./office-expansion-250-b5").then((m) => m.PptxPresentationInspectorTool), { loading });

const TextRepeatedPhraseFinderTool = dynamic(() => import("./mission350-text-converter").then((m) => m.TextRepeatedPhraseFinderTool), { loading });
const TextLongestCommonSubsequenceTool = dynamic(() => import("./mission350-text-converter").then((m) => m.TextLongestCommonSubsequenceTool), { loading });
const TextLevenshteinDistanceCalculatorTool = dynamic(() => import("./mission350-text-converter").then((m) => m.TextLevenshteinDistanceCalculatorTool), { loading });
const TextPunctuationAnalyzerTool = dynamic(() => import("./mission350-text-converter").then((m) => m.TextPunctuationAnalyzerTool), { loading });
const TextNumberExtractorTool = dynamic(() => import("./mission350-text-converter").then((m) => m.TextNumberExtractorTool), { loading });
const TextEmailExtractorTool = dynamic(() => import("./mission350-text-converter").then((m) => m.TextEmailExtractorTool), { loading });
const TextUrlExtractorTool = dynamic(() => import("./mission350-text-converter").then((m) => m.TextUrlExtractorTool), { loading });
const TextMarkdownHeadingRenumbererTool = dynamic(() => import("./mission350-text-converter").then((m) => m.TextMarkdownHeadingRenumbererTool), { loading });
const WebvttToSrtTool = dynamic(() => import("./mission350-text-converter").then((m) => m.WebvttToSrtTool), { loading });
const SrtToPlainTextTool = dynamic(() => import("./mission350-text-converter").then((m) => m.SrtToPlainTextTool), { loading });
const JsonToUrlQueryStringTool = dynamic(() => import("./mission350-text-converter").then((m) => m.JsonToUrlQueryStringTool), { loading });
const UrlQueryStringToJsonTool = dynamic(() => import("./mission350-text-converter").then((m) => m.UrlQueryStringToJsonTool), { loading });
const JsonToJavaPropertiesTool = dynamic(() => import("./mission350-text-converter").then((m) => m.JsonToJavaPropertiesTool), { loading });
const JavaPropertiesToJsonTool = dynamic(() => import("./mission350-text-converter").then((m) => m.JavaPropertiesToJsonTool), { loading });
const RgbToCmykTool = dynamic(() => import("./mission350-text-converter").then((m) => m.RgbToCmykTool), { loading });
const PdfPageLabelInspectorTool = dynamic(() => import("./pdf-mission350").then(m => m.PdfPageLabelInspectorTool), { loading });
const PdfBookmarkValidatorTool = dynamic(() => import("./pdf-mission350").then(m => m.PdfBookmarkValidatorTool), { loading });
const PdfFontUsageMapperTool = dynamic(() => import("./pdf-mission350").then(m => m.PdfFontUsageMapperTool), { loading });
const PdfPageResourceInspectorTool = dynamic(() => import("./pdf-mission350").then(m => m.PdfPageResourceInspectorTool), { loading });
const PdfAnnotationExporterTool = dynamic(() => import("./pdf-mission350").then(m => m.PdfAnnotationExporterTool), { loading });
const PdfAnnotationTypeFilterTool = dynamic(() => import("./pdf-mission350").then(m => m.PdfAnnotationTypeFilterTool), { loading });
const PdfFormRequiredFieldCheckerTool = dynamic(() => import("./pdf-mission350").then(m => m.PdfFormRequiredFieldCheckerTool), { loading });
const PdfFormFieldPropertyEditorTool = dynamic(() => import("./pdf-mission350").then(m => m.PdfFormFieldPropertyEditorTool), { loading });
const PdfPageOrderComparatorTool = dynamic(() => import("./pdf-mission350").then(m => m.PdfPageOrderComparatorTool), { loading });
const PdfPageRangeExtractorBySizeTool = dynamic(() => import("./pdf-mission350").then(m => m.PdfPageRangeExtractorBySizeTool), { loading });
const PdfDocumentStructureInspectorTool = dynamic(() => import("./pdf-mission350").then(m => m.PdfDocumentStructureInspectorTool), { loading });
const PdfPrintSettingsEditorTool = dynamic(() => import("./pdf-mission350").then(m => m.PdfPrintSettingsEditorTool), { loading });
const PdfNamedDestinationInspectorTool = dynamic(() => import("./pdf-mission374").then(m => m.PdfNamedDestinationInspectorTool), { loading });
const PdfLinkDestinationEditorTool = dynamic(() => import("./pdf-mission374").then(m => m.PdfLinkDestinationEditorTool), { loading });
const PdfViewerPreferencesEditorTool = dynamic(() => import("./pdf-mission374").then(m => m.PdfViewerPreferencesEditorTool), { loading });
const PdfFormFieldValueComparatorTool = dynamic(() => import("./pdf-mission374").then(m => m.PdfFormFieldValueComparatorTool), { loading });
const PdfPageContentFingerprintExporterTool = dynamic(() => import("./pdf-mission374").then(m => m.PdfPageContentFingerprintExporterTool), { loading });
const ImageGradientMaskGeneratorTool = dynamic(() => import("./image-mission374").then(m => m.ImageGradientMaskGeneratorTool), { loading });
const ImageAlphaPremultiplicationConverterTool = dynamic(() => import("./image-mission374").then(m => m.ImageAlphaPremultiplicationConverterTool), { loading });
const ImageAlignmentTool = dynamic(() => import("./image-mission374").then(m => m.ImageAlignmentTool), { loading });
const TextWordWrapFormatterTool = dynamic(() => import("./mission374-text").then(m => m.TextWordWrapFormatterTool), { loading });
const TextBracketPairValidatorTool = dynamic(() => import("./mission374-text").then(m => m.TextBracketPairValidatorTool), { loading });
const TextDuplicateParagraphFinderTool = dynamic(() => import("./mission374-text").then(m => m.TextDuplicateParagraphFinderTool), { loading });
const TextMarkdownReferenceValidatorTool = dynamic(() => import("./mission374-text").then(m => m.TextMarkdownReferenceValidatorTool), { loading });
const CmykToRgbConverterTool = dynamic(() => import("./mission374-converters").then(m => m.CmykToRgbConverterTool), { loading });
const FractionToDecimalConverterTool = dynamic(() => import("./mission374-converters").then(m => m.FractionToDecimalConverterTool), { loading });
const RomanNumeralConverterTool = dynamic(() => import("./mission374-converters").then(m => m.RomanNumeralConverterTool), { loading });
const CsvToSqlInsertConverterTool = dynamic(() => import("./mission374-converters").then(m => m.CsvToSqlInsertConverterTool), { loading });
const XmlToYamlConverterTool = dynamic(() => import("./mission374-converters").then(m => m.XmlToYamlConverterTool), { loading });
const DocxTrackedChangesAcceptorTool = dynamic(() => import("./office-mission374").then(m => m.DocxTrackedChangesAcceptorTool), { loading });
const DocxTrackedChangesRejectorTool = dynamic(() => import("./office-mission374").then(m => m.DocxTrackedChangesRejectorTool), { loading });
const DocxListNumberingInspectorTool = dynamic(() => import("./office-mission374").then(m => m.DocxListNumberingInspectorTool), { loading });
const XlsxCellFormatInspectorTool = dynamic(() => import("./office-mission374").then(m => m.XlsxCellFormatInspectorTool), { loading });
const XlsxWorkbookProtectionInspectorTool = dynamic(() => import("./office-mission374").then(m => m.XlsxWorkbookProtectionInspectorTool), { loading });
const PptxSlideDimensionsEditorTool = dynamic(() => import("./office-mission374").then(m => m.PptxSlideDimensionsEditorTool), { loading });
const PptxThemeInspectorTool = dynamic(() => import("./office-mission374").then(m => m.PptxThemeInspectorTool), { loading });
const ImageFrequencySeparationTool = dynamic(() => import("./image-mission350").then(m => m.ImageFrequencySeparationTool), { loading });
const ImageGuidedFilterTool = dynamic(() => import("./image-mission350").then(m => m.ImageGuidedFilterTool), { loading });
const ImageLocalContrastEnhancerTool = dynamic(() => import("./image-mission350").then(m => m.ImageLocalContrastEnhancerTool), { loading });
const ImageGradientMagnitudeAnalyzerTool = dynamic(() => import("./image-mission350").then(m => m.ImageGradientMagnitudeAnalyzerTool), { loading });
const ImageSymmetryAnalyzerTool = dynamic(() => import("./image-mission350").then(m => m.ImageSymmetryAnalyzerTool), { loading });
const ImageNoiseLevelEstimatorTool = dynamic(() => import("./image-mission350").then(m => m.ImageNoiseLevelEstimatorTool), { loading });
const ImageSeamDetectorTool = dynamic(() => import("./image-mission350").then(m => m.ImageSeamDetectorTool), { loading });
const ImageColorTemperatureEstimatorTool = dynamic(() => import("./image-mission350").then(m => m.ImageColorTemperatureEstimatorTool), { loading });
const DocxContentControlInspectorTool = dynamic(() => import("./office-mission350").then(m => m.DocxContentControlInspectorTool), { loading });
const DocxHyperlinkRemoverTool = dynamic(() => import("./office-mission350").then(m => m.DocxHyperlinkRemoverTool), { loading });
const DocxImageInventoryTool = dynamic(() => import("./office-mission350").then(m => m.DocxImageInventoryTool), { loading });
const DocxFontUsageInspectorTool = dynamic(() => import("./office-mission350").then(m => m.DocxFontUsageInspectorTool), { loading });
const DocxLanguageInspectorTool = dynamic(() => import("./office-mission350").then(m => m.DocxLanguageInspectorTool), { loading });
const DocxEmptyParagraphCleanerTool = dynamic(() => import("./office-mission350").then(m => m.DocxEmptyParagraphCleanerTool), { loading });
const DocxPageBreakInspectorTool = dynamic(() => import("./office-mission350").then(m => m.DocxPageBreakInspectorTool), { loading });
const XlsxCellCommentExtractorTool = dynamic(() => import("./office-mission350").then(m => m.XlsxCellCommentExtractorTool), { loading });
const XlsxCellCommentRemoverTool = dynamic(() => import("./office-mission350").then(m => m.XlsxCellCommentRemoverTool), { loading });
const XlsxHyperlinkInspectorTool = dynamic(() => import("./office-mission350").then(m => m.XlsxHyperlinkInspectorTool), { loading });
const XlsxFormulaToValueConverterTool = dynamic(() => import("./office-mission350").then(m => m.XlsxFormulaToValueConverterTool), { loading });
const XlsxRowColumnVisibilityEditorTool = dynamic(() => import("./office-mission350").then(m => m.XlsxRowColumnVisibilityEditorTool), { loading });
const XlsxFreezePaneEditorTool = dynamic(() => import("./office-mission350").then(m => m.XlsxFreezePaneEditorTool), { loading });
const PptxSlideLayoutInspectorTool = dynamic(() => import("./office-mission350").then(m => m.PptxSlideLayoutInspectorTool), { loading });
const PptxAlternativeTextInspectorTool = dynamic(() => import("./office-mission350").then(m => m.PptxAlternativeTextInspectorTool), { loading });
const COMPONENTS: Record<string, React.ComponentType> = {
  "protect-pdf": dynamic(() => import("./pdf-password").then(m => m.ProtectPdf), { loading }),
  "unlock-pdf": dynamic(() => import("./pdf-password").then(m => m.UnlockPdf), { loading, ssr: false }),
  "percentage-calculator": dynamic(() => import("./calculator-expansion").then((m) => m.PercentageCalculator), { loading, ssr: false }),
  "scientific-calculator": dynamic(() => import("./calculator-expansion").then((m) => m.ScientificCalculator), { loading, ssr: false }),
  "age-calculator": dynamic(() => import("./calculator-expansion").then((m) => m.AgeCalculator), { loading, ssr: false }),
  "password-generator": dynamic(() => import("./utility-expansion").then((m) => m.PasswordGenerator), { loading, ssr: false }),
  "qr-code-generator": dynamic(() => import("./utility-expansion").then((m) => m.QrGenerator), { loading, ssr: false }),
  "color-palette-generator": dynamic(() => import("./color-expansion").then((m) => m.PaletteGenerator), { loading, ssr: false }),
  "url-encoder-decoder": dynamic(() => import("./developer-schedule").then((m) => m.UrlCodec), { loading, ssr: false }),
  "cron-expression-parser": dynamic(() => import("./developer-schedule").then((m) => m.CronParser), { loading, ssr: false }),
  "audio-trimmer": dynamic(() => import("./audio-expansion").then((m) => m.AudioTrimmer), { loading, ssr: false }),
  "audio-volume-adjuster": dynamic(() => import("./audio-expansion").then((m) => m.AudioVolume), { loading, ssr: false }),
  "audio-fade-in-out": dynamic(() => import("./audio-expansion").then((m) => m.AudioFade), { loading, ssr: false }),
  "audio-waveform-visualizer": dynamic(() => import("./audio-expansion").then((m) => m.AudioWaveform), { loading, ssr: false }),
  "video-thumbnail-extractor": dynamic(() => import("./video-expansion").then((m) => m.VideoThumbnail), { loading, ssr: false }),
  "video-frame-extractor": dynamic(() => import("./video-expansion").then((m) => m.VideoFrames), { loading, ssr: false }),
  "video-metadata-inspector": dynamic(() => import("./video-expansion").then((m) => m.VideoMetadata), { loading, ssr: false }),
  "video-contact-sheet-generator": dynamic(() => import("./video-expansion").then((m) => m.VideoContactSheet), { loading, ssr: false }),
  "json-formatter": dynamic(() => import("./developer-expansion").then((m) => m.JsonFormatter), { loading, ssr: false }),
  "javascript-beautifier": dynamic(() => import("./developer-expansion").then((m) => m.JavaScriptBeautifier), { loading, ssr: false }),
  "css-beautifier": dynamic(() => import("./developer-expansion").then((m) => m.CssBeautifier), { loading, ssr: false }),
  "html-beautifier": dynamic(() => import("./developer-expansion").then((m) => m.HtmlBeautifier), { loading, ssr: false }),
  "sql-formatter": dynamic(() => import("./developer-expansion").then((m) => m.SqlFormatter), { loading, ssr: false }),
  "base64-encoder-decoder": dynamic(() => import("./developer-expansion").then((m) => m.Base64Codec), { loading, ssr: false }),
  "jwt-decoder": dynamic(() => import("./developer-expansion").then((m) => m.JwtDecoder), { loading, ssr: false }),
  "uuid-generator": dynamic(() => import("./developer-expansion").then((m) => m.UuidGenerator), { loading, ssr: false }),
  "hash-generator": dynamic(() => import("./developer-expansion").then((m) => m.HashGenerator), { loading, ssr: false }),
  "semantic-version-comparator": dynamic(() => import("./developer-expansion").then((m) => m.SemverComparator), { loading, ssr: false }),
  "json-schema-validator": dynamic(() => import("./dev-450").then((m) => m.JsonSchemaValidator), { loading, ssr: false }),
  "jsonpath-explorer": dynamic(() => import("./dev-450").then((m) => m.JsonPathExplorer), { loading, ssr: false }),
  "hmac-generator": dynamic(() => import("./dev-450").then((m) => m.HmacGenerator), { loading, ssr: false }),
  "cron-expression-builder": dynamic(() => import("./dev-450").then((m) => m.CronExpressionBuilder), { loading, ssr: false }),
  "url-parser-builder": dynamic(() => import("./dev-450").then((m) => m.UrlParserBuilder), { loading, ssr: false }),
  "http-status-explorer": dynamic(() => import("./dev-450").then((m) => m.HttpStatusExplorer), { loading, ssr: false }),
  "mime-type-explorer": dynamic(() => import("./dev-450").then((m) => m.MimeTypeExplorer), { loading, ssr: false }),
  "http-header-parser": dynamic(() => import("./dev-450").then((m) => m.HttpHeaderParser), { loading, ssr: false }),
  "json-pointer-explorer": dynamic(() => import("./dev-450").then((m) => m.JsonPointerExplorer), { loading, ssr: false }),
  "env-file-validator": dynamic(() => import("./dev-450").then((m) => m.EnvFileValidator), { loading, ssr: false }),
  "robots-txt-validator": dynamic(() => import("./dev-450").then((m) => m.RobotsTxtValidator), { loading, ssr: false }),
  "csp-builder": dynamic(() => import("./dev-450").then((m) => m.CspBuilder), { loading, ssr: false }),
  "css-specificity-calculator": dynamic(() => import("./dev-450").then((m) => m.CssSpecificityCalculator), { loading, ssr: false }),
  "unix-permission-calculator": dynamic(() => import("./dev-450").then((m) => m.UnixPermissionCalculator), { loading, ssr: false }),
  "subnet-calculator": dynamic(() => import("./dev-450").then((m) => m.SubnetCalculator), { loading, ssr: false }),
  "audio-merger": dynamic(() => import("./audio-450").then((m) => m.AudioMerger), { loading, ssr: false }),
  "audio-speed-changer": dynamic(() => import("./audio-450").then((m) => m.AudioSpeedChanger), { loading, ssr: false }),
  "audio-reverser": dynamic(() => import("./audio-450").then((m) => m.AudioReverser), { loading, ssr: false }),
  "audio-normalizer": dynamic(() => import("./audio-450").then((m) => m.AudioNormalizer), { loading, ssr: false }),
  "stereo-to-mono-converter": dynamic(() => import("./audio-450").then((m) => m.StereoToMono), { loading, ssr: false }),
  "audio-silence-generator": dynamic(() => import("./audio-450").then((m) => m.AudioSilenceGenerator), { loading, ssr: false }),
  "video-trimmer": dynamic(() => import("./video-450").then((m) => m.VideoTrimmer), { loading, ssr: false }),
  "video-cropper": dynamic(() => import("./video-450").then((m) => m.VideoCropper), { loading, ssr: false }),
  "video-resizer": dynamic(() => import("./video-450").then((m) => m.VideoResizer), { loading, ssr: false }),
  "video-rotator-flipper": dynamic(() => import("./video-450").then((m) => m.VideoRotatorFlipper), { loading, ssr: false }),
  "video-to-gif": dynamic(() => import("./video-450").then((m) => m.VideoToGif), { loading, ssr: false }),
  "emi-calculator": dynamic(() => import("./calculator-450").then((m) => m.EmiCalculator), { loading, ssr: false }),
  "compound-interest-calculator": dynamic(() => import("./calculator-450").then((m) => m.CompoundInterestCalculator), { loading, ssr: false }),
  "bmi-calculator": dynamic(() => import("./calculator-450").then((m) => m.BmiCalculator), { loading, ssr: false }),
  "discount-calculator": dynamic(() => import("./calculator-450").then((m) => m.DiscountCalculator), { loading, ssr: false }),
  "gst-calculator": dynamic(() => import("./calculator-450").then((m) => m.GstCalculator), { loading, ssr: false }),
  "date-difference-calculator": dynamic(() => import("./calculator-450").then((m) => m.DateDifferenceCalculator), { loading, ssr: false }),
  "fuel-cost-calculator": dynamic(() => import("./calculator-450").then((m) => m.FuelCostCalculator), { loading, ssr: false }),
  "simple-interest-calculator": dynamic(() => import("./calculator-450").then((m) => m.SimpleInterestCalculator), { loading, ssr: false }),
  "password-strength-checker": dynamic(() => import("./utility-450").then((m) => m.PasswordStrengthChecker), { loading, ssr: false }),
  "random-number-generator": dynamic(() => import("./utility-450").then((m) => m.RandomNumberGenerator), { loading, ssr: false }),
  "barcode-generator": dynamic(() => import("./utility-450").then((m) => m.BarcodeGenerator), { loading, ssr: false }),
  "stopwatch-countdown-timer": dynamic(() => import("./utility-450").then((m) => m.StopwatchTimer), { loading, ssr: false }),
  "qr-code-reader": dynamic(() => import("./utility-450").then((m) => m.QrCodeReader), { loading, ssr: false }),
  "color-code-converter": dynamic(() => import("./color-450").then((m) => m.ColorCodeConverter), { loading, ssr: false }),
  "color-contrast-checker": dynamic(() => import("./color-450").then((m) => m.ColorContrastChecker), { loading, ssr: false }),
  "css-gradient-generator": dynamic(() => import("./color-450").then((m) => m.CssGradientGenerator), { loading, ssr: false }),
  "css-box-shadow-generator": dynamic(() => import("./color-450").then((m) => m.CssBoxShadowGenerator), { loading, ssr: false }),
  "css-border-radius-generator": dynamic(() => import("./color-450").then((m) => m.CssBorderRadiusGenerator), { loading, ssr: false }),
  "css-glassmorphism-generator": dynamic(() => import("./color-450").then((m) => m.CssGlassmorphismGenerator), { loading, ssr: false }),
  "json-mock-data-generator": dynamic(() => import("./dev-550").then((m) => m.JsonMockData), { loading, ssr: false }),
  "openapi-specification-inspector": dynamic(() => import("./dev-550").then((m) => m.OpenApiInspector), { loading, ssr: false }),
  "dockerfile-inspector": dynamic(() => import("./dev-550").then((m) => m.DockerfileInspector), { loading, ssr: false }),
  "docker-compose-validator": dynamic(() => import("./dev-550").then((m) => m.ComposeValidator), { loading, ssr: false }),
  "sql-create-table-generator": dynamic(() => import("./dev-550").then((m) => m.SqlTableGenerator), { loading, ssr: false }),
  "sql-query-parameterizer": dynamic(() => import("./dev-550").then((m) => m.SqlParameterizer), { loading, ssr: false }),
  "jwt-generator": dynamic(() => import("./dev-550").then((m) => m.JwtGenerator), { loading, ssr: false }),
  "jwt-signature-verifier": dynamic(() => import("./dev-550").then((m) => m.JwtVerifier), { loading, ssr: false }),
  "user-agent-parser": dynamic(() => import("./dev-550").then((m) => m.UserAgentParser), { loading, ssr: false }),
  "audio-noise-gate": dynamic(() => import("./audio-550").then((m) => m.AudioNoiseGate), { loading, ssr: false }),
  "audio-dc-offset-remover": dynamic(() => import("./audio-550").then((m) => m.AudioDcOffset), { loading, ssr: false }),
  "audio-phase-inverter": dynamic(() => import("./audio-550").then((m) => m.AudioPhase), { loading, ssr: false }),
  "audio-stereo-balance-adjuster": dynamic(() => import("./audio-550").then((m) => m.AudioBalance), { loading, ssr: false }),
  "audio-stereo-width-adjuster": dynamic(() => import("./audio-550").then((m) => m.AudioWidth), { loading, ssr: false }),
  "audio-echo-generator": dynamic(() => import("./audio-550").then((m) => m.AudioEcho), { loading, ssr: false }),
  "audio-reverb-tool": dynamic(() => import("./audio-550").then((m) => m.AudioReverb), { loading, ssr: false }),
  "audio-frequency-spectrum-analyzer": dynamic(() => import("./audio-550").then((m) => m.AudioSpectrum), { loading, ssr: false }),
  "audio-bpm-estimator": dynamic(() => import("./audio-550").then((m) => m.AudioTempo), { loading, ssr: false }),
  "video-merger": dynamic(() => import("./video-550").then((m) => m.VideoMerger), { loading, ssr: false }),
  "video-splitter": dynamic(() => import("./video-550").then((m) => m.VideoSplitter), { loading, ssr: false }),
  "video-fade-in-out": dynamic(() => import("./video-550").then((m) => m.VideoFade), { loading, ssr: false }),
  "video-channel-mixer": dynamic(() => import("./video-550").then((m) => m.VideoChannelMixer), { loading, ssr: false }),
  "video-color-temperature-adjuster": dynamic(() => import("./video-550").then((m) => m.VideoColorTemperature), { loading, ssr: false }),
  "video-sharpening-tool": dynamic(() => import("./video-550").then((m) => m.VideoSharpen), { loading, ssr: false }),
  "video-pixelation-tool": dynamic(() => import("./video-550").then((m) => m.VideoPixelation), { loading, ssr: false }),
  "video-timestamp-overlay": dynamic(() => import("./video-550").then((m) => m.VideoTimestamp), { loading, ssr: false }),
  "video-luminance-analyzer": dynamic(() => import("./video-analysis-550").then((m) => m.VideoLuminanceAnalyzer), { loading, ssr: false }),
  "video-safe-area-overlay-generator": dynamic(() => import("./video-analysis-550").then((m) => m.VideoSafeAreaGuide), { loading, ssr: false }),
  "video-scene-change-detector": dynamic(() => import("./video-550").then((m) => m.VideoSceneDetector), { loading, ssr: false }),
  "mortgage-calculator": dynamic(() => import("./calculator-550").then((m) => m.MortgageCalculator), { loading, ssr: false }),
  "loan-prepayment-calculator": dynamic(() => import("./calculator-550").then((m) => m.LoanPrepaymentCalculator), { loading, ssr: false }),
  "savings-goal-calculator": dynamic(() => import("./calculator-550").then((m) => m.SavingsGoalCalculator), { loading, ssr: false }),
  "break-even-calculator": dynamic(() => import("./calculator-550").then((m) => m.BreakEvenCalculator), { loading, ssr: false }),
  "profit-margin-markup-calculator": dynamic(() => import("./calculator-550").then((m) => m.ProfitMarginCalculator), { loading, ssr: false }),
  "tip-bill-split-calculator": dynamic(() => import("./calculator-550").then((m) => m.TipBillCalculator), { loading, ssr: false }),
  "ratio-proportion-calculator": dynamic(() => import("./calculator-550").then((m) => m.RatioProportionCalculator), { loading, ssr: false }),
  "body-fat-estimator": dynamic(() => import("./calculator-550").then((m) => m.BodyFatEstimator), { loading, ssr: false }),
  "pace-calculator": dynamic(() => import("./calculator-550").then((m) => m.PaceCalculator), { loading, ssr: false }),
  "electricity-cost-calculator": dynamic(() => import("./calculator-550").then((m) => m.ElectricityCalculator), { loading, ssr: false }),
  "pomodoro-timer": dynamic(() => import("./pomodoro-550").then((m) => m.PomodoroTimer), { loading, ssr: false }),
  "world-clock-time-zone-planner": dynamic(() => import("./utility-550").then((m) => m.WorldClockPlanner), { loading, ssr: false }),
  "business-days-calculator": dynamic(() => import("./utility-550").then((m) => m.BusinessDaysCalculator), { loading, ssr: false }),
  "calendar-event-file-generator": dynamic(() => import("./utility-550").then((m) => m.CalendarEventGenerator), { loading, ssr: false }),
  "secure-passphrase-generator": dynamic(() => import("./utility-550").then((m) => m.SecurePassphrase), { loading, ssr: false }),
  "file-signature-inspector": dynamic(() => import("./utility-550").then((m) => m.FileSignatureInspector), { loading, ssr: false }),
  "bulk-file-renamer": dynamic(() => import("./utility-550").then((m) => m.BulkFileRenamer), { loading, ssr: false }),
  "css-flexbox-generator": dynamic(() => import("./color-550").then((m) => m.CssFlexbox), { loading, ssr: false }),
  "css-grid-generator": dynamic(() => import("./color-550").then((m) => m.CssGrid), { loading, ssr: false }),
  "css-filter-generator": dynamic(() => import("./color-550").then((m) => m.CssFilter), { loading, ssr: false }),
  "accessible-color-pair-generator": dynamic(() => import("./color-550").then((m) => m.AccessibleColorPairs), { loading, ssr: false }),
  "javascript-minifier": dynamic(() => import("./dev-500").then((m) => m.JavascriptMinifier), { loading, ssr: false }),
  "css-minifier": dynamic(() => import("./dev-500").then((m) => m.CssMinifier), { loading, ssr: false }),
  "html-minifier": dynamic(() => import("./dev-500").then((m) => m.HtmlMinifier), { loading, ssr: false }),
  "xml-formatter-validator": dynamic(() => import("./dev-500").then((m) => m.XmlFormatter), { loading, ssr: false }),
  "yaml-formatter-validator": dynamic(() => import("./dev-500").then((m) => m.YamlFormatter), { loading, ssr: false }),
  "json-diff-comparator": dynamic(() => import("./dev-500").then((m) => m.JsonDiff), { loading, ssr: false }),
  "json-to-typescript-interface": dynamic(() => import("./dev-500").then((m) => m.JsonToTypescript), { loading, ssr: false }),
  "json-to-json-schema": dynamic(() => import("./dev-500").then((m) => m.JsonSchemaGenerator), { loading, ssr: false }),
  "http-request-builder": dynamic(() => import("./dev-500").then((m) => m.HttpRequestBuilder), { loading, ssr: false }),
  "curl-command-parser": dynamic(() => import("./dev-500").then((m) => m.CurlParser), { loading, ssr: false }),
  "gitignore-generator": dynamic(() => import("./dev-500").then((m) => m.GitignoreGenerator), { loading, ssr: false }),
  "git-commit-message-builder": dynamic(() => import("./dev-500").then((m) => m.GitCommitBuilder), { loading, ssr: false }),
  "audio-splitter": dynamic(() => import("./audio-500").then((m) => m.AudioSplitter), { loading, ssr: false }),
  "audio-channel-extractor": dynamic(() => import("./audio-500").then((m) => m.AudioChannelExtractor), { loading, ssr: false }),
  "mono-to-stereo-converter": dynamic(() => import("./audio-500").then((m) => m.MonoToStereoConverter), { loading, ssr: false }),
  "audio-equalizer": dynamic(() => import("./audio-500").then((m) => m.AudioEqualizer), { loading, ssr: false }),
  "audio-compressor": dynamic(() => import("./audio-500").then((m) => m.AudioCompressor), { loading, ssr: false }),
  "audio-silence-remover": dynamic(() => import("./audio-500").then((m) => m.AudioSilenceRemover), { loading, ssr: false }),
  "audio-resampler": dynamic(() => import("./audio-500").then((m) => m.AudioResampler), { loading, ssr: false }),
  "audio-bit-depth-converter": dynamic(() => import("./audio-500").then((m) => m.AudioBitDepthConverter), { loading, ssr: false }),
  "audio-loop-maker": dynamic(() => import("./audio-500").then((m) => m.AudioLoopMaker), { loading, ssr: false }),
  "tone-generator": dynamic(() => import("./audio-500").then((m) => m.ToneGenerator), { loading, ssr: false }),
  "video-speed-changer": dynamic(() => import("./video-500").then((m) => m.VideoSpeedChanger), { loading, ssr: false }),
  "video-audio-remover": dynamic(() => import("./video-500").then((m) => m.VideoAudioRemover), { loading, ssr: false }),
  "video-audio-extractor": dynamic(() => import("./video-500").then((m) => m.VideoAudioExtractor), { loading, ssr: false }),
  "video-watermark": dynamic(() => import("./video-500").then((m) => m.VideoWatermark), { loading, ssr: false }),
  "video-black-frame-detector": dynamic(() => import("./video-500").then((m) => m.VideoBlackFrameDetector), { loading, ssr: false }),
  "video-brightness-contrast-adjuster": dynamic(() => import("./video-500").then((m) => m.VideoBrightnessContrast), { loading, ssr: false }),
  "video-saturation-adjuster": dynamic(() => import("./video-500").then((m) => m.VideoSaturationAdjuster), { loading, ssr: false }),
  "video-blur-tool": dynamic(() => import("./video-500").then((m) => m.VideoBlurTool), { loading, ssr: false }),
  "video-border-padding": dynamic(() => import("./video-500").then((m) => m.VideoBorderPadding), { loading, ssr: false }),
  "video-aspect-ratio-converter": dynamic(() => import("./video-500").then((m) => m.VideoAspectRatioConverter), { loading, ssr: false }),
  "video-loop-maker": dynamic(() => import("./video-500").then((m) => m.VideoLoopMaker), { loading, ssr: false }),
  "video-freeze-frame-generator": dynamic(() => import("./video-500").then((m) => m.VideoFreezeFrameGenerator), { loading, ssr: false }),
  "loan-affordability-calculator": dynamic(() => import("./calculator-500").then((m) => m.LoanAffordabilityCalculator), { loading, ssr: false }),
  "sip-calculator": dynamic(() => import("./calculator-500").then((m) => m.SipCalculator), { loading, ssr: false }),
  "inflation-calculator": dynamic(() => import("./calculator-500").then((m) => m.InflationCalculator), { loading, ssr: false }),
  "salary-calculator": dynamic(() => import("./calculator-500").then((m) => m.SalaryCalculator), { loading, ssr: false }),
  "time-duration-calculator": dynamic(() => import("./calculator-500").then((m) => m.TimeDurationCalculator), { loading, ssr: false }),
  "average-calculator": dynamic(() => import("./calculator-500").then((m) => m.AverageCalculator), { loading, ssr: false }),
  "calorie-calculator": dynamic(() => import("./calculator-500").then((m) => m.CalorieCalculator), { loading, ssr: false }),
  "random-name-picker": dynamic(() => import("./utility-500").then((m) => m.RandomNamePicker), { loading, ssr: false }),
  "random-team-generator": dynamic(() => import("./utility-500").then((m) => m.RandomTeamGenerator), { loading, ssr: false }),
  "decision-wheel": dynamic(() => import("./utility-500").then((m) => m.DecisionWheel), { loading, ssr: false }),
  "wifi-qr-code-generator": dynamic(() => import("./utility-500").then((m) => m.WifiQrGenerator), { loading, ssr: false }),
  "vcard-generator": dynamic(() => import("./utility-500").then((m) => m.VcardGenerator), { loading, ssr: false }),
  "file-checksum-verifier": dynamic(() => import("./utility-500").then((m) => m.FileChecksumVerifier), { loading, ssr: false }),
  "css-text-shadow-generator": dynamic(() => import("./color-500").then((m) => m.CssTextShadowGenerator), { loading, ssr: false }),
  "css-transform-generator": dynamic(() => import("./color-500").then((m) => m.CssTransformGenerator), { loading, ssr: false }),
  "css-animation-generator": dynamic(() => import("./color-500").then((m) => m.CssAnimationGenerator), { loading, ssr: false }),
  "length-unit-converter": dynamic(() => import("./converter-450").then((m) => m.LengthUnitConverter), { loading, ssr: false }),
  "weight-unit-converter": dynamic(() => import("./converter-450").then((m) => m.WeightUnitConverter), { loading, ssr: false }),
  "temperature-converter": dynamic(() => import("./converter-450").then((m) => m.TemperatureConverter), { loading, ssr: false }),
  "digital-storage-converter": dynamic(() => import("./converter-450").then((m) => m.DigitalStorageConverter), { loading, ssr: false }),
  "speed-unit-converter": dynamic(() => import("./converter-450").then((m) => m.SpeedUnitConverter), { loading, ssr: false }),
  "docx-content-control-inspector": DocxContentControlInspectorTool,
  "docx-hyperlink-remover": DocxHyperlinkRemoverTool,
  "docx-image-inventory": DocxImageInventoryTool,
  "docx-font-usage-inspector": DocxFontUsageInspectorTool,
  "docx-language-inspector": DocxLanguageInspectorTool,
  "docx-empty-paragraph-cleaner": DocxEmptyParagraphCleanerTool,
  "docx-page-break-inspector": DocxPageBreakInspectorTool,
  "xlsx-cell-comment-extractor": XlsxCellCommentExtractorTool,
  "xlsx-cell-comment-remover": XlsxCellCommentRemoverTool,
  "xlsx-hyperlink-inspector": XlsxHyperlinkInspectorTool,
  "xlsx-formula-to-value": XlsxFormulaToValueConverterTool,
  "xlsx-row-column-visibility-editor": XlsxRowColumnVisibilityEditorTool,
  "xlsx-freeze-pane-editor": XlsxFreezePaneEditorTool,
  "pptx-slide-layout-inspector": PptxSlideLayoutInspectorTool,
  "pptx-alternative-text-inspector": PptxAlternativeTextInspectorTool,
  "image-frequency-separation": ImageFrequencySeparationTool,
  "image-guided-filter": ImageGuidedFilterTool,
  "image-local-contrast-enhancer": ImageLocalContrastEnhancerTool,
  "image-gradient-magnitude-analyzer": ImageGradientMagnitudeAnalyzerTool,
  "image-symmetry-analyzer": ImageSymmetryAnalyzerTool,
  "image-noise-level-estimator": ImageNoiseLevelEstimatorTool,
  "image-seam-detector": ImageSeamDetectorTool,
  "image-color-temperature-estimator": ImageColorTemperatureEstimatorTool,
  "pdf-page-label-inspector": PdfPageLabelInspectorTool,
  "pdf-bookmark-validator": PdfBookmarkValidatorTool,
  "pdf-font-usage-mapper": PdfFontUsageMapperTool,
  "pdf-page-resource-inspector": PdfPageResourceInspectorTool,
  "pdf-annotation-exporter": PdfAnnotationExporterTool,
  "pdf-annotation-type-filter": PdfAnnotationTypeFilterTool,
  "pdf-form-required-field-checker": PdfFormRequiredFieldCheckerTool,
  "pdf-form-field-property-editor": PdfFormFieldPropertyEditorTool,
  "pdf-page-order-comparator": PdfPageOrderComparatorTool,
  "pdf-page-range-extractor-by-size": PdfPageRangeExtractorBySizeTool,
  "pdf-document-structure-inspector": PdfDocumentStructureInspectorTool,
  "pdf-print-settings-editor": PdfPrintSettingsEditorTool,
  "pdf-named-destination-inspector": PdfNamedDestinationInspectorTool,
  "pdf-link-destination-editor": PdfLinkDestinationEditorTool,
  "pdf-viewer-preferences-editor": PdfViewerPreferencesEditorTool,
  "pdf-form-field-value-comparator": PdfFormFieldValueComparatorTool,
  "pdf-page-content-fingerprint-exporter": PdfPageContentFingerprintExporterTool,
  "image-gradient-mask-generator": ImageGradientMaskGeneratorTool,
  "image-alpha-premultiplication-converter": ImageAlphaPremultiplicationConverterTool,
  "image-alignment-tool": ImageAlignmentTool,
  "text-word-wrap-formatter": TextWordWrapFormatterTool,
  "text-bracket-pair-validator": TextBracketPairValidatorTool,
  "text-duplicate-paragraph-finder": TextDuplicateParagraphFinderTool,
  "text-markdown-reference-validator": TextMarkdownReferenceValidatorTool,
  "cmyk-to-rgb-converter": CmykToRgbConverterTool,
  "fraction-to-decimal-converter": FractionToDecimalConverterTool,
  "roman-numeral-converter": RomanNumeralConverterTool,
  "csv-to-sql-insert": CsvToSqlInsertConverterTool,
  "xml-to-yaml-converter": XmlToYamlConverterTool,
  "docx-tracked-changes-acceptor": DocxTrackedChangesAcceptorTool,
  "docx-tracked-changes-rejector": DocxTrackedChangesRejectorTool,
  "docx-list-numbering-inspector": DocxListNumberingInspectorTool,
  "xlsx-cell-format-inspector": XlsxCellFormatInspectorTool,
  "xlsx-workbook-protection-inspector": XlsxWorkbookProtectionInspectorTool,
  "pptx-slide-dimensions-editor": PptxSlideDimensionsEditorTool,
  "pptx-theme-inspector": PptxThemeInspectorTool,
  "text-repeated-phrase-finder": TextRepeatedPhraseFinderTool,
  "text-longest-common-subsequence": TextLongestCommonSubsequenceTool,
  "text-levenshtein-distance-calculator": TextLevenshteinDistanceCalculatorTool,
  "text-punctuation-analyzer": TextPunctuationAnalyzerTool,
  "text-number-extractor": TextNumberExtractorTool,
  "text-email-extractor": TextEmailExtractorTool,
  "text-url-extractor": TextUrlExtractorTool,
  "text-markdown-heading-renumberer": TextMarkdownHeadingRenumbererTool,
  "webvtt-to-srt": WebvttToSrtTool,
  "srt-to-plain-text": SrtToPlainTextTool,
  "json-to-url-query-string": JsonToUrlQueryStringTool,
  "url-query-string-to-json": UrlQueryStringToJsonTool,
  "json-to-java-properties": JsonToJavaPropertiesTool,
  "java-properties-to-json": JavaPropertiesToJsonTool,
  "rgb-to-cmyk": RgbToCmykTool,
  "pdf-page-number-extractor": PdfPageNumberExtractorTool,
  "pdf-toc-generator": PdfTocGeneratorTool,
  "pdf-contact-sheet": PdfContactSheetGeneratorTool,
  "pdf-page-text-density": PdfPageTextDensityTool,
  "pdf-page-color-classifier": PdfPageColorClassifierTool,
  "pdf-javascript-action-inspector": PdfJavascriptActionInspectorTool,
  "pdf-dimension-normalizer": PdfDimensionNormalizerTool,
  "pdf-content-bounds": PdfContentBoundsDetectorTool,
  "pdf-image-resolution-auditor": PdfImageResolutionAuditorTool,
  "pdf-metadata-comparator": PdfMetadataComparatorTool,
  "pdf-text-search-locator": PdfTextSearchLocatorTool,
  "pdf-page-inventory": PdfPageInventoryTool,
  "image-channel-clipping-analyzer": ImageChannelClippingAnalyzerTool,
  "image-print-size-calculator": ImagePrintSizeCalculatorTool,
  "image-false-color": ImageFalseColorGeneratorTool,
  "image-gradient-map": ImageGradientMapEditorTool,
  "image-exposure-bracketing": ImageExposureBracketingGeneratorTool,
  "image-morphology": ImageMorphologyEditorTool,
  "image-chroma-key": ImageChromaKeyTool,
  "image-aspect-ratio-analyzer": ImageAspectRatioAnalyzerTool,
  "image-watermark-tiler": ImageWatermarkTilerTool,
  "image-texture-analyzer": ImageTextureAnalyzerTool,
  "text-column-formatter": TextColumnFormatterTool,
  "text-outline-generator": TextOutlineGeneratorTool,
  "text-sentence-splitter": TextSentenceSplitterTool,
  "text-keyword-density": TextKeywordDensityAnalyzerTool,
  "text-placeholder-extractor": TextPlaceholderExtractorTool,
  "text-markdown-table-formatter": TextMarkdownTableFormatterTool,
  "text-list-comparator": TextListComparatorTool,
  "text-find-replace-batch": TextFindReplaceBatchTool,
  "jsonl-to-json-array": JsonLinesToArrayTool,
  "json-to-yaml": JsonToYamlTool,
  "json-array-to-jsonl": JsonArrayToLinesTool,
  "csv-to-xml": CsvToXmlTool,
  "xml-to-csv": XmlToCsvTool,
  "html-entities": HtmlEntitiesTool,
  "docx-text-replacer": DocxTextReplacerTool,
  "docx-comment-extractor": DocxCommentExtractorTool,
  "docx-comment-remover": DocxCommentRemoverTool,
  "docx-tracked-changes-inspector": DocxTrackedChangesInspectorTool,
  "docx-heading-extractor": DocxHeadingExtractorTool,
  "docx-section-break-inspector": DocxSectionBreakInspectorTool,
  "docx-style-inspector": DocxStyleInspectorTool,
  "xlsx-sheet-renamer": XlsxSheetRenamerTool,
  "xlsx-empty-row-column-cleaner": XlsxEmptyRowColumnCleanerTool,
  "xlsx-column-extractor": XlsxColumnExtractorTool,
  "xlsx-named-range-inspector": XlsxNamedRangeInspectorTool,
  "xlsx-formula-inspector": XlsxFormulaInspectorTool,
  "pptx-text-extractor": PptxTextExtractorTool,
  "pptx-presentation-inspector": PptxPresentationInspectorTool,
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
  "image-lens-distortion": ImageLensDistortionTool,
  "image-film-grain": ImageFilmGrainTool,
  "image-solarization": ImageSolarizationTool,
  "image-emboss": ImageEmbossTool,
  "image-edge-detection": ImageEdgeDetectionTool,
  "image-dithering": ImageDitheringTool,
  "image-white-balance": ImageWhiteBalanceTool,
  "image-exposure-correction": ImageExposureTool,
  "image-levels-editor": ImageLevelsTool,
  "image-alpha-extractor": ImageAlphaExtractorTool,
  "pdf-poster-tiler": PdfPosterTilerTool,
  "pdf-mirror-pages": PdfMirrorPagesTool,
  "pdf-page-scaling": PdfPageScalingTool,
  "pdf-page-alignment": PdfPageAlignmentTool,
  "pdf-blank-page-detector": PdfBlankPageDetectorTool,
  "pdf-page-size-analyzer": PdfPageSizeAnalyzerTool,
  "image-chromatic-aberration": ImageChromaticAberrationTool,
  "image-curves-editor": ImageCurvesEditorTool,
  "image-transparency-cleaner": ImageTransparencyCleanerTool,
  "image-safe-area-overlay": ImageSafeAreaTool,
  "image-selective-color": ImageSelectiveColorTool,
  "image-palette-quantizer": ImagePaletteQuantizerTool,
  "image-alpha-mask-applicator": ImageAlphaMaskApplicatorTool,
  "image-nine-slice-generator": ImageNineSliceTool,
  "image-focus-peaking": ImageFocusPeakingTool,
  "svg-to-png": SvgToPngTool,
  "image-mipmap-generator": ImageMipmapTool,
  "image-trim-transparent": ImageTrimTransparentTool,
  "image-color-blindness-simulator": ImageColorBlindnessTool,
  "image-motion-blur": ImageMotionBlurTool,
  "image-normal-map": ImageNormalMapTool,
  "image-palette-contrast": ImagePaletteContrastTool,
  "image-luminance-mask": ImageLuminanceMaskTool,
  "image-kernel-editor": ImageKernelEditorTool,
  "pdf-margin-adjuster": PdfMarginAdjusterTool,
  "pdf-page-box-inspector": PdfPageBoxInspectorTool,
  "pdf-duplicate-page-detector": PdfDuplicatePageDetectorTool,
  "pdf-font-inspector": PdfFontInspectorTool,
  "pdf-link-extractor": PdfLinkExtractorTool,
  "pdf-annotation-inspector": PdfAnnotationInspectorTool,
  "pdf-page-box-editor": PdfPageBoxEditorTool,
  "pdf-color-usage-analyzer": PdfColorUsageAnalyzerTool,
  "pdf-ink-coverage-estimator": PdfInkCoverageEstimatorTool,
  "pdf-print-cost-calculator": PdfPrintCostCalculatorTool,
  "pdf-attachment-extractor": PdfAttachmentExtractorTool,
  "pdf-attachment-embedder": PdfAttachmentEmbedderTool,
  "pdf-form-field-inspector": PdfFormFieldInspectorTool,
  "pdf-form-data-exporter": PdfFormDataExporterTool,
  "text-ngram-analyzer": TextNgramAnalyzerTool,
  "text-concordance": TextConcordanceTool,
  "text-readability": TextReadabilityAnalyzerTool,
  "text-unicode-inspector": TextUnicodeInspectorTool,
  "text-invisible-detector": TextInvisibleDetectorTool,
  "text-unicode-normalizer": TextUnicodeNormalizerTool,
  "text-column-extractor": TextColumnExtractorTool,
  "text-line-frequency": TextLineFrequencyTool,
  "json-to-xml": JsonToXmlTool,
  "toml-to-json": TomlToJsonTool,
  "unix-timestamp-converter": UnixTimestampConverterTool,
  "number-base-converter": NumberBaseConverterTool,
  "docx-inspector": DocxInspectorTool,
  "docx-image-extractor": DocxImageExtractorTool,
  "docx-metadata-cleaner": DocxMetadataCleanerTool,
  "docx-hyperlink-extractor": DocxHyperlinkExtractorTool,
  "docx-table-extractor": DocxTableExtractorTool,
  "xlsx-inspector": XlsxInspectorTool,
  "xlsx-duplicate-row-remover": XlsxDuplicateRowRemoverTool,
  "xlsx-sheet-splitter": XlsxSheetSplitterTool,
  "xlsx-sheet-merger": XlsxSheetMergerTool,
  "pptx-media-extractor": PptxMediaExtractorTool,
  "pdf-form-data-importer": PdfFormDataImporterTool,
  "pdf-bookmark-editor": PdfBookmarkEditorTool,
  "pdf-blank-page-inserter": PdfBlankPageInserterTool,
  "pdf-thumbnail-exporter": PdfThumbnailExporterTool,
  "image-sprite-sheet-slicer": ImageSpriteSheetSlicerTool,
  "image-pixel-outline": ImagePixelOutlineTool,
  "text-template-generator": TextTemplateGeneratorTool,
  "text-anonymizer": TextAnonymizerTool,
  "json-to-toml": JsonToTomlTool,
  "decimal-to-fraction": DecimalToFractionTool,
  "pdf-broken-link-checker": PdfBrokenLinkCheckerTool,
  "pdf-accessibility-inspector": PdfAccessibilityInspectorTool,
  "pdf-ocg-inspector": PdfOcgInspectorTool,
  "pdf-page-range-repeater": PdfPageRangeRepeaterTool,
  "pdf-page-interleaver": PdfPageInterleaverTool,
  "pdf-text-layer-inspector": PdfTextLayerInspectorTool,
  "pdf-form-field-renamer": PdfFormFieldRenamerTool,
  "pdf-form-field-remover": PdfFormFieldRemoverTool,
  "pdf-revision-history-inspector": PdfRevisionHistoryInspectorTool,
  "pdf-page-rotation-auditor": PdfPageRotationAuditorTool,
  "pdf-digital-signature-inspector": PdfDigitalSignatureInspectorTool,
  "image-color-cast-analyzer": ImageColorCastAnalyzerTool,
  "image-median-filter": ImageMedianFilterTool,
  "image-clahe": ImageClaheTool,
  "image-gamma-correction": ImageGammaCorrectionTool,
  "image-fourier-spectrum": ImageFourierSpectrumAnalyzerTool,
  "image-radial-blur": ImageRadialBlurTool,
  "image-lens-vignette-correction": ImageLensVignetteCorrectionTool,
  "image-jpeg-artifact-analyzer": ImageJpegArtifactAnalyzerTool,
  "image-defocus-estimator": ImageDefocusEstimatorTool,
  "text-line-ending-converter": TextLineEndingConverterTool,
  "text-indentation-converter": TextIndentationConverterTool,
  "text-delimiter-transformer": TextDelimiterTransformerTool,
  "text-character-set-comparator": TextCharacterSetComparatorTool,
  "text-sentence-length-analyzer": TextSentenceLengthAnalyzerTool,
  "text-paragraph-organizer": TextParagraphOrganizerTool,
  "text-acronym-extractor": TextAcronymExtractorTool,
  "text-markdown-link-extractor": TextMarkdownLinkExtractorTool,
  "json-to-tsv": JsonToTsvTool,
  "tsv-to-json": TsvToJsonTool,
  "csv-to-markdown-table": CsvToMarkdownTableTool,
  "markdown-table-to-csv": MarkdownTableToCsvTool,
  "json-to-ini": JsonToIniTool,
  "ini-to-json": IniToJsonTool,
  "srt-to-webvtt": SrtToWebVttTool,
  "docx-header-footer-extractor": DocxHeaderFooterExtractorTool,
  "docx-header-footer-remover": DocxHeaderFooterRemoverTool,
  "docx-footnote-extractor": DocxFootnoteExtractorTool,
  "docx-endnote-extractor": DocxEndnoteExtractorTool,
  "docx-bookmark-inspector": DocxBookmarkInspectorTool,
  "docx-field-code-inspector": DocxFieldCodeInspectorTool,
  "docx-toc-inspector": DocxTocInspectorTool,
  "xlsx-hidden-sheet-inspector": XlsxHiddenSheetInspectorTool,
  "xlsx-sheet-visibility-editor": XlsxSheetVisibilityEditorTool,
  "xlsx-data-validation-inspector": XlsxDataValidationInspectorTool,
  "xlsx-conditional-formatting-inspector": XlsxConditionalFormattingInspectorTool,
  "xlsx-external-link-inspector": XlsxExternalLinkInspectorTool,
  "xlsx-merged-cell-inspector": XlsxMergedCellInspectorTool,
  "pptx-hyperlink-inspector": PptxHyperlinkInspectorTool,
  "pptx-slide-visibility-editor": PptxSlideVisibilityEditorTool,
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
    <ToolReadyRoot key={slug} slug={slug}>
      <ToolErrorBoundary>
        <C />
      </ToolErrorBoundary>
    </ToolReadyRoot>
  );
}

function ToolReadyRoot({ slug, children }: { slug: string; children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const updateReady = () => setReady(
      !root.querySelector('[data-tool-loading="true"]') &&
      !root.querySelector('[data-upload-ready="false"]'),
    );
    updateReady();
    const observer = new MutationObserver(updateReady);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-upload-ready", "data-tool-loading"] });
    return () => observer.disconnect();
  }, [slug]);

  return (
    <div
      ref={rootRef}
      className="contents"
      data-tool-root={slug}
      data-tool-ready={ready ? "true" : "false"}
      aria-busy={!ready}
      inert={!ready}
    >
      {children}
    </div>
  );
}
