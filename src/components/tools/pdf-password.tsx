"use client";

import { InlineValidationMessage } from "./media-guidance";

import { useEffect, useRef, useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { PDF_ACCEPT } from "@/lib/utils";
import { Shell } from "./shell";

export function ProtectPdf() { return <PdfSecurity protect />; }
export function UnlockPdf() { return <PdfSecurity protect={false} />; }

function PdfSecurity({ protect }: { protect: boolean }) {
  const [file, setFile] = useState<File>();
  const [visible, show] = useState(false);
  const [error, setError] = useState("");
  const [pct, progress] = useState(0);
  const [result, finish] = useState<{blob: Blob; name: string; meta: string} | null>(null);
  const password = useRef<HTMLInputElement>(null);
  const confirm = useRef<HTMLInputElement>(null);
  const active = useRef<Worker | null>(null);
  const timer = useRef<number | undefined>(undefined);

  function stop() {
    clearTimeout(timer.current);
    active.current?.terminate();
    active.current = null;
  }

  function clearFields() {
    if (password.current) password.current.value = "";
    if (confirm.current) confirm.current.value = "";
    show(false);
  }

  function reset() {
    stop();
    clearFields();
    progress(0);
    setFile(undefined);
    setError("");
    finish(null);
  }

  useEffect(() => {
    window.addEventListener("pagehide", reset);
    return () => {
      window.removeEventListener("pagehide", reset);
      stop();
    };
  }, []);

  function run() {
    if (!file || active.current) return;
    const secret = password.current?.value ?? "";
    if (!secret || (protect && !secret.trim())) return setError("Enter a password.");
    if (secret.includes("\0") || new TextEncoder().encode(secret).length > 127)
      return setError("Use at most 127 UTF-8 bytes without null characters.");
    if (protect && confirm.current?.value !== secret) return setError("Passwords do not match.");
    clearFields();
    setError("");
    progress(15);
    const failed = () => {
      stop();
      progress(0);
      setError("Processing failed. Check WebAssembly support or try a smaller PDF.");
    };
    try {
      const worker = new Worker("/qpdf/security.mjs", { type: "module" });
      active.current = worker;
      timer.current = window.setTimeout(failed, 120000);
      worker.onerror = worker.onmessageerror = failed;
      worker.onmessage = ({data}) => {
        if (active.current !== worker) return;
        if (data.progress) return progress(data.progress);
        stop();
        progress(0);
        if (data.error) return setError(data.error);
        finish({
          blob: new Blob([data.output], {type:"application/pdf"}),
          name: file.name.replace(/\.pdf$/i, "") + (protect ? "-protected.pdf" : "-unlocked.pdf"),
          meta: protect ? "AES-256 encrypted PDF" : "Unencrypted PDF",
        });
        setFile(undefined);
      };
      worker.postMessage({file, password: secret, protect});
    } catch { failed(); }
  }

  return <Shell
    upload={!file && !result && <UploadZone accept={PDF_ACCEPT} multiple={false} autoSavePdf={false}
      title="Choose a PDF" onFiles={([selected]) => setFile(selected)} />}
    options={<div className="space-y-4 text-sm">
      <p>{protect ? "AES-256 requires a modern PDF reader. Use a unique passphrase of 16 or more characters. Lost passwords cannot be recovered here."
        : "Only unlock PDFs you are authorized to access. Enter the existing password. Certificate encryption is unsupported."}</p>
      <p>Processed locally. Rewriting a PDF can invalidate digital signatures.</p>
      {file && <>
        <div className="flex items-center justify-between gap-3"><span className="break-all">{file.name}</span>
          <button className="btn btn-secondary" onClick={reset}>Reset</button></div>
        <fieldset disabled={!!pct} className="space-y-3">
          {(protect ? ["Password", "Confirm password"] : ["Password"]).map((label,i) =>
            <label key={label} className="block font-medium">{label}
              <input className="mt-1 block w-full rounded-xl border border-current/30 bg-transparent p-3"
                type={visible ? "text" : "password"} ref={i ? confirm : password} autoComplete="off"
                autoCapitalize="none" spellCheck={false} required aria-describedby={error ? "pdf-password-error" : undefined} onChange={() => setError("")} />
            </label>)}
          <button className="btn btn-secondary" aria-pressed={visible} onClick={() => show(!visible)}>
            {visible ? "Hide password" : "Show password"}
          </button>
        </fieldset>
      </>}
      {error && <InlineValidationMessage id="pdf-password-error">{error}</InlineValidationMessage>}
    </div>}
    action={{ label: protect ? "Protect PDF" : "Unlock PDF", disabled: !file, busy: !!pct, onClick: run }}
    progress={pct ? {pct, msg: pct < 35 ? "Loading security engine…" : pct < 55 ? "Checking PDF…" : protect ? "Encrypting…" : "Decrypting…"} : null}
    result={result} previewResult={false} onReset={reset}
  />;
}
