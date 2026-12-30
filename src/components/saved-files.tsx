"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, FileText, HardDrive, Trash2, FolderOpen } from "lucide-react";
import {
  listLocalFiles,
  getLocalFile,
  deleteLocalFile,
  clearLocalFiles,
  stageSavedFile,
  type StoredFileMeta,
} from "@/lib/local-files";
import { downloadBlob, fmtSize } from "@/lib/file-download";
import { toast } from "@/lib/toast";

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return iso;
  }
}

export function SavedFiles() {
  const [files, setFiles] = useState<StoredFileMeta[] | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setFiles(await listLocalFiles());
    } catch {
      setFiles([]);
    }
  }, []);

  useEffect(() => {
    refresh();
    // Refresh when the tab regains focus — another tab/tool may have changed the store.
    const onVis = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [refresh]);

  const openFile = async (id: number, name: string) => {
    try {
      stageSavedFile(id);
      toast(`📂 “${name}” staged — open any tool to use it.`);
    } catch {
      toast("⚠ Could not stage that file.");
    }
  };

  const download = async (id: number) => {
    const rec = await getLocalFile(id).catch(() => undefined);
    if (!rec) { toast("⚠ File no longer exists in local storage."); refresh(); return; }
    downloadBlob(new Blob([rec.buf], { type: rec.type || "application/octet-stream" }), rec.name);
  };

  const remove = async (id: number, name: string) => {
    try {
      await deleteLocalFile(id);
      setFiles((p) => p?.filter((f) => f.id !== id) ?? null);
      toast(`🗑 “${name}” deleted from this device.`);
    } catch {
      toast("⚠ Could not delete that file.");
    }
  };

  const clearAll = async () => {
    if (!files?.length) return;
    if (!window.confirm(`Delete all ${files.length} saved file(s) from this device? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await clearLocalFiles();
      setFiles([]);
      toast("🗑 All saved files cleared from this device.");
    } catch {
      toast("⚠ Could not clear saved files.");
    } finally {
      setBusy(false);
    }
  };

  if (files === null) return null; // still loading / storage unavailable

  return (
    <section className="mx-auto mt-16 max-w-6xl px-5" aria-label="Saved files">
      <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <HardDrive size={17} className="text-[var(--primary)]" />
            <h2 className="font-sans text-xl font-bold">Saved files</h2>
            {files.length > 0 && (
              <span className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-semibold text-[var(--muted)]">
                {files.length}
              </span>
            )}
          </div>
          {files.length > 0 && (
            <button
              className="btn btn-ghost px-3 py-1.5 text-xs"
              onClick={clearAll}
              disabled={busy}
            >
              <Trash2 size={13} /> Clear all
            </button>
          )}
        </div>

        {files.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            No saved files yet. PDFs you upload and processed results you save are kept
            privately on this device.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {files.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center gap-3 py-3">
                <FileText size={17} className="shrink-0 text-[var(--primary)]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{f.name}</p>
                  <p className="text-xs text-[var(--muted)]">
                    {fmtSize(f.size)} · saved {fmtDate(f.savedAt)}
                    {f.kind === "output" && " · processed result"}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    className="btn btn-soft px-3 py-1.5 text-xs"
                    onClick={() => f.id != null && openFile(f.id, f.name)}
                    aria-label={`Open ${f.name} in a tool`}
                  >
                    <FolderOpen size={13} /> Open
                  </button>
                  <button
                    className="btn btn-soft px-3 py-1.5 text-xs"
                    onClick={() => f.id != null && download(f.id)}
                    aria-label={`Download ${f.name}`}
                  >
                    <Download size={13} />
                  </button>
                  <button
                    className="grid h-8 w-8 place-items-center rounded-lg text-[var(--muted)] transition-colors hover:bg-[rgba(var(--primary-rgb),0.1)] hover:text-[var(--primary)]"
                    onClick={() => f.id != null && remove(f.id, f.name)}
                    aria-label={`Delete ${f.name}`}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <p className="mt-4 border-t border-[var(--line)] pt-3 text-xs leading-relaxed text-[var(--muted)]">
          🔒 Stored only on this device (IndexedDB) — never uploaded anywhere. Clearing
          your browser or app data will permanently remove these files.
        </p>
      </div>
    </section>
  );
}
