"use client";

import { useMemo, useState } from "react";
import {
  ANIMATION_PRESETS, animationCss, TIMING_FUNCTIONS, textShadowCss, transformCss,
  type AnimationConfig, type TextShadowLayer, type TransformConfig,
} from "@/lib/color-500";
import { Copy, Field, Output, Select } from "./expansion-shared";

const sampleText = "ToolQube";

export function CssTextShadowGenerator() {
  const [layers, setLayers] = useState<TextShadowLayer[]>([
    { offsetX: 2, offsetY: 2, blur: 4, color: "#000000" },
  ]);
  const [opacity, setOpacity] = useState("0.5");
  const [textColor, setTextColor] = useState("#bc5636");
  const [fontSize, setFontSize] = useState("48");
  const css = useMemo(() => {
    try { return textShadowCss(layers.map((l) => ({ ...l, color: /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : "#000000" })), Number(opacity)); }
    catch { return ""; }
  }, [layers, opacity]);
  const shadowStyle = useMemo(() => {
    const decl = css.replace(/^text-shadow:\s*/, "").replace(/;$/, "");
    return { textShadow: decl || "none" };
  }, [css]);
  const update = (i: number, patch: Partial<TextShadowLayer>) =>
    setLayers((p) => p.map((l, j) => (j === i ? { ...l, ...patch } : l)));

  return <div className="grid gap-4">
    <div className="card grid gap-4 p-4 sm:p-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Text color"><input className="input w-full" type="color" value={textColor} onChange={(e) => setTextColor(e.target.value)} /></Field>
        <Field label="Font size (px)"><input className="input w-full" type="number" min="12" max="200" value={fontSize} onChange={(e) => setFontSize(e.target.value)} /></Field>
        <Field label="Opacity (all layers)"><input className="input w-full" type="number" min="0" max="1" step="0.05" value={opacity} onChange={(e) => setOpacity(e.target.value)} /></Field>
        <Field label="Layers"><span className="text-xs font-normal text-[var(--desc)]">{layers.length}/8</span></Field>
      </div>
      <div className="grid gap-3">
        {layers.map((layer, i) => <div key={i} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
          <input className="input w-full" type="number" value={layer.offsetX} onChange={(e) => update(i, { offsetX: Number(e.target.value) })} aria-label={`Layer ${i + 1} X offset`} title="X offset" />
          <input className="input w-full" type="number" value={layer.offsetY} onChange={(e) => update(i, { offsetY: Number(e.target.value) })} aria-label={`Layer ${i + 1} Y offset`} title="Y offset" />
          <input className="input w-full" type="number" min="0" value={layer.blur} onChange={(e) => update(i, { blur: Number(e.target.value) })} aria-label={`Layer ${i + 1} blur`} title="Blur" />
          <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
            <input type="color" className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border border-[var(--border)] bg-transparent" value={/^#[0-9a-f]{6}$/i.test(layer.color) ? layer.color : "#000000"}
              onChange={(e) => update(i, { color: e.target.value })} aria-label={`Layer ${i + 1} color`} />
            <input className="input w-full font-mono" value={layer.color} onChange={(e) => update(i, { color: e.target.value })} aria-label={`Layer ${i + 1} color value`} />
          </div>
          {layers.length > 1 && <button type="button" className="btn btn-soft px-2 py-1 text-xs" onClick={() => setLayers((p) => p.filter((_, j) => j !== i))}>Remove</button>}
        </div>)}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-soft px-4 py-2" disabled={layers.length >= 8}
          onClick={() => setLayers((p) => [...p, { offsetX: 4, offsetY: 4, blur: 8, color: "#000000" }])}>Add layer</button>
        <button type="button" className="btn btn-soft px-4 py-2" onClick={() => {
          setLayers([{ offsetX: 2, offsetY: 2, blur: 4, color: "#000000" }]);
          setOpacity("0.5");
          setTextColor("#bc5636");
          setFontSize("48");
        }}>Reset</button>
      </div>
    </div>
    <div className="card grid place-items-center overflow-hidden p-8" style={{ background: "var(--elevated)" }}>
      <span className="font-bold" style={{ fontSize: Number(fontSize) || 48, color: textColor, ...shadowStyle }}>{sampleText}</span>
    </div>
    {css && <div className="card grid gap-2 p-4">
      <Output value={css} />
      <Copy value={css} label="Copy CSS" />
    </div>}
  </div>;
}

const defaultTransform: TransformConfig = {
  translateX: 0, translateY: 0, rotate: 0, scaleX: 1, scaleY: 1, skewX: 0, skewY: 0, originX: 50, originY: 50,
};

