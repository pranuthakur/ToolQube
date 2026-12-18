import { rgbToCss, parseColor } from "./color-450";

export interface TextShadowLayer {
  offsetX: number;
  offsetY: number;
  blur: number;
  color: string;
}

export function textShadowCss(layers: TextShadowLayer[], opacity: number): string {
  if (layers.length === 0) throw new Error("Add at least one shadow layer.");
  if (!Number.isFinite(opacity) || opacity < 0 || opacity > 1) throw new Error("Opacity must be 0–1.");
  const parts = layers.map((layer) => {
    const parsed = parseColor(layer.color);
    const alpha = parsed.rgb.a * opacity;
    const color = rgbToCss({ ...parsed.rgb, a: alpha });
    return `${layer.offsetX}px ${layer.offsetY}px ${layer.blur}px ${color}`;
  });
  return `text-shadow: ${parts.join(", ")};`;
}

export interface TransformConfig {
  translateX: number; translateY: number;
  rotate: number; scaleX: number; scaleY: number;
  skewX: number; skewY: number;
  originX: number; originY: number;
  unit?: "px";
}

export function transformCss(c: TransformConfig): string {
  const parts = [
    `translate(${c.translateX}px, ${c.translateY}px)`,
    `rotate(${c.rotate}deg)`,
    `scale(${c.scaleX}, ${c.scaleY})`,
    `skew(${c.skewX}deg, ${c.skewY}deg)`,
  ];
  return `transform: ${parts.join(" ")};\ntransform-origin: ${c.originX}% ${c.originY}%;`;
}

export interface AnimationConfig {
  name: string;
  duration: number;
  delay: number;
  timing: string;
  iterations: number | "infinite";
  direction: "normal" | "reverse" | "alternate" | "alternate-reverse";
  fill: "none" | "forwards" | "backwards" | "both";
  preset: "pulse" | "spin" | "bounce" | "fade" | "slide" | "custom";
  keyframes: string;
}

export const TIMING_FUNCTIONS = [
  "linear", "ease", "ease-in", "ease-out", "ease-in-out",
  "cubic-bezier(0.4, 0, 0.2, 1)", "steps(4, end)",
] as const;

export const ANIMATION_PRESETS: Record<Exclude<AnimationConfig["preset"], "custom">, string> = {
  pulse: `@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }`,
  spin: `@keyframes spin { to { transform: rotate(360deg); } }`,
  bounce: `@keyframes bounce { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-20px); } }`,
  fade: `@keyframes fade { from { opacity: 0; } to { opacity: 1; } }`,
  slide: `@keyframes slide { from { transform: translateX(-50px); opacity: 0; } to { transform: translateX(0); opacity: 1; } }`,
};

export const ANIMATION_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/;

export function animationCss(c: AnimationConfig): { keyframes: string; animation: string } {
  if (!ANIMATION_NAME_PATTERN.test(c.name)) throw new Error("Name must start with a letter or underscore and use letters, digits, - or _.");
  if (!Number.isFinite(c.duration) || c.duration < 0.05 || c.duration > 60) throw new Error("Duration must be 0.05–60 seconds.");
  if (!Number.isFinite(c.delay) || c.delay < -60 || c.delay > 60) throw new Error("Delay must be between -60 and 60 seconds.");
  const iterations = c.iterations === "infinite" ? "infinite" : String(Math.max(1, Math.floor(c.iterations)));
  const animation = `animation: ${c.name} ${c.duration}s ${c.delay}s ${c.timing} ${iterations} ${c.direction} ${c.fill};`;
  if (c.preset === "custom") {
    return { keyframes: `@keyframes ${c.name} {\n${c.keyframes.trim()}\n}`, animation };
  }
  const keyframes = ANIMATION_PRESETS[c.preset].replace(`@keyframes ${c.preset}`, `@keyframes ${c.name}`);
  return { keyframes, animation };
}
