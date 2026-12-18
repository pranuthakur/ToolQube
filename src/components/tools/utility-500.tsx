"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { UploadZone } from "@/components/upload-zone";
import { ResultCard } from "@/components/result-card";
import { generateHash, HASH_LIMIT } from "@/lib/developer-formatting";
import {
  buildTeams, buildVCard, CHECKSUM_ALGORITHMS, CHECKSUM_FILE_LIMIT, pickNames, pickOption,
  parseEntries, verifyChecksum, wifiPayload, type ChecksumAlgorithm, type VCardInput, type WifiSecurity,
} from "@/lib/utility-500";
import { Copy, Field, Output, Select, ToolError, useObjectUrl, useOperation } from "./expansion-shared";

const MAX_NAMES = 500;

function useEntries() {
  const [text, setText] = useState("");
  const entries = useMemo(() => parseEntries(text), [text]);
  return { text, setText, entries };
}

export function RandomNamePicker() {
  const { text, setText, entries } = useEntries();
  const [count, setCount] = useState("1");
  const [withoutReplacement, setWithoutReplacement] = useState(true);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [history, setHistory] = useState<string[][]>([]);
  const [error, setError] = useState("");

  function pick() {
    try {
      const n = Math.max(1, Math.floor(Number(count)) || 1);
      const result = pickNames(entries, n, withoutReplacement);
      setPicked(result); setHistory((p) => [result, ...p].slice(0, 20)); setError("");
    } catch (e) { setPicked(null); setError(e instanceof Error ? e.message : "Pick failed."); }
  }

  return <div className="grid gap-4">
    <div className="card grid gap-3 p-4 sm:p-6">
      <Field label="Names (one per line or comma-separated)">
        <textarea className="input w-full font-mono" rows={6} maxLength={200000} value={text}
          onChange={(e) => { setText(e.target.value); setPicked(null); }} placeholder={"Alice\nBob\nCarol"} />
      </Field>
      <p className="text-xs text-[var(--desc)]">{entries.length} entr{entries.length === 1 ? "y" : "ies"} parsed (max {MAX_NAMES}). Selection uses crypto.getRandomValues with rejection sampling.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Pick count"><input className="input w-full" type="number" min="1" max={entries.length || 1} value={count} onChange={(e) => setCount(e.target.value)} /></Field>
        <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={withoutReplacement} onChange={(e) => setWithoutReplacement(e.target.checked)} /> Without replacement</label>
        <div className="flex items-end gap-2">
          <button className="btn btn-primary px-4 py-2" onClick={pick} disabled={entries.length === 0}>Pick</button>
          {(picked || history.length > 0) && <button className="btn btn-soft px-4 py-2" onClick={() => { setHistory([]); setPicked(null); }}>Reset history</button>}
        </div>
      </div>
    </div>
    <ToolError message={error} />
    {picked && <div className="card grid gap-3 p-4 sm:p-6">
      <p className="text-sm font-semibold text-[var(--desc)]">Selected:</p>
      <div className="flex flex-wrap gap-2">{picked.map((name, i) =>
        <span key={i} className="rounded-lg bg-[var(--elevated)] px-3 py-1.5 font-semibold">{name}</span>)}</div>
      <div className="flex flex-wrap gap-2">
        <Copy value={picked.join("\n")} label="Copy selected" />
        <button className="btn btn-soft px-4 py-2" onClick={pick}>Pick again</button>
      </div>
    </div>}
    {history.length > 1 && <details className="card p-4">
      <summary className="cursor-pointer text-sm font-semibold">Selection history ({history.length})</summary>
      <ul className="mt-2 grid gap-1 text-sm text-[var(--desc)]">{history.slice(1).map((batch, i) =>
        <li key={i}>Pick {history.length - i}: {batch.join(", ")}</li>)}</ul>
    </details>}
  </div>;
}

