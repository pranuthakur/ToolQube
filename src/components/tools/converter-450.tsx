"use client";

import { useMemo, useState } from "react";
import { convertTemperature, convertUnit, UNIT_CATEGORIES, type TemperatureUnit, type UnitCategory } from "@/lib/units-450";
import { Field, Select } from "./expansion-shared";

function UnitTool({ categoryId, title }: { categoryId: string; title: string }) {
  const category: UnitCategory = UNIT_CATEGORIES[categoryId];
  const [value, setValue] = useState("1");
  const [from, setFrom] = useState(category.units[0].id);
  const [to, setTo] = useState(category.units[1]?.id ?? category.units[0].id);
  const [result, setResult] = useState<number | null>(null);
  const [error, setError] = useState("");
  const labelOf = (id: string) => category.units.find((u) => u.id === id)?.label ?? id;

  function convert() {
    try {
      setResult(convertUnit(categoryId, Number(value), from, to));
      setError("");
    } catch (e) { setResult(null); setError(e instanceof Error ? e.message : "Conversion failed."); }
  }

  return <div className="grid gap-4">
    <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(e) => { e.preventDefault(); convert(); }}>
      <p className="text-sm text-[var(--desc)]">{title} — all units in this category convert through {category.base}.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Value"><input className="input w-full" type="number" step="any" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
        <Field label="From"><select className="input w-full" value={from} onChange={(e) => setFrom(e.target.value)}>
          {category.units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
        </select></Field>
        <Field label="To"><select className="input w-full" value={to} onChange={(e) => setTo(e.target.value)}>
          {category.units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
        </select></Field>
      </div>
      <div><button className="btn btn-primary px-5 py-2.5">Convert</button></div>
    </form>
    {error && <p role="alert" className="text-sm font-semibold">{error}</p>}
    {result !== null && <div className="card p-4 sm:p-6">
      <p className="text-2xl font-bold tabular-nums">{result.toLocaleString(undefined, { maximumFractionDigits: 10 })}</p>
      <p className="text-sm text-[var(--desc)]">{labelOf(to)}{from === to ? " (same unit)" : ""}</p>
    </div>}
  </div>;
}

export function LengthUnitConverter() { return <UnitTool categoryId="length" title="Length" />; }
export function WeightUnitConverter() { return <UnitTool categoryId="weight" title="Weight & Mass" />; }
export function SpeedUnitConverter() { return <UnitTool categoryId="speed" title="Speed" />; }

export function DigitalStorageConverter() {
  const [system, setSystem] = useState<"decimal" | "binary">("decimal");
  const categoryId = system === "decimal" ? "storageDecimal" : "storageBinary";
  return <div className="grid gap-4">
    <div className="card p-4 sm:p-6">
      <Select label="Unit system" value={system} choices={["decimal", "binary"]} change={(v) => setSystem(v as "decimal" | "binary")} />
      <p className="mt-2 text-xs text-[var(--desc)]">Decimal units use powers of 1000 (KB = 1,000 bytes); binary units use powers of 1024 (KiB = 1,024 bytes). They are not interchangeable.</p>
    </div>
    <UnitTool key={categoryId} categoryId={categoryId} title={system === "decimal" ? "Digital Storage (decimal)" : "Digital Storage (binary)"} />
  </div>;
}

export function TemperatureConverter() {
  const [value, setValue] = useState("20");
  const [from, setFrom] = useState<TemperatureUnit>("C");
  const [to, setTo] = useState<TemperatureUnit>("F");
  const [result, setResult] = useState<number | null>(null);
  const [error, setError] = useState("");
  function convert() {
    try { setResult(convertTemperature(Number(value), from, to)); setError(""); }
    catch (e) { setResult(null); setError(e instanceof Error ? e.message : "Invalid temperature."); }
  }
  return <div className="grid gap-4">
    <form className="card grid gap-4 p-4 sm:grid-cols-3 sm:p-6" onSubmit={(e) => { e.preventDefault(); convert(); }}>
      <Field label="Value"><input className="input w-full" type="number" step="any" value={value} onChange={(e) => setValue(e.target.value)} /></Field>
      <Field label="From"><select className="input w-full" value={from} onChange={(e) => setFrom(e.target.value as TemperatureUnit)}>
        <option value="C">Celsius (°C)</option><option value="F">Fahrenheit (°F)</option><option value="K">Kelvin (K)</option>
      </select></Field>
      <Field label="To"><select className="input w-full" value={to} onChange={(e) => setTo(e.target.value as TemperatureUnit)}>
        <option value="C">Celsius (°C)</option><option value="F">Fahrenheit (°F)</option><option value="K">Kelvin (K)</option>
      </select></Field>
      <div className="sm:col-span-3"><button className="btn btn-primary px-5 py-2.5">Convert</button></div>
    </form>
    {error && <p role="alert" className="text-sm font-semibold">{error}</p>}
    {result !== null && <div className="card p-4 sm:p-6">
      <p className="text-2xl font-bold tabular-nums">{result.toLocaleString(undefined, { maximumFractionDigits: 6 })}</p>
      <p className="text-sm text-[var(--desc)]">{to === "C" ? "°C" : to === "F" ? "°F" : "K"} · values below −273.15 °C are rejected (absolute zero)</p>
    </div>}
  </div>;
}