export function CssTransformGenerator() {
  const [c, setC] = useState<TransformConfig>(defaultTransform);
  const set = (key: keyof TransformConfig) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setC((p) => ({ ...p, [key]: Number(e.target.value) }));
  const css = useMemo(() => transformCss(c), [c]);
  const preview = css.replace(/transform:/, "transform:").replace(/;\n/, "; ");

  return <div className="grid gap-4">
    <div className="card grid gap-3 p-4 sm:grid-cols-3 sm:p-6">
      <Field label="Translate X (px)"><input className="input w-full" type="number" value={c.translateX} onChange={set("translateX")} /></Field>
      <Field label="Translate Y (px)"><input className="input w-full" type="number" value={c.translateY} onChange={set("translateY")} /></Field>
      <Field label="Rotate (deg)"><input className="input w-full" type="number" value={c.rotate} onChange={set("rotate")} /></Field>
      <Field label="Scale X"><input className="input w-full" type="number" step="0.1" min="0" max="5" value={c.scaleX} onChange={set("scaleX")} /></Field>
      <Field label="Scale Y"><input className="input w-full" type="number" step="0.1" min="0" max="5" value={c.scaleY} onChange={set("scaleY")} /></Field>
      <Field label="Skew X (deg)"><input className="input w-full" type="number" min="-89" max="89" value={c.skewX} onChange={set("skewX")} /></Field>
      <Field label="Skew Y (deg)"><input className="input w-full" type="number" min="-89" max="89" value={c.skewY} onChange={set("skewY")} /></Field>
      <Field label="Origin X (%)"><input className="input w-full" type="number" min="0" max="100" value={c.originX} onChange={set("originX")} /></Field>
      <Field label="Origin Y (%)"><input className="input w-full" type="number" min="0" max="100" value={c.originY} onChange={set("originY")} /></Field>
      <div className="sm:col-span-3"><button type="button" className="btn btn-soft px-4 py-2" onClick={() => setC(defaultTransform)}>Reset</button></div>
    </div>
    <div className="card grid place-items-center overflow-hidden p-12">
      <div className="grid h-32 w-32 place-items-center rounded-xl bg-[var(--primary,#bc5636)] text-white font-bold shadow-lg"
        style={{ transform: css.match(/transform:\s*([^;]+)/)?.[1] ?? "none", transformOrigin: `${c.originX}% ${c.originY}%` }}>Box</div>
    </div>
    <div className="card grid gap-2 p-4">
      <Output value={preview} />
      <Copy value={preview} label="Copy CSS" />
    </div>
  </div>;
}

const defaultAnim: AnimationConfig = {
  name: "fade-in", duration: 1, delay: 0, timing: "ease", iterations: 1,
  direction: "normal", fill: "both", preset: "fade", keyframes: "",
};

export function CssAnimationGenerator() {
  const [c, setC] = useState<AnimationConfig>(defaultAnim);
  const [customKeyframes, setCustomKeyframes] = useState("");
  const [error, setError] = useState("");
  const out = useMemo(() => {
    try {
      setError("");
      return animationCss({ ...c, keyframes: customKeyframes });
    } catch (e) { setError(e instanceof Error ? e.message : "Invalid animation."); return null; }
  }, [c, customKeyframes]);

  const previewStyle = useMemo(() => {
    if (!out) return {};
    const anim = out.animation.replace("animation:", "animation:");
    return { animation: anim.replace(/^animation:\s*/, "") };
  }, [out]);

  const fullCss = out ? `${out.keyframes}\n\n.demo {\n  ${out.animation}\n}` : "";

  return <div className="grid gap-4">
    <div className="card grid gap-3 p-4 sm:grid-cols-3 sm:p-6">
      <Field label="Animation name"><input className="input w-full font-mono" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} /></Field>
      <Select label="Preset" value={c.preset} choices={["fade", "slide", "pulse", "bounce", "spin", "custom"]}
        change={(v) => setC({ ...c, preset: v as AnimationConfig["preset"] })} />
      <Field label="Duration (s)"><input className="input w-full" type="number" min="0.05" max="60" step="0.05" value={c.duration} onChange={(e) => setC({ ...c, duration: Number(e.target.value) })} /></Field>
      <Field label="Delay (s)"><input className="input w-full" type="number" min="-60" max="60" step="0.1" value={c.delay} onChange={(e) => setC({ ...c, delay: Number(e.target.value) })} /></Field>
      <Select label="Timing function" value={c.timing} choices={[...TIMING_FUNCTIONS]} change={(v) => setC({ ...c, timing: v })} />
      <Field label="Iterations"><input className="input w-full" type="number" min="1" max="1000" step="1" placeholder="infinite" value={c.iterations === "infinite" ? "" : c.iterations}
        onChange={(e) => setC({ ...c, iterations: e.target.value === "" ? "infinite" : Math.max(1, Math.floor(Number(e.target.value))) })} /></Field>
      <Select label="Direction" value={c.direction} choices={["normal", "reverse", "alternate", "alternate-reverse"]}
        change={(v) => setC({ ...c, direction: v as AnimationConfig["direction"] })} />
      <Select label="Fill mode" value={c.fill} choices={["none", "forwards", "backwards", "both"]}
        change={(v) => setC({ ...c, fill: v as AnimationConfig["fill"] })} />
      <Field label="Keyframes (custom preset only)">
        <textarea className="input w-full font-mono" rows={3} value={customKeyframes} onChange={(e) => setCustomKeyframes(e.target.value)}
          placeholder={"0% { opacity: 0; }\n100% { opacity: 1; }"} disabled={c.preset !== "custom"} />
      </Field>
      <div className="flex items-end"><button type="button" className="btn btn-soft px-4 py-2" onClick={() => { setC(defaultAnim); setCustomKeyframes(""); setError(""); }}>Reset</button></div>
    </div>
    {error && <p role="alert" className="text-sm font-semibold">{error}</p>}
    {out && <>
      <div className="card grid place-items-center overflow-hidden p-8" style={{ background: "var(--elevated)" }}>
        <span className="rounded-xl bg-[var(--primary,#bc5636)] px-6 py-3 font-bold text-white" style={previewStyle}>{sampleText}</span>
      </div>
      <div className="card grid gap-2 p-4">
        <Output value={fullCss} />
        <Copy value={fullCss} label="Copy CSS" />
      </div>
      <p className="text-xs text-[var(--desc)]">The live preview respects your system's reduced-motion setting in supporting browsers; the generated CSS does not.</p>
    </>}
  </div>;
}
