/** Unit conversion tables for Mission 450 converter tools. Factors convert
 *  each unit to the category base unit; temperature uses explicit formulas. */

export interface UnitDef {
  id: string;
  label: string;
  toBase: number; // multiply value by this to reach base unit
}

export interface UnitCategory {
  id: string;
  label: string;
  base: string;
  units: UnitDef[];
}

export const UNIT_CATEGORIES: Record<string, UnitCategory> = {
  length: {
    id: "length", label: "Length", base: "meter",
    units: [
      { id: "mm", label: "Millimeters (mm)", toBase: 0.001 },
      { id: "cm", label: "Centimeters (cm)", toBase: 0.01 },
      { id: "m", label: "Meters (m)", toBase: 1 },
      { id: "km", label: "Kilometers (km)", toBase: 1000 },
      { id: "in", label: "Inches (in)", toBase: 0.0254 },
      { id: "ft", label: "Feet (ft)", toBase: 0.3048 },
      { id: "yd", label: "Yards (yd)", toBase: 0.9144 },
      { id: "mi", label: "Miles (mi)", toBase: 1609.344 },
      { id: "nmi", label: "Nautical miles (nmi)", toBase: 1852 },
    ],
  },
  weight: {
    id: "weight", label: "Weight & Mass", base: "kilogram",
    units: [
      { id: "mg", label: "Milligrams (mg)", toBase: 1e-6 },
      { id: "g", label: "Grams (g)", toBase: 0.001 },
      { id: "kg", label: "Kilograms (kg)", toBase: 1 },
      { id: "t", label: "Metric tonnes (t)", toBase: 1000 },
      { id: "oz", label: "Ounces (oz)", toBase: 0.028349523125 },
      { id: "lb", label: "Pounds (lb)", toBase: 0.45359237 },
      { id: "st", label: "Stones (st)", toBase: 6.35029318 },
    ],
  },
  speed: {
    id: "speed", label: "Speed", base: "meters per second",
    units: [
      { id: "mps", label: "Meters per second (m/s)", toBase: 1 },
      { id: "kmh", label: "Kilometers per hour (km/h)", toBase: 1 / 3.6 },
      { id: "mph", label: "Miles per hour (mph)", toBase: 0.44704 },
      { id: "fts", label: "Feet per second (ft/s)", toBase: 0.3048 },
      { id: "kn", label: "Knots (kn)", toBase: 1852 / 3600 },
      { id: "mach", label: "Mach (sea level)", toBase: 340.29 },
    ],
  },
  storageDecimal: {
    id: "storageDecimal", label: "Digital Storage (decimal)", base: "byte",
    units: [
      { id: "B", label: "Bytes (B)", toBase: 1 },
      { id: "KB", label: "Kilobytes (KB)", toBase: 1e3 },
      { id: "MB", label: "Megabytes (MB)", toBase: 1e6 },
      { id: "GB", label: "Gigabytes (GB)", toBase: 1e9 },
      { id: "TB", label: "Terabytes (TB)", toBase: 1e12 },
      { id: "PB", label: "Petabytes (PB)", toBase: 1e15 },
    ],
  },
  storageBinary: {
    id: "storageBinary", label: "Digital Storage (binary)", base: "byte",
    units: [
      { id: "B", label: "Bytes (B)", toBase: 1 },
      { id: "KiB", label: "Kibibytes (KiB)", toBase: 1024 },
      { id: "MiB", label: "Mebibytes (MiB)", toBase: 1024 ** 2 },
      { id: "GiB", label: "Gibibytes (GiB)", toBase: 1024 ** 3 },
      { id: "TiB", label: "Tebibytes (TiB)", toBase: 1024 ** 4 },
      { id: "PiB", label: "Pebibytes (PiB)", toBase: 1024 ** 5 },
    ],
  },
};

export function convertUnit(categoryId: string, value: number, fromId: string, toId: string): number {
  const category = UNIT_CATEGORIES[categoryId];
  if (!category) throw new Error("Unknown unit category.");
  const from = category.units.find((u) => u.id === fromId);
  const to = category.units.find((u) => u.id === toId);
  if (!from || !to) throw new Error("Choose valid units.");
  if (!Number.isFinite(value)) throw new Error("Enter a finite number.");
  const base = value * from.toBase;
  const result = base / to.toBase;
  if (!Number.isFinite(result)) throw new Error("The result is outside the supported range.");
  return result;
}

export type TemperatureUnit = "C" | "F" | "K";

export function convertTemperature(value: number, from: TemperatureUnit, to: TemperatureUnit): number {
  if (!Number.isFinite(value)) throw new Error("Enter a finite temperature.");
  let celsius: number;
  if (from === "C") celsius = value;
  else if (from === "F") celsius = (value - 32) * 5 / 9;
  else celsius = value - 273.15;
  if (celsius < -273.15 - 1e-9) throw new Error("That temperature is below absolute zero (-273.15 °C).");
  celsius = Math.max(celsius, -273.15);
  if (to === "C") return celsius;
  if (to === "F") return celsius * 9 / 5 + 32;
  return celsius + 273.15;
}
