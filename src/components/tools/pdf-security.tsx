"use client";

import { useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { Shell } from "./pdf-edit";
import { useProcessor, SectionLabel, type PdfFile } from "./shared";
import { PDF_ACCEPT, baseName, fmtSize } from "@/lib/utils";
import { encryptPdf, decryptPdf } from "@/lib/pdf-secure";
import { toast } from "@/lib/toast";

function usePdfFile() {
  const [file, setFile] = useState<PdfFile | null>(null);
  const addFile = async (fs: File[]) => {
    const f = fs.find((x) => x.type === "application/pdf" || /\.pdf$/i.test(x.name));
    if (!f) { toast("⚠ Please drop a PDF file."); return; }
    setFile({ id: 1, name: f.name, size: f.size, buf: await f.arrayBuffer() });
  };
  return { file, addFile };
}

/* ============================================================
   ENCRYPT PDF  (Standard Security Handler R=3, RC4-128)
   ============================================================ */
export function PdfEncryptTool() {
  const { file, addFile } = usePdfFile();
  const [userPw, setUserPw] = useState("");
  const [ownerPw, setOwnerPw] = useState("");
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      if (!userPw) throw new Error("Enter a user (open) password.");
      if (userPw.length < 4) throw new Error("Password must be at least 4 characters.");
      setP(15, "Reading document…");
      const bytes = await encryptPdf(new Uint8Array(file.buf), userPw, ownerPw || undefined);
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
      preview={file && <p className="text-sm">Document: <span className="font-semibold">{file.name}</span> · {fmtSize(file.size)}</p>}
      options={file && (
        <div className="card space-y-4 p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <SectionLabel>User password (required to open)</SectionLabel>
              <input type="password" className="input w-full" value={userPw} onChange={(e) => setUserPw(e.target.value)} placeholder="At least 4 characters" aria-label="User password" autoComplete="off" />
            </div>
            <div className="space-y-2">
              <SectionLabel>Owner password (optional — permissions)</SectionLabel>
              <input type="password" className="input w-full" value={ownerPw} onChange={(e) => setOwnerPw(e.target.value)} placeholder="Defaults to user password" aria-label="Owner password" autoComplete="off" />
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
  const { file, addFile } = usePdfFile();
  const [password, setPassword] = useState("");
  const { progress, result, setResult, busy, run, reset } = useProcessor();

  const process = () =>
    run(async (setP) => {
      if (!file) return;
      setP(15, "Reading encryption dictionary…");
      const bytes = await decryptPdf(new Uint8Array(file.buf), password);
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
      preview={file && <p className="text-sm">Document: <span className="font-semibold">{file.name}</span> · {fmtSize(file.size)}</p>}
      options={file && (
        <div className="card space-y-3 p-4">
          <div className="max-w-xs space-y-2">
            <SectionLabel>Password</SectionLabel>
            <input type="password" className="input w-full" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="User or owner password" aria-label="Password" autoComplete="off" />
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
