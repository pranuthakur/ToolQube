"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { BARCODE_FORMATS, barcodePng, barcodeSvg, decodeQr, estimatePasswordStrength, PASSWORD_LIMIT, secureRandomBatch, type BarcodeFormat } from "@/lib/utility-450";
import { Copy, Field, Select, ToolError, useObjectUrl, useOperation } from "./expansion-shared";

export function PasswordStrengthChecker() {
  const [password, setPassword] = useState("");
  const result = (() => {
    if (!password) return null;
    try { return estimatePasswordStrength(password); } catch { return null; }
  })();
  return <div className="card grid gap-4 p-4 sm:p-6">
    <Field label="Password (analyzed locally, never stored or sent anywhere)">
      <input className="input w-full" type="password" autoComplete="off" maxLength={PASSWORD_LIMIT} value={password}
        onChange={(e) => setPassword(e.target.value)} placeholder="Type a password to check" />
    </Field>
    {password.length > PASSWORD_LIMIT && <p role="alert" className="text-sm font-semibold">Limited to {PASSWORD_LIMIT} characters.</p>}
    {result && <div className="grid gap-3">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-2 flex-1 rounded-full" style={{ background: i <= result.score ? "var(--primary)" : "var(--border)" }} />)}
        </div>
        <span className="text-sm font-semibold">{result.label}</span>
      </div>
      <p className="text-sm tabular-nums text-[var(--desc)]">Estimated entropy: {result.entropy} bits</p>
      <ul className="grid gap-1 text-sm">{result.feedback.map((tip) => <li key={tip} className="flex gap-2"><span aria-hidden="true">•</span>{tip}</li>)}</ul>
    </div>}
  </div>;
}

export function RandomNumberGenerator() {
  const [min, setMin] = useState("1");
  const [max, setMax] = useState("100");
  const [count, setCount] = useState("1");
  const [unique, setUnique] = useState(false);
  const [numbers, setNumbers] = useState<number[] | null>(null);
  const [error, setError] = useState("");
  function generate() {
    try { setNumbers(secureRandomBatch(Number(min), Number(max), Number(count), unique)); setError(""); }
    catch (e) { setNumbers(null); setError(e instanceof Error ? e.message : "Invalid range."); }
  }
  return <div className="grid gap-4">
    <div className="card grid gap-3 p-4 sm:grid-cols-2 sm:p-6">
      <Field label="Minimum"><input className="input w-full" type="number" step="1" value={min} onChange={(e) => setMin(e.target.value)} /></Field>
      <Field label="Maximum"><input className="input w-full" type="number" step="1" value={max} onChange={(e) => setMax(e.target.value)} /></Field>
      <Field label="Count (1–10,000)"><input className="input w-full" type="number" min="1" max="10000" step="1" value={count} onChange={(e) => setCount(e.target.value)} /></Field>
      <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={unique} onChange={(e) => setUnique(e.target.checked)} /> Unique values only</label>
      <div className="sm:col-span-2 flex flex-wrap gap-2">
        <button className="btn btn-primary px-5 py-2.5" onClick={generate}>Generate</button>
        {numbers && numbers.length <= 500 && <Copy value={numbers.join("\n")} label="Copy list" />}
      </div>
    </div>
    {error && <p role="alert" className="text-sm font-semibold">{error}</p>}
    {numbers && <div className="card max-h-80 overflow-auto p-4">
      <p className="mb-2 text-sm text-[var(--desc)]">{numbers.length} number{numbers.length === 1 ? "" : "s"} generated with rejection sampling (no modulo bias).</p>
      <div className="flex flex-wrap gap-2">{numbers.slice(0, 500).map((n, i) =>
        <span key={i} className="rounded-lg bg-[var(--elevated)] px-3 py-1 font-semibold tabular-nums">{n}</span>)}</div>
      {numbers.length > 500 && <p className="mt-2 text-xs text-[var(--desc)]">Showing first 500 of {numbers.length}.</p>}
    </div>}
  </div>;
}

