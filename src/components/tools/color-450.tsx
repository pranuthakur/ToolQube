"use client";

import { useMemo, useState } from "react";
import { borderRadiusCss, boxShadowCss, contrastRatio, glassmorphismCss, gradientCss, parseColor, rgbToCss, rgbToHex, rgbToHsl, rgbToHsv, wcagAssessment, type GradientStop, type RadiusCorner, type ShadowLayer } from "@/lib/color-450";
import { Copy, Field, Output, Select } from "./expansion-shared";
import { Alert, DisabledHint, InputGuidance, parseColorSafe } from "./guidance";

function useParsed(input: string) {
  return useMemo(() => {
    if (!input.trim()) return null;
    try { return parseColor(input); } catch { return null; }
  }, [input]);
}

function Swatch({ color, label }: { color: string; label?: string }) {
  return <div className="grid gap-1">
    <div className="h-16 w-full rounded-xl border border-[var(--border)]" style={{ background: color }} />
    {label && <p className="text-xs text-[var(--desc)]">{label}</p>}
  </div>;
}

export function ColorCodeConverter() {
  const [input, setInput] = useState("#bc5636");
  const parsed = useParsed(input);
  const safe = input.trim() ? parseColorSafe(input) : null;
  const issue = input.trim() && !parsed ? safe?.error ?? "Unrecognized color format." : "";
  const values = useMemo(() => {
    if (!parsed) return null;
    const { rgb } = parsed;
    const hsl = rgbToHsl(rgb), hsv = rgbToHsv(rgb);
    return {
      hex: rgbToHex(rgb), css: rgbToCss(rgb),
      rgb: `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`,
      rgba: `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Number(rgb.a.toFixed(3))})`,
      hsl: `hsl(${hsl.h.toFixed(0)}, ${hsl.s.toFixed(1)}%, ${hsl.l.toFixed(1)}%)`,
      hsla: `hsla(${hsl.h.toFixed(0)}, ${hsl.s.toFixed(1)}%, ${hsl.l.toFixed(1)}%, ${Number(rgb.a.toFixed(3))})`,
      hsv: `hsv(${hsv.h.toFixed(0)}, ${hsv.s.toFixed(1)}%, ${hsv.v.toFixed(1)}%)`,
    };
  }, [parsed]);
  return <div className="grid gap-4">
    <div className="card grid gap-3 p-4 sm:p-6">
      <Field label="Color (HEX, rgb(), hsl() or hsv())">
        <input className="input w-full font-mono" value={input} onChange={(e) => setInput(e.target.value)} placeholder="#bc5636 or rgb(188, 86, 54)" aria-invalid={issue ? true : undefined} />
      </Field>
      <InputGuidance>Enter a CSS color: #rgb/#rgba, #rrggbb/#rrggbbaa, rgb()/rgba(), hsl()/hsla() or hsv(). Alpha is preserved in RGBA/HSLA outputs; use a solid color when you need predictable printing.</InputGuidance>
      {issue && <Alert tone="error" title="Unrecognized color format">{issue} Try #1a2b3c, rgb(26, 43, 60) or hsl(210, 39%, 19%).</Alert>}
    </div>
    {values && <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Swatch color={values.css} label="Preview" />
        <Swatch color={values.hex} label={values.hex} />
        <Swatch color={values.css} label={"Alpha " + parsed!.rgb.a.toFixed(2)} />
      </div>
      <div className="card grid gap-2 p-4">
        {Object.entries(values).map(([format, css]) => <div key={format} className="flex min-w-0 items-center justify-between gap-3">
          <span className="text-sm font-semibold uppercase text-[var(--desc)]">{format}</span>
          <code className="min-w-0 flex-1 truncate rounded-lg bg-[var(--elevated)] px-2 py-1 text-right font-mono text-sm">{css}</code>
          <Copy value={css} label={"Copy " + format} />
        </div>)}
      </div>
    </div>}
  </div>;
}

export function ColorContrastChecker() {
  const [foreground, setForeground] = useState("#111827");
  const [background, setBackground] = useState("#ffffff");
  const fg = useParsed(foreground), bg = useParsed(background);
  const fgSafe = foreground.trim() ? parseColorSafe(foreground) : null;
  const bgSafe = background.trim() ? parseColorSafe(background) : null;
  const fgIssue = foreground.trim() && !fg ? fgSafe?.error ?? "Invalid foreground color." : "";
  const bgIssue = background.trim() && !bg ? bgSafe?.error ?? "Invalid background color." : "";
  const issue = fgIssue || bgIssue;
  const assessment = fg && bg ? wcagAssessment(contrastRatio(fg.rgb, bg.rgb)) : null;
  const alphaNote = fg && bg && (fg.rgb.a < 1 || bg.rgb.a < 1)
    ? "At least one color has alpha. The ratio uses the RGB channels and the preview composites transparency over white; use opaque colors for a predictable audit."
    : "";
  return <div className="grid gap-4">
    <div className="card grid gap-3 p-4 sm:grid-cols-2 sm:p-6">
      <InputGuidance>Enter a foreground and background color in HEX, rgb()/rgba() or hsl()/hsla(). The checker reports WCAG 2.x ratios for normal and large text.</InputGuidance>
      <Field label="Foreground color"><input className="input w-full font-mono" value={foreground} onChange={(e) => setForeground(e.target.value)} aria-invalid={fgIssue ? true : undefined} /></Field>
      <Field label="Background color"><input className="input w-full font-mono" value={background} onChange={(e) => setBackground(e.target.value)} aria-invalid={bgIssue ? true : undefined} /></Field>
    </div>
    {issue && <Alert tone="error" title="Check the colors">{fgIssue ? `Foreground: ${fgIssue}` : ""}{bgIssue ? `${fgIssue ? " " : ""}Background: ${bgIssue}` : ""} Try #111827 on #ffffff, or rgb(17, 24, 39) on rgb(255, 255, 255).</Alert>}
    {alphaNote && <Alert tone="info" title="Transparency note">{alphaNote}</Alert>}
    {assessment && <div className="card grid gap-3 p-4 sm:p-6">
      <div className="flex items-center gap-4">
        <div className="rounded-xl border border-[var(--border)] p-6" style={{ background: bg!.rgb.a < 1 ? "#fff" : rgbToCss(bg!.rgb), color: rgbToCss({ ...fg!.rgb, a: 1 }) }}>
          <span className="text-lg font-bold">Sample text Aa</span>
        </div>
        <p className="text-3xl font-bold tabular-nums">{assessment.ratio}:1</p>
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {([["AA normal text (≥4.5)", assessment.aaNormal], ["AA large text (≥3)", assessment.aaLarge],
           ["AAA normal text (≥7)", assessment.aaaNormal], ["AAA large text (≥4.5)", assessment.aaaLarge]] as const).map(([label, pass]) =>
          <div key={label} className="flex items-center justify-between gap-2">
            <dt>{label}</dt><dd className={"font-semibold " + (pass ? "text-green-600" : "text-red-500")}>{pass ? "Pass" : "Fail"}</dd>
          </div>)}
      </dl>
      <p className="text-xs text-[var(--desc)]">WCAG 2.x contrast ratios for opaque colors. Alpha channels are ignored for the ratio calculation; the preview composites transparency over white.</p>
    </div>}
  </div>;
}

export function CssGradientGenerator() {
  const [kind, setKind] = useState<"linear" | "radial">("linear");
  const [angle, setAngle] = useState("90");
  const [stops, setStops] = useState<GradientStop[]>([
    { color: "#bc5636", position: 0 }, { color: "#f59e0b", position: 100 },
  ]);
  const [error, setError] = useState("");
  const css = useMemo(() => {
    try { setError(""); return gradientCss(kind, Number(angle), stops); }
    catch (e) { setError(e instanceof Error ? e.message : "Invalid gradient."); return ""; }
  }, [kind, angle, stops]);
  const update = (i: number, patch: Partial<GradientStop>) => setStops((p) => p.map((s, j) => j === i ? { ...s, ...patch } : s));
  const angleValue = Number(angle);
  const stopIssues = stops.flatMap((stop, index) => {
    const issues: string[] = [];
    const safe = parseColorSafe(stop.color);
    if (safe?.error) issues.push(`Stop ${index + 1} color: ${safe.error}`);
    if (!Number.isFinite(stop.position) || stop.position < 0 || stop.position > 100) issues.push(`Stop ${index + 1} position must be between 0 and 100.`);
    return issues;
  });
  const inputError = !Number.isFinite(angleValue) || angleValue < 0 || angleValue > 360
    ? "Angle must be a number between 0 and 360 degrees."
    : stopIssues[0] ?? "";
  return <div className="grid gap-4">
    <div className="card grid gap-4 p-4 sm:p-6">
      <InputGuidance>Build a linear or radial gradient with up to 8 stops. Each stop needs a valid CSS color and a position from 0 to 100. For linear gradients, the angle defaults to 90deg; radial gradients use the default shape. Alpha is preserved; the preview composites transparency over white.</InputGuidance>
      <div className="grid gap-3 sm:grid-cols-3">
        <Select label="Type" value={kind} choices={["linear", "radial"]} change={(v) => setKind(v as "linear" | "radial")} />
        {kind === "linear" && <Field label="Angle (deg)"><input className="input w-full" type="number" min="0" max="360" value={angle} onChange={(e) => setAngle(e.target.value)} /></Field>}
        <Field label="Stops"><span className="text-xs font-normal text-[var(--desc)]">{stops.length}/8</span></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {stops.map((stop, i) => <div key={i} className="grid grid-cols-[auto_1fr_5rem] items-center gap-2">
          <input type="color" className="h-9 w-9 cursor-pointer rounded-lg border border-[var(--border)] bg-transparent" value={/^#[0-9a-f]{6}$/i.test(stop.color) ? stop.color : "#000000"}
            onChange={(e) => update(i, { color: e.target.value })} aria-label={"Stop " + (i + 1) + " color"} />
          <input className="input w-full font-mono" value={stop.color} onChange={(e) => update(i, { color: e.target.value })} aria-label={"Stop " + (i + 1) + " color value"} />
          <input className="input w-full" type="number" min="0" max="100" value={stop.position} onChange={(e) => update(i, { position: Number(e.target.value) })} aria-label={"Stop " + (i + 1) + " position"} />
          {stops.length > 2 && <button type="button" className="btn btn-soft col-span-3 justify-self-start px-2 py-1 text-xs" onClick={() => setStops((p) => p.filter((_, j) => j !== i))}>Remove stop {i + 1}</button>}
        </div>)}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-soft px-3 py-1.5 text-sm" disabled={stops.length >= 8} onClick={() => setStops((p) => [...p, { color: "#3b82f6", position: Math.round(p[p.length - 1]?.position ?? 0) }])}>Add stop</button>
      </div>
    </div>
    {inputError || error ? <Alert tone="error" title="Invalid gradient">{inputError || error}</Alert> : null}
    {stops.length >= 8 && <DisabledHint>You reached the 8-stop limit. Remove a stop to add another.</DisabledHint>}
    {css && <div className="grid gap-3">
      <div className="h-32 w-full rounded-xl border border-[var(--border)]" style={{ background: css.replace("background: ", "").replace(/;$/, "") }} />
      <Output value={css} filename="gradient.css" />
    </div>}
  </div>;
}

export function CssBoxShadowGenerator() {
  const [layers, setLayers] = useState<ShadowLayer[]>([{ x: 0, y: 4, blur: 12, spread: 0, color: "rgba(0,0,0,0.25)", inset: false }]);
  const [error, setError] = useState("");
  const css = useMemo(() => {
    try { setError(""); return boxShadowCss(layers); }
    catch (e) { setError(e instanceof Error ? e.message : "Invalid shadow."); return ""; }
  }, [layers]);
  const update = (i: number, patch: Partial<ShadowLayer>) => setLayers((p) => p.map((l, j) => j === i ? { ...l, ...patch } : l));
  const shadowValue = css ? css.replace("box-shadow: ", "").replace(/;$/, "") : "none";
  return <div className="grid gap-4">
    <div className="card grid gap-4 p-4 sm:p-6">
      {layers.map((layer, i) => <fieldset key={i} className="grid gap-3 rounded-xl border border-[var(--border)] p-3 sm:grid-cols-3">
        <legend className="px-1 text-xs font-semibold text-[var(--desc)]">Layer {i + 1}</legend>
        {([["X offset", "x", -200, 200], ["Y offset", "y", -200, 200], ["Blur", "blur", 0, 100], ["Spread", "spread", -100, 100]] as const).map(([label, key, min, max]) =>
          <Field key={key} label={label + " (px)"}><input className="input w-full" type="number" min={min} max={max} value={layer[key]} onChange={(e) => update(i, { [key]: Number(e.target.value) })} /></Field>)}
        <Field label="Color"><input className="input w-full font-mono" value={layer.color} onChange={(e) => update(i, { color: e.target.value })} placeholder="rgba(0,0,0,0.3)" /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={layer.inset} onChange={(e) => update(i, { inset: e.target.checked })} /> Inset</label>
        {layers.length > 1 && <button type="button" className="btn btn-soft justify-self-start px-2 py-1 text-xs" onClick={() => setLayers((p) => p.filter((_, j) => j !== i))}>Remove layer</button>}
      </fieldset>)}
      <button type="button" className="btn btn-soft justify-self-start px-4 py-2 text-sm" disabled={layers.length >= 8}
        onClick={() => setLayers((p) => [...p, { x: 0, y: 4, blur: 12, spread: 0, color: "rgba(0,0,0,0.25)", inset: false }])}>Add layer</button>
    </div>
    {error && <p role="alert" className="text-sm font-semibold">{error}</p>}
    {css && <div className="grid gap-3">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-8">
        <div className="mx-auto h-24 w-24 rounded-xl bg-[var(--primary)]" style={{ boxShadow: shadowValue }} />
      </div>
      <Output value={css} filename="box-shadow.css" />
    </div>}
  </div>;
}

export function CssBorderRadiusGenerator() {
  const [corners, setCorners] = useState<RadiusCorner[]>([
    { horizontal: 12, vertical: 12 }, { horizontal: 12, vertical: 12 },
    { horizontal: 12, vertical: 12 }, { horizontal: 12, vertical: 12 },
  ]);
  const [uniform, setUniform] = useState(true);
  const css = useMemo(() => {
    try { return borderRadiusCss(corners); } catch { return ""; }
  }, [corners]);
  const names = ["Top left", "Top right", "Bottom right", "Bottom left"];
  const setCorner = (i: number, patch: Partial<RadiusCorner>) => setCorners((p) =>
    p.map((c, j) => (j === i || uniform) ? { ...c, ...patch } : c));
  return <div className="grid gap-4">
    <div className="card grid gap-4 p-4 sm:p-6">
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={uniform} onChange={(e) => setUniform(e.target.checked)} /> Uniform corners</label>
      <div className="grid gap-3 sm:grid-cols-2">
        {corners.map((corner, i) => <fieldset key={i} className="grid gap-2 rounded-xl border border-[var(--border)] p-3" disabled={uniform && i > 0}>
          <legend className="px-1 text-xs font-semibold text-[var(--desc)]">{names[i]}</legend>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Horizontal (px)"><input className="input w-full" type="number" min="0" max="200" value={corner.horizontal}
              onChange={(e) => setCorner(i, { horizontal: Number(e.target.value) })} /></Field>
            <Field label="Vertical (px)"><input className="input w-full" type="number" min="0" max="200" value={corner.vertical}
              onChange={(e) => setCorner(i, { vertical: Number(e.target.value) })} /></Field>
          </div>
        </fieldset>)}
      </div>
    </div>
    {css && <div className="grid gap-3">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-10">
        <div className="mx-auto h-28 w-44 bg-[var(--primary)]" style={{ borderRadius: css.replace("border-radius: ", "").replace(/;$/, "") }} />
      </div>
      <Output value={css} filename="border-radius.css" />
    </div>}
  </div>;
}

export function CssGlassmorphismGenerator() {
  const [background, setBackground] = useState("rgba(255, 255, 255, 0.12)");
  const [blur, setBlur] = useState("16");
  const [borderColor, setBorderColor] = useState("rgba(255, 255, 255, 0.35)");
  const [borderWidth, setBorderWidth] = useState("1");
  const [shadow, setShadow] = useState("rgba(0, 0, 0, 0.25)");
  const [saturation, setSaturation] = useState("180");
  const [noShadow, setNoShadow] = useState(false);
  const result = useMemo(() => {
    try {
      return glassmorphismCss({ background, blur: Number(blur), borderColor, borderWidth: Number(borderWidth), shadow: noShadow ? "none" : shadow, saturation: Number(saturation) });
    } catch { return null; }
  }, [background, blur, borderColor, borderWidth, shadow, noShadow, saturation]);
  return <div className="grid gap-4">
    <div className="card grid gap-3 p-4 sm:grid-cols-2 sm:p-6">
      <Field label="Background (use rgba())"><input className="input w-full font-mono" value={background} onChange={(e) => setBackground(e.target.value)} /></Field>
      <Field label="Backdrop blur (px)"><input className="input w-full" type="number" min="0" max="100" value={blur} onChange={(e) => setBlur(e.target.value)} /></Field>
      <Field label="Border color"><input className="input w-full font-mono" value={borderColor} onChange={(e) => setBorderColor(e.target.value)} /></Field>
      <Field label="Border width (px)"><input className="input w-full" type="number" min="0" max="20" value={borderWidth} onChange={(e) => setBorderWidth(e.target.value)} /></Field>
      <Field label="Shadow color"><input className="input w-full font-mono" value={shadow} onChange={(e) => setShadow(e.target.value)} disabled={noShadow} /></Field>
      <Field label="Saturation (%)"><input className="input w-full" type="number" min="0" max="300" value={saturation} onChange={(e) => setSaturation(e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={noShadow} onChange={(e) => setNoShadow(e.target.checked)} /> No shadow</label>
    </div>
    {result && <div className="grid gap-3">
      <div className="relative h-40 overflow-hidden rounded-2xl" style={{ background: "linear-gradient(135deg, #bc5636, #7c3aed, #0ea5e9)" }}>
        <div className="absolute inset-6 rounded-2xl p-4 text-white"
          style={{
            background, border: borderWidth + "px solid " + borderColor,
            backdropFilter: "blur(" + blur + "px) saturate(" + saturation + "%)",
            WebkitBackdropFilter: "blur(" + blur + "px) saturate(" + saturation + "%)",
            boxShadow: noShadow ? undefined : "0 8px 32px " + shadow,
          }}>
          <p className="text-sm font-semibold">Glass panel preview</p>
        </div>
      </div>
      <Output value={result.css} filename="glassmorphism.css" />
      <ul className="grid gap-1 text-xs text-[var(--desc)]">{result.notes.map((note) => <li key={note}>• {note}</li>)}</ul>
    </div>}
  </div>;
}
