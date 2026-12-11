"use client";

import { useState, useCallback } from "react";
import { Copy, Check, Download, Eraser } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn, fmtSize, baseName, downloadBlob } from "@/lib/utils";
import { UploadZone } from "@/components/upload-zone";
import { SectionLabel, useProcessor } from "./shared";
import { loadImageFile, revokeImg, type ImgFile } from "./image-utils";

const IMG_ACCEPT = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};

export function ImageToBase64Tool() {
  const [img, setImg] = useState<ImgFile | null>(null);
  const [dataUrl, setDataUrl] = useState("");
  const [mode, setMode] = useState<"base64" | "dataurl">("base64");
  const [copied, setCopied] = useState<string | false>(false);
  const { reset } = useProcessor();

  const pick = useCallback(async (files: File[]) => {
    const f = files.find((x) => /^image\/(jpe?g|png|webp)$/.test(x.type) || /\.(jpe?g|png|webp)$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a JPG, PNG or WebP image."); return; }
    const im = await loadImageFile(f);
    if (!im) { toast("⚠ That file couldn't be read as an image."); return; }
    revokeImg(img);
    // FileReader → data URL (base64) — fully local
    const url = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = () => rej(new Error("read failed"));
      r.readAsDataURL(f);
    }).catch(() => null);
    if (!url) { revokeImg(im); toast("⚠ Could not encode that image."); return; }
    setImg(im);
    setDataUrl(url);
    setCopied(false);
  }, [img]);

  const base64 = dataUrl.includes(",") ? dataUrl.slice(dataUrl.indexOf(",") + 1) : "";
  const output = mode === "base64" ? base64 : dataUrl;
  const mime = img?.type || (dataUrl.match(/^data:([^;,]+)/)?.[1] ?? "");

  const copyValue = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      toast("📋 Copied to clipboard.");
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("⚠ Clipboard isn't available in this browser.");
    }
  };

  const download = () => {
    const name = baseName(img?.name ?? "image");
    downloadBlob(
      new Blob([output], { type: "text/plain" }),
      `${name}.${mode === "base64" ? "b64.txt" : "dataurl.txt"}`
    );
    toast("⬇ Downloaded text file");
  };

  const clear = () => { revokeImg(img); setImg(null); setDataUrl(""); setCopied(false); reset(); };

  return (
    <div className="space-y-6">
      {!img ? (
        <UploadZone
          accept={IMG_ACCEPT}
          multiple={false}
          onFiles={(fs) => void pick(fs)}
          title="Drop an image here"
          subtitle="JPG, PNG or WebP — encoded locally in your browser"
        />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
            <div className="card space-y-3 p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={img.name} className="max-h-56 w-full rounded-lg object-contain" />
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between gap-2"><dt className="text-[var(--muted)]">File</dt><dd className="truncate font-medium">{img.name}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--muted)]">Size</dt><dd>{fmtSize(img.size)}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--muted)]">Dimensions</dt><dd>{img.w} × {img.h}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--muted)]">MIME</dt><dd className="font-mono">{mime}</dd></div>
                <div className="flex justify-between"><dt className="text-[var(--muted)]">Output</dt><dd>{output.length.toLocaleString()} chars</dd></div>
              </dl>
            </div>

            <div className="card space-y-3 p-5">
              <div className="flex flex-wrap items-center gap-3">
                <SectionLabel>Output</SectionLabel>
                <div className="flex gap-1.5">
                  {([["base64", "Base64"], ["dataurl", "Data URL"]] as const).map(([k, l]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setMode(k)}
                      className={cn("btn px-3.5 py-1.5 text-xs", mode === k ? "btn-primary" : "btn-soft")}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                <div className="ml-auto flex gap-2">
                  <button type="button" className="btn btn-soft px-4 py-2 text-xs" onClick={() => void copyValue(base64, "Base64")}>
                    {copied === "Base64" ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
                    {copied === "Base64" ? "Copied Base64" : "Copy Base64"}
                  </button>
                  <button type="button" className="btn btn-soft px-4 py-2 text-xs" onClick={() => void copyValue(dataUrl, "Data URL")}>
                    {copied === "Data URL" ? <Check size={14} className="mr-1 inline" /> : <Copy size={14} className="mr-1 inline" />}
                    {copied === "Data URL" ? "Copied Data URL" : "Copy Data URL"}
                  </button>
                  <button type="button" className="btn btn-primary px-4 py-2 text-xs" onClick={download}>
                    <Download size={14} className="mr-1 inline" /> Download .txt
                  </button>
                  <button type="button" className="btn btn-ghost px-4 py-2 text-xs" onClick={clear}>
                    <Eraser size={14} className="mr-1 inline" /> Clear
                  </button>
                </div>
              </div>
              <textarea
                readOnly
                className="input min-h-[280px] w-full resize-y font-mono text-xs leading-relaxed"
                value={output}
                aria-label="Encoded output"
                onFocus={(e) => e.target.select()}
              />
              <p className="text-xs text-[var(--muted)]">
                {mode === "base64"
                  ? "Raw Base64 string — decode with atob() or any Base64 decoder."
                  : "Full Data URL including the MIME prefix — paste directly into &lt;img src&gt; or CSS."}
                {img.size > 2_000_000 && " Large image — the encoded string will be several times the file size."}
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
