"use client";

import { GuidedInput, InputGuidance } from "./media-guidance";

import { useRef, useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { Shell } from "./shell";
import { useProcessor, SectionLabel, type PdfFile } from "./shared";
import { PDF_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { encryptPdf, decryptPdf } from "@/lib/pdf-secure";
import { toast } from "@/lib/toast";

function usePdfFile(clearOptions: () => void) {
  const processor = useProcessor();
  const selection = useRef(0);
  const reset = () => {
    selection.current++;
    processor.reset();
    clearOptions();
    setFile(null);
  };
  const [file, setFile] = useState<PdfFile | null>(null);
  const addFile = async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    reset();
    const id = selection.current;
    try {
      const buf = await f.arrayBuffer();
      if (selection.current === id) setFile({ id, name: f.name, size: f.size, buf });
    } catch {
      if (selection.current === id) toast("Could not read this PDF.");
    }
  };
  return { ...processor, file, addFile, reset, selection };
}

/* ============================================================
   ENCRYPT PDF  (Standard Security Handler R=3, RC4-128)
   ============================================================ */
export function PdfEncryptTool() {
  const [userPw, setUserPw] = useState("");
  const [ownerPw, setOwnerPw] = useState("");
  const { file, addFile, progress, result, setResult, busy, run, reset, selection } = usePdfFile(() => { setUserPw(""); setOwnerPw(""); });

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      if (!userPw) throw new Error("Enter a user (open) password.");
      if (userPw.length < 4) throw new Error("Password must be at least 4 characters.");
      setP(15, "Reading document…");
      const bytes = await encryptPdf(new Uint8Array(file.buf), userPw, ownerPw || undefined);
      if (file.id !== selection.current) return;
      setP(90, "Saving…");
      setResult({
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
        name: `${baseName(file.name)}_encrypted.pdf`,
        meta: `RC4-128 encrypted · R=3 · user password required to open`,
      });
      setP(100);
    });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop a PDF here" subtitle="Adds real password encryption — processed locally" />}
      preview={file && <p className="text-sm">Document: <span className="font-semibold">{file.name}</span> · {fmtSize(file.size)} {!result && <button type="button" className="btn btn-ghost" onClick={reset}>Start over</button>}</p>}
      options={file && (
        <div className="card space-y-4 p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <SectionLabel>User password (required to open)</SectionLabel>
              <GuidedInput error={userPw && userPw.length < 4 ? "Use at least four characters." : ""} type="password" disabled={busy} className="input w-full" value={userPw} onChange={(e) => { setResult(null); setUserPw(e.target.value); }} placeholder="At least 4 characters" aria-label="User password" autoComplete="off" />
              {!userPw && <InputGuidance>Enter at least four characters to encrypt this PDF.</InputGuidance>}
            </div>
            <div className="space-y-2">
              <SectionLabel>Owner password (optional — permissions)</SectionLabel>
              <input type="password" disabled={busy} className="input w-full" value={ownerPw} onChange={(e) => { setResult(null); setOwnerPw(e.target.value); }} placeholder="Defaults to user password" aria-label="Owner password" autoComplete="off" />
            </div>
          </div>
          <p className="text-xs text-[var(--muted)]">
            Uses the PDF Standard Security Handler (revision 3, RC4-128-bit) — compatible with Acrobat, browsers' built-in viewers and most tools.
            PDFs with compressed object streams (PDF 1.5+) can't be processed.
          </p>
        </div>
      )}
      action={{ label: "Encrypt PDF", disabled: !file || !userPw, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}

/* ============================================================
   DECRYPT PDF
   ============================================================ */
export function PdfDecryptTool() {
  const [password, setPassword] = useState("");
  const { file, addFile, progress, result, setResult, busy, run, reset, selection } = usePdfFile(() => setPassword(""));

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      setP(15, "Reading encryption dictionary…");
      const bytes = await decryptPdf(new Uint8Array(file.buf), password);
      if (file.id !== selection.current) return;
      setP(90, "Saving…");
      setResult({
        blob: new Blob([bytes as BlobPart], { type: "application/pdf" }),
        name: `${baseName(file.name)}_decrypted.pdf`,
        meta: "Decrypted — encryption removed",
      });
      setP(100);
    });

  return (
    <Shell
      upload={<UploadZone accept={PDF_ACCEPT} multiple={false} onFiles={addFile} title="Drop an encrypted PDF" subtitle="Removes password protection — processed locally" />}
      preview={file && <p className="text-sm">Document: <span className="font-semibold">{file.name}</span> · {fmtSize(file.size)} {!result && <button type="button" className="btn btn-ghost" onClick={reset}>Start over</button>}</p>}
      options={file && (
        <div className="card space-y-3 p-4">
          <div className="max-w-xs space-y-2">
            <SectionLabel>Password</SectionLabel>
            <input type="password" disabled={busy} className="input w-full" value={password} onChange={(e) => { setResult(null); setPassword(e.target.value); }} placeholder="User or owner password" aria-label="Password" autoComplete="off" />
          </div>
          <p className="text-xs text-[var(--muted)]">
            Supports Standard Security Handler revisions 2–4 (RC4 and AES-128). AES-256 PDFs (PDF 2.0) are not supported.
          </p>
        </div>
      )}
      action={{ label: "Decrypt PDF", disabled: !file, busy, onClick: process }}
      progress={progress} result={result} onReset={reset}
    />
  );
}
