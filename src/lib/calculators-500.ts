/** Financial, time and health calculators for Mission 500.
 *  All results are estimates with documented assumptions — not guarantees. */

const money = (n: number) => Math.round(n * 100) / 100;

function num(value: number, label: string, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (!Number.isFinite(value) || value < min || value > max) throw new Error(label + " must be between " + min + " and " + max + ".");
  return value;
}

/* ---------- 35. Loan affordability ---------- */

export function loanAffordability(monthlyPayment: number, annualRatePercent: number, years: number) {
  num(monthlyPayment, "Monthly payment", 0.01, 10_000_000);
  num(annualRatePercent, "Interest rate", 0, 100);
  num(years, "Loan duration", 0.0833, 50); // ~1 month minimum
  const n = Math.round(years * 12);
  const r = annualRatePercent / 100 / 12;
  // PMT = P * r / (1 - (1+r)^-n)  →  P = PMT * (1-(1+r)^-n) / r
  const principal = r === 0 ? monthlyPayment * n : monthlyPayment * -Math.expm1(-n * Math.log1p(r)) / r;
  const totalRepayment = monthlyPayment * n;
  return {
    principal: money(principal),
    monthlyPayment: money(monthlyPayment),
    months: n,
    totalRepayment: money(totalRepayment),
    totalInterest: money(totalRepayment - principal),
    assumptions: "Standard amortizing loan, end-of-month payments using the ordinary annuity formula. Estimate only — not a lending offer.",
  };
}

/* ---------- 36. SIP ---------- */

export function sipCalculator(monthlyContribution: number, years: number, annualReturnPercent: number) {
  num(monthlyContribution, "Monthly contribution", 0.01, 10_000_000);
  num(years, "Duration", 0.0833, 50);
  num(annualReturnPercent, "Expected return", -20, 50);
  const months = Math.round(years * 12);
  const monthlyRate = annualReturnPercent / 100 / 12;
  const invested = monthlyContribution * months;
  // Annuity-due: contributions at the start of each month.
  const futureValue = monthlyRate === 0
    ? invested
    : monthlyContribution * (Math.expm1(months * Math.log1p(monthlyRate)) / monthlyRate) * (1 + monthlyRate);
  const growth = futureValue - invested;
  return {
    invested: money(invested),
    growth: money(growth),
    futureValue: money(futureValue),
    months,
    disclaimer: "Projected returns are hypothetical illustrations based on a constant assumed rate — actual market returns vary and are not guaranteed.",
  };
}

/* ---------- 37. Inflation ---------- */

export function inflationCalculator(amount: number, annualRatePercent: number, years: number) {
  num(amount, "Amount", 0.01, Number.MAX_SAFE_INTEGER);
  num(annualRatePercent, "Inflation rate", -20, 100);
  num(years, "Years", 0.01, 200);
  const factor = Math.pow(1 + annualRatePercent / 100, years);
  const futureCost = amount * factor;
  const todaysEquivalent = amount / factor;
  return {
    amount: money(amount),
    futureCost: money(futureCost),
    todaysEquivalent: money(todaysEquivalent),
    factor: Math.round(factor * 10000) / 10000,
    formula: "Future cost = " + money(amount) + " × (1 + " + annualRatePercent + "%/100)^" + years + " = " + money(amount) + " × " + Math.round(factor * 10000) / 10000,
    note: "Uses your entered inflation assumption — real inflation varies by economy and period.",
  };
}

/* ---------- 38. Salary ---------- */

export function salaryCalculator(annualSalary: number, options: { hoursPerWeek?: number; daysPerWeek?: number; deductionPercent?: number }) {
  num(annualSalary, "Annual salary", 0, Number.MAX_SAFE_INTEGER);
  const hpw = options.hoursPerWeek ?? 40;
  const dpw = options.daysPerWeek ?? 5;
  const ded = options.deductionPercent ?? 0;
  if (!Number.isFinite(hpw) || hpw <= 0 || hpw > 168) throw new Error("Hours per week must be 0–168.");
  if (!Number.isFinite(dpw) || dpw <= 0 || dpw > 7) throw new Error("Days per week must be 0–7.");
  if (!Number.isFinite(ded) || ded < 0 || ded > 100) throw new Error("Deduction must be 0–100%.");
  const weeks = 52;
  const monthly = annualSalary / 12;
  const weekly = annualSalary / weeks;
  const daily = weekly / dpw;
  const hourly = annualSalary / (weeks * hpw);
  const netFactor = 1 - ded / 100;
  return {
    annual: money(annualSalary),
    monthly: money(monthly),
    weekly: money(weekly),
    daily: money(daily),
    hourly: money(hourly * 100) / 100,
    estimatedNetMonthly: money(monthly * netFactor),
    assumptions: "52 weeks/year, " + hpw + " paid hours/week over " + dpw + " days. Conversions are arithmetic — actual pay depends on contract, overtime and jurisdiction.",
  };
}

/* ---------- 39. Time duration ---------- */

export function parseClockTime(value: string): number {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) throw new Error("Use HH:MM or HH:MM:SS (24-hour). Got: '" + value + "'");
  const h = Number(match[1]), m = Number(match[2]), s = Number(match[3] ?? 0);
  if (h > 23 || m > 59 || s > 59) throw new Error("Time out of range: " + value);
  return h * 3600 + m * 60 + s;
}