export function RandomTeamGenerator() {
  const { text, setText, entries } = useEntries();
  const [teamCount, setTeamCount] = useState("2");
  const [teamSize, setTeamSize] = useState("");
  const [teams, setTeams] = useState<{ teams: string[][]; counts: number[] } | null>(null);
  const [error, setError] = useState("");

  function generate() {
    try {
      const size = teamSize.trim() === "" ? undefined : Number(teamSize);
      setTeams(buildTeams(entries, Number(teamCount), size)); setError("");
    } catch (e) { setTeams(null); setError(e instanceof Error ? e.message : "Generation failed."); }
  }

  return <div className="grid gap-4">
    <div className="card grid gap-3 p-4 sm:p-6">
      <Field label="Participants (one per line or comma-separated)">
        <textarea className="input w-full font-mono" rows={7} maxLength={200000} value={text}
          onChange={(e) => { setText(e.target.value); setTeams(null); }} placeholder={"Alice\nBob\nCarol\nDave"} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Number of teams"><input className="input w-full" type="number" min="2" max="100" value={teamCount} onChange={(e) => setTeamCount(e.target.value)} /></Field>
        <Field label="Team size (optional)"><input className="input w-full" type="number" min="1" max={MAX_NAMES} value={teamSize} onChange={(e) => setTeamSize(e.target.value)} placeholder="Auto-balance" /></Field>
        <div className="flex items-end"><button className="btn btn-primary px-4 py-2" onClick={generate} disabled={entries.length === 0}>Generate teams</button></div>
      </div>
    </div>
    <ToolError message={error} />
    {teams && <div className="grid gap-3 sm:grid-cols-2">
      {teams.teams.map((team, i) => <div key={i} className="card p-4">
        <p className="mb-2 text-sm font-semibold">Team {i + 1} <span className="font-normal text-[var(--desc)]">({team.length})</span></p>
        <ul className="grid gap-1 text-sm">{team.map((name) => <li key={name + i} className="rounded-lg bg-[var(--elevated)] px-3 py-1">{name}</li>)}</ul>
      </div>)}
      {teams && <div className="sm:col-span-2 flex flex-wrap gap-2">
        <Copy value={teams.teams.map((t, i) => `Team ${i + 1}: ${t.join(", ")}`).join("\n")} label="Copy assignments" />
        <button className="btn btn-soft px-4 py-2" onClick={generate}>Shuffle again</button>
      </div>}
    </div>}
  </div>;
}

