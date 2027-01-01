"use client";

import { useState, type CSSProperties } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ALIGN, accessiblePairs, DIRECTIONS, filterStyle, flexStyles, gridStyles, JUSTIFY, styleRule, WRAP } from "@/lib/color-550";
import { numberIn } from "@/lib/mission-550-input";
import { Output, ToolError, useObjectUrl } from "./expansion-shared";
import { Alert, InputGuidance } from "./guidance";
import { Control, initialValues, type Input, type Values } from "./mission-550-shared";

const choice = (name: string, label: string, choices: string[]): Input => ({ name, label, choices });
const numeric = (name: string, label: string, initial: string, min = 0, max = 120): Input => ({ name, label, initial, min, max, type: "number" });
const items = numeric("items", "Preview item count", "5", 1, 18);
const flexFields = [choice("direction", "Direction", DIRECTIONS), choice("justify", "Justify content", JUSTIFY),
  choice("align", "Align items", ALIGN), choice("wrap", "Wrapping", WRAP), numeric("gap", "Gap (px)", "12"), items];
const gridFields: Input[] = [
  { name: "columns", label: "Column tracks", initial: "1fr 1fr 1fr", type: "area", rows: 2, limit: 300 },
  { name: "rows", label: "Row tracks", initial: "minmax(50px, auto) minmax(50px, auto)", type: "area", rows: 2, limit: 300 },
  numeric("columnGap", "Column gap (px)", "12"), numeric("rowGap", "Row gap (px)", "12"),
  numeric("spanCols", "First item column span", "2", 1, 12), numeric("spanRows", "First item row span", "1", 1, 12), items,
];
const filterFields = [
  numeric("brightness", "Brightness (%)", "100", 0, 200), numeric("contrast", "Contrast (%)", "100", 0, 200),
  numeric("saturate", "Saturation (%)", "100", 0, 300), numeric("grayscale", "Grayscale (%)", "0", 0, 100),
  numeric("sepia", "Sepia (%)", "0", 0, 100), numeric("hue-rotate", "Hue rotation (degrees)", "0", 0, 360),
  numeric("blur", "Blur (px)", "0", 0, 24),
];

function Controls({ fields, values, change }: { fields: Input[]; values: Values; change: (name: string, value: string) => void }) {
  return <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">
    {fields.map((field) => <Control key={field.name} field={field} value={values[field.name]} change={(value) => change(field.name, value)} />)}
  </div>;
}

function Reset({ onClick }: { onClick: () => void }) {
  return <div><button type="button" className="btn btn-soft px-4 py-2" onClick={onClick}>Reset</button></div>;
}

function LayoutDesigner({ grid }: { grid: boolean }) {
  const fields = grid ? gridFields : flexFields;
  const [values, setValues] = useState(() => initialValues(fields));
  let container: CSSProperties | undefined;
  let firstItem: CSSProperties | undefined;
  let error = "";
  let code = "";
  let count = 0;
  try {
    count = numberIn(values.items, 1, 18, "Preview item count", true);
    if (grid) {
      const styles = gridStyles(values);
      container = styles.container as CSSProperties;
      firstItem = styles.item;
      code = styleRule(".layout", styles.container) + "\n\n" + styleRule(".layout > :first-child", styles.item);
    } else {
      const styles = flexStyles(values);
      container = styles as CSSProperties;
      code = styleRule(".layout", styles);
    }
  } catch (failure) { error = failure instanceof Error ? failure.message : "Choose valid layout values."; }
return <div className="card grid min-w-0 gap-4 p-4 sm:p-6">
    <InputGuidance>{grid ? "Define column and row tracks with CSS grid syntax (for example 1fr 2fr or minmax(50px, 1fr)), set gaps, and optionally span the first item. Preview item count is 1–18." : "Choose direction, justification, alignment, wrapping and gap for a flex container, then set the preview item count (1–18)."}</InputGuidance>
    <Controls fields={fields} values={values} change={(name, value) => setValues((old) => ({ ...old, [name]: value }))} />
    {grid && <p className="text-sm text-[var(--desc)]">Enter space-separated tracks such as 1fr 2fr, 120px auto, or minmax(50px, 1fr). The first item demonstrates spanning.</p>}
    <Reset onClick={() => setValues(initialValues(fields))} />
    <ToolError message={error} />
    {container && <>
      <div className="min-w-0 overflow-auto rounded-xl bg-[var(--elevated)] p-3" tabIndex={0} aria-label="Layout preview">
        <div style={container} className="min-h-40">
          {Array.from({ length: count }, (_, index) => <div key={index} style={index === 0 ? firstItem : undefined}
            className="grid min-w-12 place-items-center rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-center text-sm font-semibold">
            Item {index + 1}
          </div>)}
        </div>
      </div>
      <Output value={code} filename={grid ? "grid-layout.css" : "flex-layout.css"} />
    </>}
  </div>;
}

export const CssFlexbox = () => <LayoutDesigner grid={false} />;
export const CssGrid = () => <LayoutDesigner grid />;