export function BarcodeGenerator() {
  const [format, setFormat] = useState<BarcodeFormat>("CODE128");
  const [value, setValue] = useState("HELLO-123");
  const [width, setWidth] = useState("2");
  const [height, setHeight] = useState("90");
  const [showValue, setShowValue] = useState(true);
  const svg = useOperation<string>();
  const png = useOperation<Blob>();
  const svgBlob = useMemo(() => svg.result ? new Blob([svg.result], { type: "image/svg+xml" }) : null, [svg.result]);
  const svgUrl = useObjectUrl(svgBlob);
  const pngUrl = useObjectUrl(png.result);
  const [error, setError] = useState("");

  async function generate() {
    setError("");
    try {
      const opts = { width: Number(width), height: Number(height), displayValue: showValue };
      if (!Number.isFinite(opts.width) || opts.width < 1 || opts.width > 6 || !Number.isFinite(opts.height) || opts.height < 20 || opts.height > 300) {
        throw new Error("Bar width must be 1–6 and height 20–300.");
      }
      await Promise.all([
        svg.run(() => barcodeSvg(format, value, opts)),
        png.run(() => barcodePng(format, value, opts)),
      ]);
    } catch (e) { setError(e instanceof Error ? e.message : "Barcode generation failed."); }
  }

  return <div className="grid gap-4">
    <div className="card grid gap-3 p-4 sm:grid-cols-2 sm:p-6">
      <Select label="Format" value={format} choices={[...BARCODE_FORMATS]} change={(v) => { svg.reset(); png.reset(); setFormat(v as BarcodeFormat); }} />
      <Field label="Content"><input className="input w-full font-mono" maxLength={80} value={value} onChange={(e) => { svg.reset(); png.reset(); setValue(e.target.value); }} /></Field>
      <Field label="Bar width (px)"><input className="input w-full" type="number" min="1" max="6" step="0.5" value={width} onChange={(e) => setWidth(e.target.value)} /></Field>
      <Field label="Height (px)"><input className="input w-full" type="number" min="20" max="300" step="1" value={height} onChange={(e) => setHeight(e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={showValue} onChange={(e) => { svg.reset(); png.reset(); setShowValue(e.target.checked); }} /> Show human-readable value</label>
      <div className="sm:col-span-2"><button className="btn btn-primary px-5 py-2.5" disabled={svg.busy || png.busy} onClick={generate}>{svg.busy ? "Generating…" : "Generate barcode"}</button></div>
    </div>
    <ToolError message={error || svg.error || png.error} />
    {svg.result && <div className="card grid gap-3 p-4">
      {svgUrl && <img src={svgUrl} alt={"Barcode " + format} className="w-full rounded-xl bg-white p-4" />}
      <div className="flex flex-wrap gap-2">
        {svgUrl && <a className="btn btn-soft px-4 py-2" href={svgUrl} download={"barcode-" + format.toLowerCase() + ".svg"}>Download SVG</a>}
        {pngUrl && png.result && <ResultCard blob={png.result} filename={"barcode-" + format.toLowerCase() + ".png"} preview={false} />}
      </div>
    </div>}
  </div>;
}

export function StopwatchTimer() {
  const [mode, setMode] = useState<"stopwatch" | "timer">("stopwatch");
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const [countdown, setCountdown] = useState(60);
  const [remaining, setRemaining] = useState<number | null>(null);
  const raf = useRef<number>(0);
  const startRef = useRef(0);
  const baseRef = useRef(0);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  useEffect(() => {
    if (!running) return;
    startRef.current = performance.now() - baseRef.current;
    const tick = () => {
      const now = performance.now() - startRef.current;
      if (mode === "stopwatch") { setElapsed(now); }
      else {
        const left = Math.max(0, countdown * 1000 - now);
        setRemaining(left / 1000);
        if (left <= 0) { setRunning(false); return; }
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [running, mode, countdown]);

  function toggle() {
    if (running) { baseRef.current = performance.now() - startRef.current; setRunning(false); return; }
    if (mode === "timer" && remaining === null) { setRemaining(countdown); baseRef.current = 0; }
    setRunning(true);
  }
  function reset() {
    cancelAnimationFrame(raf.current); setRunning(false); setElapsed(0); setLaps([]);
    setRemaining(mode === "timer" ? countdown : null); baseRef.current = 0;
  }
  function lap() { if (mode === "stopwatch" && running) setLaps((p) => [...p, performance.now() - startRef.current]); }

  const shown = mode === "stopwatch" ? elapsed : (remaining ?? countdown * 1000) / 1000;
  const text = mode === "stopwatch"
    ? [Math.floor(shown / 60000), Math.floor(shown / 1000) % 60, Math.floor(shown % 1000 / 10)].map((v) => String(v).padStart(2, "0")).join(":")
    : shown.toFixed(1);

  return <div className="card grid gap-4 p-4 sm:p-6">
    <div className="flex gap-2">
      {(["stopwatch", "timer"] as const).map((m) => <button key={m} type="button"
        className={"btn px-4 py-2 " + (mode === m ? "btn-primary" : "btn-soft")}
        onClick={() => { setMode(m); reset(); }}>{m === "stopwatch" ? "Stopwatch" : "Countdown"}</button>)}
    </div>
    {mode === "timer" && <Field label="Countdown duration (seconds)"><input className="input w-full max-w-40" type="number" min="1" max="86400" step="1" value={countdown}
      onChange={(e) => { setCountdown(Number(e.target.value) || 1); if (!running) setRemaining(null); }} /></Field>}
    <p className="text-center font-mono text-5xl font-bold tabular-nums" role="timer" aria-live="off">{text}</p>
    <div className="flex flex-wrap justify-center gap-2">
      <button type="button" className="btn btn-primary px-5 py-2.5" onClick={toggle}>{running ? "Pause" : "Start"}</button>
      <button type="button" className="btn btn-soft px-4 py-2" onClick={reset}>Reset</button>
      {mode === "stopwatch" && <button type="button" className="btn btn-soft px-4 py-2" onClick={lap} disabled={!running}>Lap</button>}
    </div>
    {laps.length > 0 && <ol className="mx-auto grid max-h-48 w-full max-w-sm gap-1 overflow-auto text-sm">
      {laps.map((lap, i) => <li key={i} className="flex justify-between rounded-lg bg-[var(--elevated)] px-3 py-1 tabular-nums">
        <span>Lap {i + 1}</span><span>{(lap / 1000).toFixed(2)} s</span></li>)}
    </ol>}
    <p className="text-center text-xs text-[var(--desc)]">Uses requestAnimationFrame timestamps to minimize drift. Countdown continues only while this page is open.</p>
  </div>;
}

const qrAccept = { "image/png": [".png"], "image/jpeg": [".jpg", ".jpeg"], "image/webp": [".webp"], "image/gif": [".gif"] };

export function QrCodeReader() {
  const [file, setFile] = useState<File | null>(null);
  const url = useObjectUrl(file);
  const op = useOperation<string>();
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);

  function load(next: File) { op.reset(); setFile(next); }
  async function decode() {
    if (!imgEl) return;
    void op.run(async () => {
      const text = await decodeQr(imgEl);
      if (text === null) throw new Error("No QR code found in this image.");
      return text;
    });
  }

  return <div className="grid gap-4">
    <UploadZone accept={qrAccept} autoSavePdf={false} multiple={false} onFiles={([next]) => load(next)} title="Drop a QR code image" subtitle="PNG, JPEG, WebP or GIF up to 16 megapixels. Decoded locally." />
    {url && <img ref={setImgEl} src={url} alt="QR code preview" className="max-h-80 w-full rounded-xl object-contain" onLoad={decode} />}
    <ToolError message={op.error} />
    {op.result !== null && op.result !== undefined && <div className="card grid gap-3 p-4">
      <p className="text-sm font-semibold">Decoded content:</p>
      <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-[var(--elevated)] p-4 text-sm">{op.result}</pre>
      <div><Copy value={op.result} label="Copy decoded text" /></div>
    </div>}
  </div>;
}