export function DecisionWheel() {
  const { text, setText, entries } = useEntries();
  const [options, setOptions] = useState<string[]>([]);
  const [removeSelected, setRemoveSelected] = useState(false);
  const [result, setResult] = useState<{ option: string; index: number } | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const reduceMotion = useRef(false);
  const [error, setError] = useState("");

  useEffect(() => {
    reduceMotion.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }, []);

  function load() {
    setOptions(entries); setResult(null); setRotation(0); setError("");
  }

  function spin() {
    if (spinning || options.length === 0) return;
    try {
      const pick = pickOption(options, removeSelected);
      setResult({ option: pick.option, index: pick.index });
      setOptions(pick.remaining);
      setError("");
      if (!reduceMotion.current) {
        setSpinning(true);
        const turns = 5 + Math.floor(Math.random() * 3);
        const target = rotation + turns * 360 + (360 - (pick.index / Math.max(options.length, 1)) * 360);
        setRotation(target);
        window.setTimeout(() => setSpinning(false), 1200);
      }
    } catch (e) { setResult(null); setError(e instanceof Error ? e.message : "Spin failed."); }
  }

  const wheelStyle = useMemo(() => {
    if (options.length === 0) return {};
    const colors = ["#bc5636", "#f59e0b", "#10b981", "#3b82f6", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316"];
    const stops: string[] = [];
    const step = 360 / options.length;
    options.forEach((_, i) => {
      const start = i * step, end = (i + 1) * step;
      stops.push(`${colors[i % colors.length]} ${start}deg ${end}deg`);
    });
    return { background: `conic-gradient(${stops.join(", ")})` };
  }, [options]);

  return <div className="grid gap-4">
    <div className="card grid gap-3 p-4 sm:p-6">
      <Field label="Options (one per line or comma-separated)">
        <textarea className="input w-full font-mono" rows={6} maxLength={200000} value={text}
          onChange={(e) => setText(e.target.value)} placeholder={"Pizza\nSushi\nTacos"} />
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn btn-primary px-4 py-2" onClick={load} disabled={entries.length === 0}>Load options</button>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={removeSelected} onChange={(e) => setRemoveSelected(e.target.checked)} /> Remove selected entries</label>
        <button className="btn btn-soft px-4 py-2" onClick={spin} disabled={options.length === 0 || spinning}>Spin</button>
      </div>
    </div>
    <ToolError message={error} />
    {options.length > 0 && <div className="card grid gap-4 p-4 sm:grid-cols-[auto_1fr] sm:items-center sm:p-6">
      <div className="relative mx-auto h-56 w-56 sm:h-64 sm:w-64" aria-hidden="true">
        <div className="absolute inset-0 rounded-full border-4 border-[var(--border)] transition-transform duration-[1200ms] ease-out"
          style={{ ...wheelStyle, transform: `rotate(${rotation}deg)` }} />
        <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 text-lg">▼</div>
        <div className="absolute inset-0 grid place-items-center">
          <div className="grid h-14 w-14 place-items-center rounded-full bg-[var(--surface)] text-sm font-bold shadow">{options.length}</div>
        </div>
      </div>
      <div className="grid gap-2">
        <p className="text-sm text-[var(--desc)]">{options.length} option{options.length === 1 ? "" : "s"} remaining</p>
        {result && <p className="text-2xl font-bold" role="status" aria-live="polite">Result: {result.option}</p>}
        <ol className="grid max-h-40 gap-1 overflow-auto text-sm">{options.map((o, i) =>
          <li key={i} className={"rounded-lg px-3 py-1 " + (result && i === result.index ? "bg-[var(--elevated)] font-semibold" : "bg-[var(--elevated)]/50")}>{o}</li>)}</ol>
        {removeSelected && options.length === 0 && <p className="text-sm font-semibold">All options selected — reload to reset.</p>}
      </div>
    </div>}
  </div>;
}

export function WifiQrGenerator() {
  const [ssid, setSsid] = useState("");
  const [password, setPassword] = useState("");
  const [security, setSecurity] = useState<WifiSecurity>("WPA");
  const [hidden, setHidden] = useState(false);
  const op = useOperation<{ png: Blob; svg: Blob }>();
  const payload = useMemo(() => {
    try { return wifiPayload(ssid, password, security, hidden); }
    catch { return ""; }
  }, [ssid, password, security, hidden]);
  const pngUrl = useObjectUrl(op.result?.png ?? null);

  return <div className="grid gap-4">
    <form className="card grid gap-3 p-4 sm:grid-cols-2 sm:p-6" onSubmit={(e) => {
      e.preventDefault();
      void op.run(async () => {
        if (!payload) throw new Error("Fill in the network details first.");
        const QR = await import("qrcode");
        const options = { width: 512, margin: 4, errorCorrectionLevel: "M" as const };
        const canvas = await QR.toCanvas(payload, options);
        const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error("PNG encoding failed."))));
        const svg = new Blob([await QR.toString(payload, { ...options, type: "svg" })], { type: "image/svg+xml" });
        return { png, svg };
      });
    }}>
      <Field label="Network name (SSID)"><input className="input w-full" autoComplete="off" value={ssid} onChange={(e) => { op.reset(); setSsid(e.target.value); }} /></Field>
      <Select label="Security" value={security} choices={["WPA", "WEP", "nopass"]} change={(v) => { op.reset(); setSecurity(v as WifiSecurity); }} />
      {security !== "nopass" && <Field label="Password"><input className="input w-full" type="password" autoComplete="new-password" value={password} onChange={(e) => { op.reset(); setPassword(e.target.value); }} /></Field>}
      <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={hidden} onChange={(e) => { op.reset(); setHidden(e.target.checked); }} /> Hidden network</label>
      <div className="flex items-end"><button className="btn btn-primary px-4 py-2" disabled={op.busy}>Generate QR</button></div>
    </form>
    <p className="text-xs text-[var(--desc)]">Credentials stay in this page only and are never persisted. The QR encodes the standard WIFI: payload.</p>
    <ToolError message={op.error} />
    {op.result && <div className="card grid gap-3 p-4">
      {pngUrl && <img src={pngUrl} alt="Wi-Fi QR code" className="mx-auto w-full max-w-xs rounded-xl bg-white p-3" />}
      <div className="flex flex-wrap gap-2">
        {op.result.png && <ResultCard blob={op.result.png} filename="wifi-qr.png" preview={false} />}
        {op.result.svg && <ResultCard blob={op.result.svg} filename="wifi-qr.svg" preview={false} />}
      </div>
    </div>}
  </div>;
}