export function timeDifference(start: string, end: string, overnight: boolean) {
  const s = parseClockTime(start);
  const e = parseClockTime(end);
  let diff = e - s;
  if (diff < 0) {
    if (!overnight) throw new Error("End is before start — enable overnight calculation or swap the times.");
    diff += 24 * 3600;
  }
  if (diff === 0) throw new Error("Start and end are identical — a zero-length interval.");
  return formatHms(diff);
}

export function formatHms(totalSeconds: number): { hours: number; minutes: number; seconds: number; totalSeconds: number; text: string } {
  const sign = totalSeconds < 0 ? -1 : 1;
  const abs = Math.abs(Math.round(totalSeconds));
  const hours = Math.floor(abs / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  const seconds = abs % 60;
  const text = (sign < 0 ? "-" : "") + hours + "h " + String(minutes).padStart(2, "0") + "m " + String(seconds).padStart(2, "0") + "s";
  return { hours: sign * hours, minutes, seconds, totalSeconds: sign * abs, text };
}

export function addDurations(entries: string[]): { text: string; totalSeconds: number } {
  let total = 0;
  for (const entry of entries) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    // Accept HH:MM:SS, MM:SS, or plain seconds.
    if (!/^(?:\d+|\d+:[0-5]?\d|\d+:[0-5]?\d:[0-5]?\d)(?:\.\d+)?$/.test(trimmed)) {
      throw new Error("Use HH:MM:SS, MM:SS or seconds.");
    }
    const parts = trimmed.split(":").map(Number);
    if (parts.some((p) => !Number.isFinite(p) || p < 0)) throw new Error("Invalid duration: '" + entry + "'");
    if (parts.length === 3) total += parts[0] * 3600 + parts[1] * 60 + parts[2];
    else if (parts.length === 2) total += parts[0] * 60 + parts[1];
    else total += parts[0];
    if (total > 366 * 86400) throw new Error("Total exceeds one year of seconds.");
  }
  return { text: formatHms(total).text, totalSeconds: total };
}

/* ---------- 40. Average ---------- */

export function averageCalculator(values: number[], weights?: number[]) {
  if (!values.length) throw new Error("Enter at least one value.");
  if (values.length > 10000) throw new Error("At most 10,000 values are supported.");
  for (const v of values) if (!Number.isFinite(v)) throw new Error("All values must be finite numbers.");
  const sum = values.reduce((a, b) => a + b, 0);
  const sorted = [...values].sort((a, b) => a - b);
  const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  let weighted: number | null = null;
  if (weights) {
    if (weights.length !== values.length) throw new Error("Weights count must match values count.");
    let wSum = 0, acc = 0;
    for (let i = 0; i < values.length; i++) {
      if (!Number.isFinite(weights[i]) || weights[i] < 0) throw new Error("Weights must be non-negative numbers.");
      wSum += weights[i]; acc += values[i] * weights[i];
    }
    if (wSum === 0) throw new Error("Weights must sum to more than zero.");
    if (!Number.isFinite(wSum) || !Number.isFinite(acc)) throw new Error("Weighted values exceed the numeric range.");
    weighted = acc / wSum;
  }
  if (![sum, median, weighted ?? 0].every(v => Number.isFinite(v * 1e10))) throw new Error("Values exceed the supported numeric range.");
  return {
    count: values.length,
    sum: Math.round(sum * 1e10) / 1e10,
    mean: Math.round((sum / values.length) * 1e10) / 1e10,
    weightedMean: weighted === null ? null : Math.round(weighted * 1e10) / 1e10,
    median: Math.round(median * 1e10) / 1e10,
    min: sorted[0],
    max: sorted[sorted.length - 1],
  };
}

/* ---------- 41. Calorie (BMR/TDEE) ---------- */

export const ACTIVITY_LEVELS = [
  { id: "sedentary", label: "Sedentary (little or no exercise)", factor: 1.2 },
  { id: "light", label: "Lightly active (1–3 days/week)", factor: 1.375 },
  { id: "moderate", label: "Moderately active (3–5 days/week)", factor: 1.55 },
  { id: "active", label: "Very active (6–7 days/week)", factor: 1.725 },
  { id: "athlete", label: "Extra active (physical job + training)", factor: 1.9 },
] as const;

export function calorieCalculator(input: {
  sex: "male" | "female"; age: number; heightCm: number; weightKg: number; activity: string;
}) {
  const { sex, age, heightCm, weightKg, activity } = input;
  num(age, "Age", 18, 100);
  num(heightCm, "Height", 120, 230);
  num(weightKg, "Weight", 30, 300);
  const level = ACTIVITY_LEVELS.find((l) => l.id === activity);
  if (!level) throw new Error("Choose an activity level.");
  // Mifflin-St Jeor equation (1990) — the most widely used adult estimate.
  const bmr = sex === "male"
    ? 10 * weightKg + 6.25 * heightCm - 5 * age + 5
    : 10 * weightKg + 6.25 * heightCm - 5 * age - 161;
  const tdee = bmr * level.factor;
  return {
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    activity: level.label,
    formula: "Mifflin-St Jeor: BMR = 10×weight(kg) + 6.25×height(cm) − 5×age " + (sex === "male" ? "+ 5" : "− 161") + "; TDEE = BMR × " + level.factor,
    disclaimer: "General population estimates for adults — not medical advice or a personalized diet plan. Consult a professional for health decisions.",
  };
}
