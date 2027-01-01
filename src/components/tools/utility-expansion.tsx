"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { generatePasswords, passwordGroups, type PasswordGroup } from "@/lib/secure-random";
import { Actions, Copy, Field, Select, ToolError, useObjectUrl, useOperation } from "./expansion-shared";
import { Alert, EmptyState, InputGuidance, NumberField, parseInteger, TextAreaField } from "./guidance";

export function PasswordGenerator() {
  const [length, setLength] = useState("20");
  const [count, setCount] = useState("1");
  const [groups, setGroups] = useState<PasswordGroup[]>(passwordGroups);
  const [exclude, setExclude] = useState(false);
  const operation = useOperation<ReturnType<typeof generatePasswords>>();
  const lengthResult = parseInteger(length, { label: "Password length", min: 8, max: 128 });
  const countResult = parseInteger(count, { label: "Number of passwords", min: 1, max: 20 });
  const groupsError = groups.length === 0 ? "Select at least one character set." : "";
  const error = lengthResult.error || countResult.error || groupsError;
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    if (error) { operation.reset(); return; }
    void operation.run(() => generatePasswords(Number(length), Number(count), groups, exclude));
  }} autoComplete="off">
    <InputGuidance>Generate cryptographically random passwords locally. Choose 8–128 characters and 1–20 passwords; select at least one character set. Exclude ambiguous characters when the password will be read by hand.</InputGuidance>
    <div className="grid gap-3 sm:grid-cols-2">
      <NumberField label="Password length" min={8} max={128} value={length} error={lengthResult.error} onChange={(event) => { operation.reset(); setLength(event.target.value); }} />
      <NumberField label="Number of passwords" min={1} max={20} value={count} error={countResult.error} onChange={(event) => { operation.reset(); setCount(event.target.value); }} />
    </div>
    <fieldset className="grid gap-2 sm:grid-cols-2">
      <legend className="mb-2 font-semibold">Character sets</legend>
      {passwordGroups.map((group) => <label className="flex min-h-8 items-center gap-2" key={group}>
        <input type="checkbox" checked={groups.includes(group)} onChange={(event) => {
          operation.reset();
          setGroups(event.target.checked ? [...groups, group] : groups.filter((item) => item !== group));
        }} /> {group}
      </label>)}
      <label className="flex min-h-8 items-center gap-2"><input type="checkbox" checked={exclude} onChange={(event) => { operation.reset(); setExclude(event.target.checked); }} /> Exclude ambiguous characters (0, O, 1, I, l)</label>
    </fieldset>
    {error && <Alert tone="error" title="Cannot generate passwords yet">{error}</Alert>}
    <Actions label="Generate passwords" busy={operation.busy} reset={() => { operation.reset(); setLength("20"); setCount("1"); setGroups(passwordGroups); setExclude(false); }} />
    <ToolError message={operation.error} />
    {operation.result && <div className="grid gap-3">
      <p className="text-sm">Estimated strength: {operation.result.entropy} bits of entropy per password.</p>
      {operation.result.passwords.map((password, index) => <div className="flex flex-wrap items-center gap-3 rounded-xl bg-[var(--elevated)] p-3" key={index}>
        <code className="min-w-0 flex-1 break-all" aria-label={"Password " + (index + 1)}>{password}</code>
        <Copy value={password} label={"Copy password " + (index + 1)} />
      </div>)}
    </div>}
  </form>;
}

const qrDefaults = { size: "512", dark: "#101827", light: "#ffffff", level: "M" };
function luminance(hex: string) {
  const rgb = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
export function QrGenerator() {
  const [content, setContent] = useState("");
  const [settings, setSettings] = useState(qrDefaults);
  const operation = useOperation<{ png: Blob; svg: Blob }>();
  const url = useObjectUrl(operation.result?.png ?? null);
  const change = (key: keyof typeof qrDefaults, value: string) => {
    operation.reset(); setSettings((previous) => ({ ...previous, [key]: value }));
  };
  const sizeResult = parseInteger(settings.size, { label: "QR size", min: 128, max: 2048 });
  const contentError = !content.trim() ? "Enter text or a URL to encode." : "";
  const sizeError = sizeResult.error || "";
  const contrastError = (luminance(settings.light) + 0.05) / (luminance(settings.dark) + 0.05) < 4.5
    ? "Choose a dark foreground and a light background with at least 4.5:1 contrast so the code stays scannable."
    : "";
  const error = contentError || sizeError || contrastError;
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    if (error) { operation.reset(); return; }
    void operation.run(async () => {
      if (new TextEncoder().encode(content).length > 2048) throw new Error("Enter text or a URL up to 2,048 UTF-8 bytes.");
      const width = Number(settings.size);
      if (!Number.isInteger(width) || width < 128 || width > 2048) throw new Error("Choose a size from 128 to 2,048 pixels.");
      if ((luminance(settings.light) + 0.05) / (luminance(settings.dark) + 0.05) < 4.5) {
        throw new Error("Choose a dark foreground and a light background with at least 4.5:1 contrast.");
      }
      const QR = await import("qrcode");
      const errorCorrectionLevel = settings.level as "L" | "M" | "Q" | "H";
      let matrix;
      try { matrix = QR.create(content, { errorCorrectionLevel }); }
      catch { throw new Error("The content is too long for this error correction level."); }
      if (width < 3 * (matrix.modules.size + 8)) throw new Error("Increase the output size to keep this QR code readable.");
      const options = { width, margin: 4, errorCorrectionLevel, color: { dark: settings.dark, light: settings.light } };
      const canvas = await QR.toCanvas(content, options);
      const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("PNG encoding failed."))));
      const svg = new Blob([await QR.toString(content, { ...options, type: "svg" })], { type: "image/svg+xml" });
      return { png, svg };
    });
  }}>
    <InputGuidance>Enter the text, URL or WiFi payload to encode. QR codes are generated locally in your browser; nothing is uploaded. Use a quiet zone (the default margin) and a high contrast foreground/background for reliable scanning.</InputGuidance>
    <TextAreaField label="Text or URL" value={content} onChange={(event) => { operation.reset(); setContent(event.target.value); }} rows={5} maxLength={2048} error={contentError} example="https://example.com or a payload such as WiFi:T:WPA;S:MyNetwork;P:secret;;" />
    <div className="grid gap-3 sm:grid-cols-2">
      <NumberField label="Size (pixels)" min={128} max={2048} value={settings.size} error={sizeError} onChange={(event) => change("size", event.target.value)} />
      <Select label="Error correction" value={settings.level} choices={["L", "M", "Q", "H"]} change={(value) => change("level", value)} />
      <Field label="Foreground"><input className="input w-full" type="color" value={settings.dark} onChange={(event) => change("dark", event.target.value)} /></Field>
      <Field label="Background"><input className="input w-full" type="color" value={settings.light} onChange={(event) => change("light", event.target.value)} /></Field>
    </div>
    {error && <Alert tone="error" title="Cannot generate this QR code yet">{error}</Alert>}
    <Actions label="Generate QR code" busy={operation.busy} reset={() => { operation.reset(); setContent(""); setSettings(qrDefaults); }} />
    <ToolError message={operation.error} />
    {url && <img src={url} alt="Generated QR code" className="h-auto w-full max-w-xs rounded-xl" />}
    {operation.result && <>
      <ResultCard blob={operation.result.png} filename="qr-code.png" />
      <ResultCard blob={operation.result.svg} filename="qr-code.svg" />
    </>}
  </form>;
}