export function VcardGenerator() {
  const empty: VCardInput = { firstName: "", lastName: "", organization: "", title: "", phone: "", email: "", website: "", street: "", city: "", region: "", postalCode: "", country: "", notes: "" };
  const [form, setForm] = useState<VCardInput>(empty);
  const [vcf, setVcf] = useState("");
  const [error, setError] = useState("");
  const set = (key: keyof VCardInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((p) => ({ ...p, [key]: e.target.value }));

  function generate() {
    try { setVcf(buildVCard(form)); setError(""); }
    catch (e) { setVcf(""); setError(e instanceof Error ? e.message : "Could not build vCard."); }
  }

  const preview = useMemo(() => {
    if (!vcf) return null;
    return vcf.split("\r\n").filter((l) => /^(FN|N|ORG|TITLE|TEL|EMAIL|URL|NOTE|ADR)/.test(l)).map((l) => l.replace(/^[A-Z;=,TYPE=WORK]+:/, ""));
  }, [vcf]);

  return <div className="grid gap-4">
    <div className="card grid gap-3 p-4 sm:grid-cols-2 sm:p-6">
      <Field label="First name"><input className="input w-full" autoComplete="off" value={form.firstName} onChange={set("firstName")} /></Field>
      <Field label="Last name"><input className="input w-full" autoComplete="off" value={form.lastName} onChange={set("lastName")} /></Field>
      <Field label="Organization"><input className="input w-full" autoComplete="off" value={form.organization} onChange={set("organization")} /></Field>
      <Field label="Job title"><input className="input w-full" autoComplete="off" value={form.title} onChange={set("title")} /></Field>
      <Field label="Phone"><input className="input w-full" autoComplete="off" value={form.phone} onChange={set("phone")} /></Field>
      <Field label="Email"><input className="input w-full" type="email" autoComplete="off" value={form.email} onChange={set("email")} /></Field>
      <Field label="Website"><input className="input w-full" value={form.website} onChange={set("website")} /></Field>
      <Field label="Street"><input className="input w-full" autoComplete="off" value={form.street} onChange={set("street")} /></Field>
      <Field label="City"><input className="input w-full" autoComplete="off" value={form.city} onChange={set("city")} /></Field>
      <Field label="Region / State"><input className="input w-full" autoComplete="off" value={form.region} onChange={set("region")} /></Field>
      <Field label="Postal code"><input className="input w-full" autoComplete="off" value={form.postalCode} onChange={set("postalCode")} /></Field>
      <Field label="Country"><input className="input w-full" autoComplete="off" value={form.country} onChange={set("country")} /></Field>
      <Field label="Notes"><textarea className="input w-full sm:col-span-2" rows={3} value={form.notes} onChange={set("notes")} /></Field>
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button className="btn btn-primary px-4 py-2" onClick={generate}>Generate vCard</button>
        <button className="btn btn-soft px-4 py-2" onClick={() => { setForm(empty); setVcf(""); setError(""); }}>Clear</button>
      </div>
    </div>
    <ToolError message={error} />
    {vcf && <div className="grid gap-4">
      {preview && <div className="card grid gap-1 p-4 text-sm">{preview.map((line, i) => <p key={i}>{line}</p>)}</div>}
      <Output value={vcf} />
      <div className="flex flex-wrap gap-2">
        <Copy value={vcf} label="Copy vCard" />
        <ResultCard blob={new Blob([vcf], { type: "text/vcard" })} filename="contact.vcf" preview={false} />
      </div>
    </div>}
  </div>;
}

export function FileChecksumVerifier() {
  const [file, setFile] = useState<File | null>(null);
  const [algorithm, setAlgorithm] = useState<ChecksumAlgorithm>("SHA-256");
  const [expected, setExpected] = useState("");
  const [result, setResult] = useState<{ actual: string; expected: string; match: boolean; size: number } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function verify() {
    if (!file) return;
    setBusy(true); setError(""); setResult(null);
    try {
      if (file.size > CHECKSUM_FILE_LIMIT) throw new Error(`File exceeds the ${Math.floor(CHECKSUM_FILE_LIMIT / 1048576)} MiB verification limit.`);
      const actual = await generateHash(algorithm, await file.arrayBuffer());
      const checked = verifyChecksum(actual, expected);
      setResult({ actual, expected: checked.normalizedExpected, match: checked.match, size: file.size });
    } catch (e) { setResult(null); setError(e instanceof Error ? e.message : "Verification failed."); }
    finally { setBusy(false); }
  }

  return <div className="grid gap-4">
    <UploadZone accept={{}} autoSavePdf={false} multiple={false} onFiles={([next]) => { setFile(next); setResult(null); setError(""); }}
      title="Drop any file to verify" subtitle={`Up to ${Math.floor(CHECKSUM_FILE_LIMIT / 1048576)} MiB. Hashed locally in your browser.`} />
    {file && <div className="card grid gap-3 p-4 sm:grid-cols-2 sm:p-6">
      <p className="text-sm font-semibold sm:col-span-2">{file.name} <span className="font-normal text-[var(--desc)]">({(file.size / 1024).toFixed(1)} KiB)</span></p>
      <Select label="Algorithm" value={algorithm} choices={[...CHECKSUM_ALGORITHMS]} change={(v) => setAlgorithm(v as ChecksumAlgorithm)} />
      <Field label="Expected checksum"><input className="input w-full font-mono" value={expected} onChange={(e) => setExpected(e.target.value)} placeholder="Paste the expected hex digest" /></Field>
      <div className="sm:col-span-2"><button className="btn btn-primary px-5 py-2.5" disabled={busy || !expected.trim()} onClick={verify}>{busy ? "Hashing…" : "Verify checksum"}</button></div>
    </div>}
    <ToolError message={error} />
    {result && <div className="card grid gap-3 p-4 sm:p-6">
      <p className={`text-lg font-bold ${result.match ? "text-green-600" : "text-red-500"}`}>{result.match ? "Match — file integrity verified" : "Mismatch — file differs from expected checksum"}</p>
      <dl className="grid gap-2 text-sm">
        <div className="flex flex-wrap gap-2"><dt className="font-semibold">Algorithm:</dt><dd className="font-mono">{algorithm}</dd></div>
        <div className="flex flex-wrap gap-2"><dt className="font-semibold">Expected:</dt><dd className="break-all font-mono">{result.expected}</dd></div>
        <div className="flex flex-wrap gap-2"><dt className="font-semibold">Actual:</dt><dd className="break-all font-mono">{result.actual}</dd></div>
      </dl>
      <div><Copy value={`${algorithm}  ${result.actual}  ${file?.name ?? ""}`} label="Copy verification report" /></div>
    </div>}
  </div>;
}
