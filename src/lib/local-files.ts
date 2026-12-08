"use client";

/**
 * Persistent local file storage backed by IndexedDB.
 *
 * Everything stays on the user's device — nothing here performs any network I/O.
 * Records store the original filename, size, MIME type, file lastModified,
 * a save timestamp, a kind tag ("upload" | "output") and the raw bytes.
 */

export interface StoredFile {
  id?: number;
  name: string;
  size: number;
  type: string;
  /** Original File.lastModified for uploads; null for generated outputs. */
  lastModified: number | null;
  /** ISO timestamp of when the record was saved. */
  savedAt: string;
  kind: "upload" | "output";
  buf: ArrayBuffer;
}

export type StoredFileMeta = Omit<StoredFile, "buf">;

const DB_NAME = "pdfnova-local";
const STORE = "files";
const PENDING_KEY = "pdfnova-pending-file";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open local storage"));
    req.onblocked = () => reject(new Error("Local storage is blocked by another tab"));
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("Local storage error"));
        t.oncomplete = () => db.close();
        t.onerror = () => { db.close(); reject(t.error ?? new Error("Local storage error")); };
        t.onabort = () => { db.close(); reject(t.error ?? new Error("Local storage aborted")); };
      })
  );
}

function friendlyError(e: unknown): Error {
  if (e instanceof DOMException) {
    if (e.name === "QuotaExceededError") {
      return new Error("Not enough local storage space. Delete some saved files and try again.");
    }
  }
  return e instanceof Error ? e : new Error("Could not save to local storage");
}

function isPdfFile(f: { name: string; type: string }): boolean {
  return f.type === "application/pdf" || /\.pdf$/i.test(f.name);
}

/**
 * Persist a File (PDFs only are auto-saved by the upload zone; this helper is
 * also used for processed outputs). De-duplicates on name+size+lastModified so
 * re-dropping the same file refreshes the entry instead of duplicating it.
 */
export async function saveLocalFile(input: {
  name: string;
  size: number;
  type: string;
  lastModified?: number | null;
  kind?: "upload" | "output";
  buf: ArrayBuffer;
}): Promise<StoredFileMeta> {
  const lastModified = input.lastModified ?? null;
  const record: StoredFile = {
    name: input.name,
    size: input.size,
    type: input.type || "application/octet-stream",
    lastModified,
    savedAt: new Date().toISOString(),
    kind: input.kind ?? "upload",
    buf: input.buf,
  };
  // Lookup + write happen inside ONE readwrite transaction. IndexedDB serializes
  // readwrite transactions on the same store, so a concurrent save of the same
  // file blocks until this transaction commits — its getAll then sees our record
  // and dedupes instead of inserting a duplicate.
  try {
    return await openDb().then(
      (db) =>
        new Promise<StoredFileMeta>((resolve, reject) => {
          const t = db.transaction(STORE, "readwrite");
          const store = t.objectStore(STORE);
          let settled = false;
          const done = (fn: () => void) => {
            if (!settled) { settled = true; fn(); }
          };
          const fail = (e: unknown) => done(() => { db.close(); reject(friendlyError(e)); });

          const getAll = store.getAll();
          getAll.onsuccess = () => {
            const dup = (getAll.result as StoredFile[]).find(
              (r) => r.name === record.name && r.size === record.size && r.lastModified === record.lastModified
            );
            if (dup?.id != null) {
              record.id = dup.id;
              const putReq = store.put(record);
              putReq.onsuccess = () => done(() => { db.close(); resolve({ ...record }); });
              putReq.onerror = () => fail(putReq.error);
            } else {
              const addReq = store.add(record);
              addReq.onsuccess = () => done(() => { db.close(); resolve({ ...record, id: addReq.result as number }); });
              addReq.onerror = () => fail(addReq.error);
            }
          };
          getAll.onerror = () => fail(getAll.error);
          t.oncomplete = () => db.close();
          t.onerror = () => fail(t.error);
          t.onabort = () => fail(t.error ?? new Error("Local storage aborted"));
        })
    );
  } catch (e) {
    throw friendlyError(e);
  }
}

/** Save a processed output Blob (PDF or archive) produced by a tool. */
export async function saveOutputBlob(blob: Blob, filename: string): Promise<StoredFileMeta> {
  return saveLocalFile({
    name: filename,
    size: blob.size,
    type: blob.type || "application/octet-stream",
    lastModified: null,
    kind: "output",
    buf: await blob.arrayBuffer(),
  });
}

/** Persist an uploaded File if it is a PDF. Returns true when saved. */
export async function autoSaveUpload(f: File): Promise<boolean> {
  if (!isPdfFile(f)) return false;
  await saveLocalFile({
    name: f.name,
    size: f.size,
    type: f.type || "application/pdf",
    lastModified: f.lastModified,
    kind: "upload",
    buf: await f.arrayBuffer(),
  });
  return true;
}

export async function listLocalFiles(): Promise<StoredFileMeta[]> {
  const all = await tx<StoredFile[]>("readonly", (s) => s.getAll());
  return all
    .map(({ buf: _buf, ...meta }) => meta)
    .sort((a, b) => (a.savedAt < b.savedAt ? 1 : -1));
}

export async function getLocalFile(id: number): Promise<StoredFile | undefined> {
  return tx<StoredFile | undefined>("readonly", (s) => s.get(id));
}

export async function deleteLocalFile(id: number): Promise<void> {
  await tx("readwrite", (s) => s.delete(id));
}

export async function clearLocalFiles(): Promise<void> {
  await tx("readwrite", (s) => s.clear());
}

/* ------------------------------------------------------------------ */
/* Pending-file handoff: "Open" on the Saved Files list stages a file  */
/* that the next mounted UploadZone loads automatically.               */
/* ------------------------------------------------------------------ */

export function stageSavedFile(id: number) {
  try {
    sessionStorage.setItem(PENDING_KEY, String(id));
  } catch {
    /* sessionStorage unavailable — staging simply won't survive navigation */
  }
}

export function storedFileToFile(rec: StoredFile): File {
  return new File([rec.buf], rec.name, {
    type: rec.type || "application/octet-stream",
    lastModified: rec.lastModified ?? Date.now(),
  });
}

/**
 * Returns the staged saved file WITHOUT clearing the pending slot.
 * UploadZone uses this to check the record's type against its own `accept`
 * before deciding to consume — a zone that doesn't accept the file must leave
 * the pending entry untouched for a matching zone (e.g. AddImagesTool mounts
 * both a PDF zone and an image zone).
 */
export async function peekPendingFile(): Promise<StoredFile | null> {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(PENDING_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  const id = Number(raw);
  if (!Number.isFinite(id)) return null;
  const rec = await getLocalFile(id).catch(() => undefined);
  return rec ?? null;
}

/** Clears the pending slot. Call only after a zone has accepted the file. */
export function clearPendingFile() {
  try {
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    /* ignore */
  }
}

/**
 * @deprecated Use peekPendingFile + clearPendingFile so callers can match the
 * staged file against their accepted types first. Retained for compatibility.
 */
export async function consumePendingFile(): Promise<File | null> {
  const rec = await peekPendingFile();
  if (!rec) return null;
  clearPendingFile();
  return storedFileToFile(rec);
}
