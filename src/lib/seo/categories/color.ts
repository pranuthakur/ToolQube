import type { ToolSeoContent } from "../tool-seo-types";

export const COLOR_SEO: Record<string, ToolSeoContent> = {
  "color-palette-generator": {
    seoTitle: "Color Palette Generator — Harmonies from Base Color",
    metaDescription: "Generate color harmonies from a base color and export swatches — complementary, analogous, triadic and more palettes.",
    introduction: "Color Palette Generator creates color harmonies from a base color you choose — offering complementary, analogous, triadic and other harmony types — with exportable swatches for design work.",
    howToUse: [
      "Pick your base color.",
      "Choose a harmony type.",
      "Review the generated palette.",
      "Export or copy the swatches.",
    ],
    useCases: [
      "Create color schemes for websites",
      "Find harmonious color combinations",
      "Generate palettes for design projects",
      "Verify contrast for the palette with [Color Contrast Checker](/tools/color-contrast-checker) or convert swatches with [Color Code Converter](/tools/color-code-converter).",
    ],
    faqs: [
      { q: "What harmony types are available?", a: "Complementary, analogous, triadic and other standard harmonies." },
      { q: "Can I export the palette?", a: "Yes — swatches can be exported or copied." },
      { q: "Is everything local?", a: "Yes — palette generation happens in your browser." },
    ],
  },
  "color-code-converter": {
    seoTitle: "Color Code Converter — HEX, RGB, HSL & HSV",
    metaDescription: "Convert colors between HEX, RGB, RGBA, HSL, HSLA and HSV — instant color format conversion online.",
    introduction: "Color Code Converter translates color values between HEX, RGB, RGBA, HSL, HSLA and HSV formats — entering any format and getting all others instantly.",
    howToUse: [
      "Enter a color in any supported format.",
      "View the converted values in all formats.",
      "Copy the format you need.",
    ],
    useCases: [
      "Convert HEX to RGB",
      "Get HSL values from a color",
      "Translate color formats for CSS",
      "Build a gradient from the color with [CSS Gradient Generator](/tools/css-gradient-generator) or a palette with [Color Palette Generator](/tools/color-palette-generator).",
    ],
    supportedFormats: "HEX, RGB, RGBA, HSL, HSLA and HSV.",
    faqs: [
      { q: "Which formats are supported?", a: "HEX, RGB, RGBA, HSL, HSLA and HSV." },
      { q: "Do I need to enter a specific format?", a: "No — any supported format works; all others are computed." },
    ],
  },
  "color-contrast-checker": {
    seoTitle: "Color Contrast Checker — WCAG Compliance",
    metaDescription: "Calculate WCAG contrast ratios and AA/AAA compliance for text colors — check accessibility online.",
    introduction: "Color Contrast Checker calculates the contrast ratio between foreground and background colors — reporting WCAG AA and AAA compliance for accessible text design.",
    howToUse: [
      "Enter the foreground (text) color.",
      "Enter the background color.",
      "Review the contrast ratio.",
      "Check AA/AAA compliance status.",
    ],
    useCases: [
      "Check text readability",
      "Verify WCAG accessibility compliance",
      "Test color combinations for UI",
      "Generate an accessible pair automatically with [Accessible Color Pair Generator](/tools/accessible-color-pair-generator).",
    ],
    faqs: [
      { q: "What WCAG levels are checked?", a: "Both AA and AAA compliance are reported." },
      { q: "What's a passing ratio?", a: "WCAG AA requires 4.5:1 for normal text; AAA requires 7:1." },
      { q: "Is it just for text?", a: "It's designed for text contrast but applies to any color pair." },
    ],
  },
  "css-gradient-generator": {
    seoTitle: "CSS Gradient Generator — Linear & Radial",
    metaDescription: "Create linear and radial CSS gradients with editable color stops — design gradients visually online.",
    introduction: "CSS Gradient Generator lets you design linear and radial CSS gradients visually — with editable color stops, angles and positions — then copy the generated CSS.",
    howToUse: [
      "Choose linear or radial gradient.",
      "Add and position color stops.",
      "Adjust angle or shape.",
      "Copy the generated CSS.",
    ],
    useCases: [
      "Design CSS gradients visually",
      "Create background gradients",
      "Generate gradient CSS code",
      "Pick the exact color values with [Color Code Converter](/tools/color-code-converter) first.",
    ],
    faqs: [
      { q: "Are linear and radial supported?", a: "Yes — both gradient types are supported." },
      { q: "Can I add multiple colors?", a: "Yes — editable color stops allow multiple colors." },
      { q: "Does it output CSS?", a: "Yes — copy the generated CSS gradient code." },
    ],
  },
  "css-box-shadow-generator": {
    seoTitle: "CSS Box Shadow Generator — Single & Multi-Layer",
    metaDescription: "Build single and multilayer box shadows with live preview — design CSS shadows visually online.",
    introduction: "CSS Box Shadow Generator creates box-shadow CSS with live preview — supporting single and multilayer shadows with offset, blur, spread and color controls.",
    howToUse: [
      "Adjust shadow offset, blur and spread.",
      "Choose shadow color and opacity.",
      "Add layers for complex shadows.",
      "Copy the generated CSS.",
    ],
    useCases: [
      "Design element shadows",
      "Create layered shadow effects",
      "Generate box-shadow CSS code",
    ],
    faqs: [
      { q: "Can I create multiple shadows?", a: "Yes — multilayer shadows are supported." },
      { q: "Is there a live preview?", a: "Yes — see the shadow on a preview element." },
      { q: "Does it output CSS?", a: "Yes — copy the box-shadow CSS." },
    ],
  },
  "css-border-radius-generator": {
    seoTitle: "CSS Border Radius Generator — Corner Radii",
    metaDescription: "Tune corner radii independently with elliptical support — design rounded corners visually online.",
    introduction: "CSS Border Radius Generator lets you adjust each corner's radius independently — with elliptical (horizontal/vertical) radius support — then copy the generated CSS.",
    howToUse: [
      "Adjust each corner's radius.",
      "Use elliptical controls for non-circular corners.",
      "Preview the result.",
      "Copy the generated CSS.",
    ],
    useCases: [
      "Design rounded corners",
      "Create elliptical corner effects",
      "Generate border-radius CSS",
    ],
    faqs: [
      { q: "Can corners be different?", a: "Yes — each corner is independently adjustable." },
      { q: "What are elliptical radii?", a: "Different horizontal and vertical radius values for oval corners." },
      { q: "Does it output CSS?", a: "Yes — copy the border-radius CSS." },
    ],
  },
  "css-glassmorphism-generator": {
    seoTitle: "CSS Glassmorphism Generator — Frosted Glass UI",
    metaDescription: "Create translucent glass UI styles with blur, borders and shadows — glassmorphism CSS generator online.",
    introduction: "CSS Glassmorphism Generator creates frosted-glass UI styles — with backdrop blur, translucent backgrounds, borders and shadows — then exports the CSS for modern interfaces.",
    howToUse: [
      "Adjust blur and transparency.",
      "Set border and shadow properties.",
      "Preview the glass effect.",
      "Copy the generated CSS.",
    ],
    useCases: [
      "Design glassmorphism UI elements",
      "Create frosted-glass cards",
      "Generate modern translucent styles",
    ],
    faqs: [
      { q: "What is glassmorphism?", a: "A design style with translucent, blurred backgrounds resembling frosted glass." },
      { q: "Does it output CSS?", a: "Yes — copy the complete glassmorphism CSS." },
      { q: "Is there a preview?", a: "Yes — see the effect live." },
    ],
  },
  "css-text-shadow-generator": {
    seoTitle: "CSS Text Shadow Generator — Multi-Layer Effects",
    metaDescription: "Build multi-layer text-shadow effects with offsets, blur, color and opacity — design text shadows visually.",
    introduction: "CSS Text Shadow Generator creates text-shadow effects with multiple layers — controlling offsets, blur, color and opacity for each layer — then exports the CSS.",
    howToUse: [
      "Add shadow layers.",
      "Set offset, blur, color and opacity per layer.",
      "Preview the text effect.",
      "Copy the generated CSS.",
    ],
    useCases: [
      "Design text shadow effects",
      "Create layered typography effects",
      "Generate text-shadow CSS",
    ],
    faqs: [
      { q: "Can I add multiple shadows?", a: "Yes — multilayer text shadows are supported." },
      { q: "Is there a preview?", a: "Yes — preview text with your shadows." },
      { q: "Does it output CSS?", a: "Yes — copy the text-shadow CSS." },
    ],
  },
  "css-transform-generator": {
    seoTitle: "CSS Transform Generator — Translate, Rotate & Scale",
    metaDescription: "Compose translate, rotate, scale and skew transforms with origin controls — build CSS transforms visually.",
    introduction: "CSS Transform Generator composes CSS transforms — translate, rotate, scale and skew — with transform-origin controls — then exports the generated CSS.",
    howToUse: [
      "Set translate, rotate, scale and skew values.",
      "Adjust transform origin.",
      "Preview the transformation.",
      "Copy the generated CSS.",
    ],
    useCases: [
      "Design CSS transformations",
      "Create rotate/scale effects",
      "Generate transform CSS code",
    ],
    faqs: [
      { q: "Which transforms are supported?", a: "Translate, rotate, scale and skew." },
      { q: "Can I set transform origin?", a: "Yes — origin controls are included." },
      { q: "Does it output CSS?", a: "Yes — copy the transform CSS." },
    ],
  },
  "css-animation-generator": {
    seoTitle: "CSS Animation Generator — Keyframe Animations",
    metaDescription: "Generate keyframe animations with duration, timing, iterations, direction and fill mode — CSS animation builder.",
    introduction: "CSS Animation Generator builds CSS keyframe animations — with controls for duration, timing function, iteration count, direction and fill mode — then exports the CSS.",
    howToUse: [
      "Define keyframe states.",
      "Set duration and timing function.",
      "Configure iterations, direction and fill mode.",
      "Preview and copy the CSS.",
    ],
    useCases: [
      "Create CSS animations",
      "Build keyframe effects",
      "Generate animation CSS code",
      "Combine with transitions from [CSS Transform Generator](/tools/css-transform-generator) or layout from [CSS Flexbox Generator](/tools/css-flexbox-generator).",
    ],
    faqs: [
      { q: "Can I control iterations?", a: "Yes — iteration count, direction and fill mode are configurable." },
      { q: "Does it generate keyframes?", a: "Yes — define states and it builds the @keyframes CSS." },
      { q: "Is there a preview?", a: "Yes — preview animations live." },
    ],
  },
  "css-flexbox-generator": {
    seoTitle: "CSS Flexbox Generator — Visual Layout Builder",
    metaDescription: "Configure a live flex layout and export its CSS declarations — visual flexbox builder online.",
    introduction: "CSS Flexbox Generator lets you configure flexbox layouts visually — with live preview of flex-direction, justify, align, wrap and gap — then exports the CSS declarations.",
    howToUse: [
      "Set flex-direction and wrap.",
      "Configure justify-content and align-items.",
      "Adjust gap and item properties.",
      "Copy the generated CSS.",
    ],
    useCases: [
      "Design flexbox layouts",
      "Learn flex properties visually",
      "Generate flex CSS code",
      "Try a different layout engine with [CSS Grid Generator](/tools/css-grid-generator) or preview transforms with [CSS Transform Generator](/tools/css-transform-generator).",
    ],
    faqs: [
      { q: "Is there a live preview?", a: "Yes — see the layout update as you configure." },
      { q: "Does it output CSS?", a: "Yes — copy the flex declarations." },
      { q: "Can I control item alignment?", a: "Yes — item-level properties are supported." },
    ],
  },
  "css-grid-generator": {
    seoTitle: "CSS Grid Generator — Tracks, Gaps & Spans",
    metaDescription: "Preview grid tracks, independent gaps and item spans with validated CSS output — visual grid builder.",
    introduction: "CSS Grid Generator lets you design CSS grid layouts — configuring tracks, independent row/column gaps and item spans — with validated CSS output and live preview.",
    howToUse: [
      "Define grid columns and rows.",
      "Set row and column gaps.",
      "Configure item spans.",
      "Preview and copy the CSS.",
    ],
    useCases: [
      "Design CSS grid layouts",
      "Create complex page structures",
      "Generate grid CSS code",
    ],
    faqs: [
      { q: "Can rows and columns have different gaps?", a: "Yes — independent gaps are supported." },
      { q: "Does it validate the CSS?", a: "Yes — output is validated before copying." },
      { q: "Is there a live preview?", a: "Yes — preview the grid as you build." },
    ],
  },
  "css-filter-generator": {
    seoTitle: "CSS Filter Generator — Image Filter Effects",
    metaDescription: "Compose CSS image filters and preview them on a local image — blur, brightness, contrast and more.",
    introduction: "CSS Filter Generator composes CSS filter functions — blur, brightness, contrast, grayscale and more — with live preview on a local image, then exports the CSS.",
    howToUse: [
      "Choose a local image to preview.",
      "Adjust filter values (blur, brightness, etc.).",
      "Preview the filtered result.",
      "Copy the filter CSS.",
    ],
    useCases: [
      "Design image filter effects",
      "Create CSS filter combinations",
      "Preview filters before applying",
    ],
    faqs: [
      { q: "Which filters are supported?", a: "Blur, brightness, contrast, grayscale and related CSS filters." },
      { q: "Can I preview on my own image?", a: "Yes — use a local image for preview." },
      { q: "Does it output CSS?", a: "Yes — copy the filter CSS." },
    ],
  },
  "accessible-color-pair-generator": {
    seoTitle: "Accessible Color Pair Generator — WCAG Contrast",
    metaDescription: "Find compatible foreground and background shades for a chosen WCAG contrast ratio — accessible color pairs.",
    introduction: "Accessible Color Pair Generator finds foreground and background color combinations that meet a WCAG contrast ratio you choose — helping you build accessible color schemes.",
    howToUse: [
      "Choose your base color.",
      "Set the target WCAG contrast ratio.",
      "Review compatible color pairs.",
      "Copy the colors you need.",
    ],
    useCases: [
      "Find accessible text/background pairs",
      "Design WCAG-compliant color schemes",
      "Generate color combinations meeting contrast requirements",
    ],
    faqs: [
      { q: "Which WCAG ratios are supported?", a: "Common ratios like 4.5:1 and 7:1 are available." },
      { q: "Does it guarantee compliance?", a: "It finds pairs meeting the chosen ratio — always verify in context." },
      { q: "Can I use my own base color?", a: "Yes — generate pairs from any base color." },
    ],
  },
};
