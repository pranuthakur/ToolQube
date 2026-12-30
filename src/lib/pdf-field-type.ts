import {
  PDFButton, PDFCheckBox, PDFDropdown, PDFOptionList, PDFRadioGroup,
  PDFSignature, PDFTextField, type PDFField,
} from "pdf-lib";

// Runtime class names are shortened in the production bundle.
export function pdfFieldType(field: PDFField) {
  if (field instanceof PDFTextField) return "PDFTextField";
  if (field instanceof PDFCheckBox) return "PDFCheckBox";
  if (field instanceof PDFRadioGroup) return "PDFRadioGroup";
  if (field instanceof PDFDropdown) return "PDFDropdown";
  if (field instanceof PDFOptionList) return "PDFOptionList";
  if (field instanceof PDFSignature) return "PDFSignature";
  if (field instanceof PDFButton) return "PDFButton";
  return "Unknown";
}
