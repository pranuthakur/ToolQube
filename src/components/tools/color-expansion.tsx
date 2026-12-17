"use client";

import { useState } from "react";
import { ResultCard } from "@/components/result-card";
import { generatePalette, type Harmony } from "@/lib/color-palettes";
import { canvasBlob, createCanvas } from "@/lib/local-media";
import { Actions, Copy, Field, Select, ToolError, useOperation } from "./expansion-shared";

const harmonies: Harmony[] = ["Complementary", "Analogous", "Triadic", "Monochromatic"];
type Entry = ReturnType<typeof generatePalette>[number];
type Result = { palette: Entry[]; css: string; files: Array<{ name: string; blob: Blob }> };

export function PaletteGenerator() {
  const [color, setColor] = useState("#bc5636");
  const [harmony, setHarmony] = useState<Harmony>("Complementary");
  const operation = useOperation<Result>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(async () => {
      const palette = generatePalette(color, harmony);
      const css = ":root {\n" + palette.map((entry, index) => "  --palette-" + (index + 1) + ": " + entry.hex + ";").join("\n") + "\n}\n";
      const { canvas, context } = createCanvas(palette.length * 200, 240);
      context.font = "bold 21px sans-serif";
      palette.forEach((entry, index) => {
        context.fillStyle = entry.hex;
        context.fillRect(index * 200, 0, 200, 195);
        context.fillStyle = "#111827";
        context.fillRect(index * 200, 195, 200, 45);
        context.fillStyle = "#ffffff";
        context.fillText(entry.hex, index * 200 + 20, 225);
      });
      return { palette, css, files: [
        { name: "palette.json", blob: new Blob([JSON.stringify(palette, null, 2)], { type: "application/json" }) },
        { name: "palette.css", blob: new Blob([css], { type: "text/css" }) },
        { name: "palette.png", blob: await canvasBlob(canvas) },
      ] };
    });
  }}>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Base color"><input className="input w-full" type="color" value={color} onChange={(event) => { operation.reset(); setColor(event.target.value); }} /></Field>
      <Select label="Color harmony" choices={harmonies} value={harmony} change={(value) => { operation.reset(); setHarmony(value as Harmony); }} />
    </div>
    <Actions label="Generate palette" busy={operation.busy} reset={() => { operation.reset(); setColor("#bc5636"); setHarmony("Complementary"); }} />
    <ToolError message={operation.error} />
    {operation.result && <>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {operation.result.palette.map((entry, index) => <li className="grid min-w-0 gap-2 rounded-xl border border-[var(--line)] p-2 text-sm" key={index}>
          <div className="h-16 rounded-lg" style={{ backgroundColor: entry.hex }} aria-hidden />
          <strong>{entry.hex}</strong>
          <span>RGB {entry.rgb.join(", ")}</span>
          <span>HSL {entry.hsl[0]}°, {entry.hsl[1]}%, {entry.hsl[2]}%</span>
          <Copy value={entry.hex} label={"Copy " + entry.hex} />
        </li>)}
      </ul>
      <div><Copy value={operation.result.css} label="Copy palette as CSS" /></div>
      {operation.result.files.map((file) => <ResultCard key={file.name} filename={file.name} blob={file.blob} />)}
    </>}
  </form>;
}
