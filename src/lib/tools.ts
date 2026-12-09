export type ToolCategory =
  | "organize"
  | "optimize"
  | "convert"
  | "edit"
  | "security";

export type ToolStatus = "live" | "soon";

export interface Tool {
  slug: string;
  title: string;
  short: string;
  description: string;
  category: ToolCategory;
  icon: string; // lucide icon key
  status: ToolStatus;
  keywords: string[];
  popular?: boolean;
}

export const CATEGORY_LABELS: Record<ToolCategory, string> = {
  organize: "Organize PDF",
  optimize: "Optimize PDF",
  convert: "Convert PDF",
  edit: "Edit PDF",
  security: "Security",
};

export const TOOLS: Tool[] = [
  {
    slug: "merge-pdf",
    title: "Merge PDF",
    short: "Combine multiple PDFs into one.",
    description: "Merge two or more PDF files into a single document, in the order you choose.",
    category: "organize",
    icon: "combine",
    status: "live",
    keywords: ["merge", "combine", "join"],
    popular: true,
  },
  {
    slug: "split-pdf",
    title: "Split PDF",
    short: "Extract pages or split into separate files.",
    description: "Pull out a page range or split every page into its own PDF — downloaded as a ZIP.",
    category: "organize",
    icon: "split",
    status: "live",
    keywords: ["split", "extract", "separate", "pages"],
    popular: true,
  },
  {
    slug: "organize-pdf",
    title: "Organize PDF",
    short: "Reorder, rotate and delete pages.",
    description: "See every page as a thumbnail, then drag to reorder, rotate or remove pages.",
    category: "organize",
    icon: "layout-grid",
    status: "live",
    keywords: ["organize", "reorder", "pages", "delete"],
  },
  {
    slug: "extract-pages",
    title: "Extract PDF Pages",
    short: "Pick pages and build a new PDF.",
    description: "Select individual pages from a PDF and export them as a brand-new document.",
    category: "organize",
    icon: "scissors",
    status: "live",
    keywords: ["extract", "pages", "select"],
  },
  {
    slug: "rotate-pdf",
    title: "Rotate PDF",
    short: "Fix orientation page by page or all at once.",
    description: "Rotate every page or pick specific ones — perfect for fixing sideways scans.",
    category: "organize",
    icon: "rotate-cw",
    status: "live",
    keywords: ["rotate", "orientation", "sideways"],
    popular: true,
  },
  {
    slug: "compress-pdf",
    title: "Optimize PDF",
    short: "Rebuild PDFs with optimized object streams — lossless.",
    description: "Re-save your PDF with optimized object streams. Lossless: preserves all content, but may not reduce file size.",
    category: "optimize",
    icon: "shrink",
    status: "live",
    keywords: ["compress", "optimize", "reduce", "size", "smaller"],
    popular: true,
  },
  {
    slug: "pdf-to-jpg",
    title: "PDF to JPG",
    short: "Turn every page into a JPG image.",
    description: "Render PDF pages as high-quality JPG images — download individually or as a ZIP.",
    category: "convert",
    icon: "image-down",
    status: "live",
    keywords: ["pdf to jpg", "image", "convert", "png"],
  },
  {
    slug: "pdf-to-excel",
    title: "PDF to Excel",
    short: "Extract tables and text into a spreadsheet.",
    description: "Pull table-like data and text out of your PDF into a clean .xlsx workbook — one sheet per page. Processed locally; scanned PDFs need OCR (not supported yet).",
    category: "convert",
    icon: "file-spreadsheet",
    status: "live",
    keywords: ["pdf to excel", "xlsx", "table", "spreadsheet", "csv", "data"],
    popular: true,
  },
  {
    slug: "jpg-to-pdf",
    title: "JPG to PDF",
    short: "Photos to a clean PDF document.",
    description: "Convert JPG images into a polished PDF, one image per page.",
    category: "convert",
    icon: "image",
    status: "live",
    keywords: ["jpg", "jpeg", "image to pdf", "photo"],
  },
  {
    slug: "image-to-pdf",
    title: "Image to PDF",
    short: "JPG, PNG and WebP into a styled PDF.",
    description: "Full control over page size, orientation, margins, scaling and quality.",
    category: "convert",
    icon: "images",
    status: "live",
    keywords: ["image", "png", "webp", "jpg", "convert"],
    popular: true,
  },
  {
    slug: "watermark-pdf",
    title: "Add Watermark",
    short: "Stamp text across every page.",
    description: "Add a custom text watermark with position, opacity, rotation and size control.",
    category: "edit",
    icon: "stamp",
    status: "live",
    keywords: ["watermark", "text", "stamp"],
  },
  {
    slug: "page-numbers",
    title: "Page Numbers",
    short: "Number every page automatically.",
    description: "Add page numbers in any corner with custom format and starting number.",
    category: "edit",
    icon: "list-ordered",
    status: "live",
    keywords: ["page numbers", "numbering", "footer"],
  },
  {
    slug: "add-images",
    title: "Add Images to PDF",
    short: "Stamp a logo or picture onto pages.",
    description: "Insert an image onto your PDF pages and control its position and size.",
    category: "edit",
    icon: "image-plus",
    status: "live",
    keywords: ["image", "logo", "insert", "picture"],
  },
  {
    slug: "protect-pdf",
    title: "Protect PDF",
    short: "Password-protect your document.",
    description: "Encrypt your PDF with a password using genuine PDF encryption.",
    category: "security",
    icon: "lock",
    status: "soon",
    keywords: ["protect", "password", "encrypt", "secure"],
  },
  {
    slug: "unlock-pdf",
    title: "Unlock PDF",
    short: "Open password-protected PDFs.",
    description: "Remove password protection from PDFs you are authorized to access.",
    category: "security",
    icon: "lock-open",
    status: "soon",
    keywords: ["unlock", "password", "decrypt", "remove"],
  },
];

export const getTool = (slug: string) => TOOLS.find((t) => t.slug === slug);
export const liveTools = () => TOOLS.filter((t) => t.status === "live");
export const popularTools = () => TOOLS.filter((t) => t.popular);