const imageAccept = { "image/png": [".png"], "image/jpeg": [".jpg", ".jpeg"], "image/webp": [".webp"], "image/avif": [".avif"], "image/gif": [".gif"] };
export function CssFilter() {
  const [values, setValues] = useState(() => initialValues(filterFields));
  const [file, setFile] = useState<File>();
  const [imageError, setImageError] = useState("");
  const url = useObjectUrl(file ?? null);
  let filter = "";
  let error = "";
  try { filter = filterStyle(values); }
  catch (failure) { error = failure instanceof Error ? failure.message : "Choose valid filter values."; }
  return <div className="card grid min-w-0 gap-4 p-4 sm:p-6">
    <Controls fields={filterFields} values={values} change={(name, value) => setValues((old) => ({ ...old, [name]: value }))} />
    <UploadZone title="Choose a preview image" accept={imageAccept} multiple={false} autoSavePdf={false}
      onFiles={([image]) => {
        const valid = image && image.size > 0 && image.size <= 8 * 1024 * 1024;
        setImageError(valid ? "" : "Choose an image up to 8 MiB.");
        setFile(valid ? image : undefined);
      }} />
    <Reset onClick={() => { setFile(undefined); setImageError(""); setValues(initialValues(filterFields)); }} />
    <ToolError message={error || imageError} />
    {filter && <>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        {["Original", "Filtered"].map((label) => <figure className="grid min-w-0 gap-2" key={label}>
          <figcaption className="text-sm font-semibold">{label}</figcaption>
          <div className="overflow-hidden rounded-xl bg-[var(--elevated)]">
            {url ?
              /* eslint-disable-next-line @next/next/no-img-element */
              <img className="max-h-80 w-full object-contain" src={url} alt={label + " preview"} style={{ filter: label === "Filtered" ? filter : "none" }}
                onLoad={(event) => {
                  const image = event.currentTarget;
                  if (image.naturalWidth * image.naturalHeight > 25_000_000) { setImageError("Preview images are limited to 25 megapixels."); setFile(undefined); }
                }} onError={() => { setImageError("This local image could not be decoded."); setFile(undefined); }} />
              : <div aria-hidden="true" className="h-32" style={{
                filter: label === "Filtered" ? filter : "none",
                background: "linear-gradient(45deg, #121c44 0%, #4375a1 25%, #e3ac67 50%, #b33159 75%, #f6eacd 100%)",
              }} />}
          </div>
        </figure>)}
      </div>
      <Output value={styleRule(".filtered", { filter })} filename="image-filter.css" />
    </>}
  </div>;
}

const pairFields: Input[] = [
  { name: "base", label: "Base color", type: "color", initial: "#bc5636" },
  choice("role", "Base color role", ["Background", "Foreground"]),
  choice("minimum", "Minimum contrast", ["4.5:1 (AA text)", "3:1 (AA large text)", "7:1 (AAA text)"]),
];
export function AccessibleColorPairs() {
  const [values, setValues] = useState(() => initialValues(pairFields));
  const pairs = accessiblePairs(values.base, values.role, Number.parseFloat(values.minimum));
  const css = pairs.map((pair, index) => styleRule(".color-pair-" + (index + 1), { color: pair.foreground.hex, backgroundColor: pair.background.hex })).join("\n\n");
return <div className="card grid min-w-0 gap-4 p-4 sm:p-6">
    <InputGuidance>Pick a base color and its role, then choose a WCAG minimum (4.5:1 for normal text, 3:1 for large text, or 7:1 for AAA normal text). The tool keeps the base fixed and searches toward black or white for opaque sRGB pairs. If no pair meets the ratio, adjust the base or lower the minimum.</InputGuidance>
    <Controls fields={pairFields} values={values} change={(name, value) => setValues((old) => ({ ...old, [name]: value }))} />
    <p className="text-sm text-[var(--desc)]">Keeps the base color fixed and searches toward black and white for opaque sRGB pairs that meet the selected WCAG contrast ratio.</p>
    <Reset onClick={() => setValues(initialValues(pairFields))} />
    {!pairs.length && <ToolError message="The fixed base cannot meet this ratio with either black or white. Adjust the base or choose a lower minimum." />}
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      {pairs.map((pair) => <div key={pair.foreground.hex + pair.background.hex} className="grid min-w-0 gap-2 rounded-xl border p-3">
        <div className="rounded-lg p-4" style={{ color: pair.foreground.hex, backgroundColor: pair.background.hex }}>
          <span className="font-semibold">Text preview</span><p>{pair.ratio.toFixed(3)}:1</p>
        </div>
        <p className="break-words text-sm">Foreground {pair.foreground.hex} · {pair.foreground.rgb} · {pair.foreground.hsl}</p>
        <p className="break-words text-sm">Background {pair.background.hex} · {pair.background.rgb} · {pair.background.hsl}</p>
      </div>)}
    </div>
    {pairs.length > 0 && <Output value={css} filename="accessible-color-pairs.css" />}
  </div>;
}
