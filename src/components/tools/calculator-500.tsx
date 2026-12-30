"use client";

import { useState } from "react";
import {
  ACTIVITY_LEVELS, addDurations, averageCalculator, calorieCalculator, inflationCalculator,
  loanAffordability, salaryCalculator, sipCalculator, timeDifference,
} from "@/lib/calculators-500";
import { Field, Select } from "./expansion-shared";

const money = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
const num = (v: string) => v.trim() ? Number(v) : Number.NaN;

function CalcForm({ children, onSubmit, onChange, button }: { children: React.ReactNode; onSubmit: () => void; onChange: () => void; button: string }) {
  return <form onChange={onChange} className="card grid gap-4 p-4 sm:grid-cols-2 sm:p-6" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{children}
    <div className="sm:col-span-2"><button className="btn btn-primary px-5 py-2.5">{button}</button></div></form>;
}

function Rows({ rows }: { rows: Array<[string, string]> }) {
  return <dl className="card grid gap-2 p-4 sm:grid-cols-2 sm:p-6">{rows.map(([label, value]) =>
    <div key={label} className="flex items-baseline justify-between gap-3 border-b border-[var(--border)] pb-2 last:border-0 sm:[&:nth-last-child(2)]:border-0">
      <dt className="text-sm text-[var(--desc)]">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>)}</dl>;
}

function Note({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-[var(--desc)]">{children}</p>;
}

function useCalc<T>(fn: () => T) {
  const [result, setResult] = useState<T | null>(null);
  const [error, setError] = useState("");
  return {
    result, error,
    clear() { setResult(null); setError(""); },
    run() {
      try { setResult(fn()); setError(""); }
      catch (e) { setResult(null); setError(e instanceof Error ? e.message : "Invalid input."); }
    },
  };
}

/* 35 — Loan affordability */
export function LoanAffordabilityCalculator() {
  const [payment, setPayment] = useState("2500");
  const [rate, setRate] = useState("7");
  const [years, setYears] = useState("20");
  const calc = useCalc(() => loanAffordability(num(payment), num(rate), num(years)));
  return <div className="grid gap-4">
    <CalcForm button="Calculate affordability" onSubmit={calc.run} onChange={calc.clear}>
      <Field label="Monthly payment budget"><input className="input w-full" type="number" min="0" step="any" value={payment} onChange={(e) => setPayment(e.target.value)} /></Field>
      <Field label="Annual interest rate (%)"><input className="input w-full" type="number" min="0" step="any" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
      <Field label="Loan duration (years)"><input className="input w-full" type="number" min="0" step="any" value={years} onChange={(e) => setYears(e.target.value)} /></Field>
    </CalcForm>
    {calc.error && <p role="alert" className="text-sm font-semibold">{calc.error}</p>}
    {calc.result && <>
      <Rows rows={[
        ["Affordable principal", money(calc.result.principal)],
        ["Loan term", calc.result.months + " months"],
        ["Total repayment", money(calc.result.totalRepayment)],
        ["Total interest", money(calc.result.totalInterest)],
      ]} />
      <Note>{calc.result.assumptions}</Note>
    </>}
  </div>;
}

/* 36 — SIP */
export function SipCalculator() {
  const [monthly, setMonthly] = useState("10000");
  const [years, setYears] = useState("15");
  const [returns, setReturns] = useState("12");
  const calc = useCalc(() => sipCalculator(num(monthly), num(years), num(returns)));
  return <div className="grid gap-4">
    <CalcForm button="Project SIP" onSubmit={calc.run} onChange={calc.clear}>
      <Field label="Monthly investment"><input className="input w-full" type="number" min="0" step="any" value={monthly} onChange={(e) => setMonthly(e.target.value)} /></Field>
      <Field label="Duration (years)"><input className="input w-full" type="number" min="0" step="any" value={years} onChange={(e) => setYears(e.target.value)} /></Field>
      <Field label="Expected annual return (%)"><input className="input w-full" type="number" step="any" value={returns} onChange={(e) => setReturns(e.target.value)} /></Field>
    </CalcForm>
    {calc.error && <p role="alert" className="text-sm font-semibold">{calc.error}</p>}
    {calc.result && <>
      <Rows rows={[
        ["Amount invested", money(calc.result.invested)],
        ["Estimated growth", money(calc.result.growth)],
        ["Estimated maturity value", money(calc.result.futureValue)],
        ["Total contributions", calc.result.months + " monthly installments"],
      ]} />
      {calc.result.growth > 0 && <div className="card p-4">
        <div className="flex h-4 w-full overflow-hidden rounded-full bg-[var(--elevated)]">
          <div className="bg-[var(--primary,#bc5636)]" style={{ width: Math.min(100, calc.result.invested / calc.result.futureValue * 100) + "%" }} />
        </div>
        <div className="mt-2 flex justify-between text-xs text-[var(--desc)]"><span>Invested</span><span>Growth</span></div>
      </div>}
      <Note>{calc.result.disclaimer}</Note>
    </>}
  </div>;
}

/* 37 — Inflation */
export function InflationCalculator() {
  const [amount, setAmount] = useState("10000");
  const [rate, setRate] = useState("5");
  const [years, setYears] = useState("10");
  const calc = useCalc(() => inflationCalculator(num(amount), num(rate), num(years)));
  return <div className="grid gap-4">
    <CalcForm button="Calculate" onSubmit={calc.run} onChange={calc.clear}>
      <Field label="Amount today"><input className="input w-full" type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="Expected annual inflation (%)"><input className="input w-full" type="number" step="any" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
      <Field label="Years"><input className="input w-full" type="number" min="0" step="any" value={years} onChange={(e) => setYears(e.target.value)} /></Field>
    </CalcForm>
    {calc.error && <p role="alert" className="text-sm font-semibold">{calc.error}</p>}
    {calc.result && <>
      <Rows rows={[
        ["Today's amount", money(calc.result.amount)],
        ["Equivalent cost in the future", money(calc.result.futureCost)],
        ["Purchasing-power loss", money(calc.result.futureCost - calc.result.amount)],
        ["Compounding factor", "×" + calc.result.factor],
      ]} />
      <Note>{calc.result.formula} — {calc.result.note}</Note>
    </>}
  </div>;
}

/* 38 — Salary */
export function SalaryCalculator() {
  const [annual, setAnnual] = useState("60000");
  const [hpw, setHpw] = useState("40");
  const [dpw, setDpw] = useState("5");
  const [deduction, setDeduction] = useState("0");
  const calc = useCalc(() => salaryCalculator(num(annual), { hoursPerWeek: num(hpw), daysPerWeek: num(dpw), deductionPercent: num(deduction) }));
  return <div className="grid gap-4">
    <CalcForm button="Convert salary" onSubmit={calc.run} onChange={calc.clear}>
      <Field label="Annual gross salary"><input className="input w-full" type="number" min="0" step="any" value={annual} onChange={(e) => setAnnual(e.target.value)} /></Field>
      <Field label="Paid hours per week"><input className="input w-full" type="number" min="1" max="168" step="any" value={hpw} onChange={(e) => setHpw(e.target.value)} /></Field>
      <Field label="Working days per week"><input className="input w-full" type="number" min="1" max="7" step="any" value={dpw} onChange={(e) => setDpw(e.target.value)} /></Field>
      <Field label="Estimated deductions (%)"><input className="input w-full" type="number" min="0" max="100" step="any" value={deduction} onChange={(e) => setDeduction(e.target.value)} /></Field>
    </CalcForm>
    {calc.error && <p role="alert" className="text-sm font-semibold">{calc.error}</p>}
    {calc.result && <>
      <Rows rows={[
        ["Monthly gross", money(calc.result.monthly)],
        ["Weekly gross", money(calc.result.weekly)],
        ["Daily gross", money(calc.result.daily)],
        ["Hourly gross", money(calc.result.hourly)],
        ["Estimated monthly net", money(calc.result.estimatedNetMonthly)],
      ]} />
      <Note>{calc.result.assumptions} Deductions are a flat user-entered percentage — not tax-accurate.</Note>
    </>}
  </div>;
}

/* 39 — Time duration */
export function TimeDurationCalculator() {
  const [mode, setMode] = useState("difference");
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:30");
  const [overnight, setOvernight] = useState(false);
  const [durations, setDurations] = useState("1:30:00\n45:00");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  function run() {
    try {
      if (mode === "difference") setResult(timeDifference(start, end, overnight).text);
      else setResult(addDurations(durations.split("\n")).text);
      setError("");
    } catch (e) { setResult(""); setError(e instanceof Error ? e.message : "Invalid input."); }
  }
  return <div className="grid gap-4">
    <CalcForm button="Calculate" onSubmit={run} onChange={() => { setResult(""); setError(""); }}>
      <Field label="Mode"><select className="input w-full" value={mode} onChange={(e) => setMode(e.target.value)}>
        <option value="difference">Difference between two times</option>
        <option value="sum">Add durations</option>
      </select></Field>
      {mode === "difference" ? <>
        <Field label="Start time (HH:MM)"><input className="input w-full font-mono" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="End time (HH:MM)"><input className="input w-full font-mono" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
        <label className="flex items-center gap-2 pb-2 text-sm sm:col-span-2"><input type="checkbox" checked={overnight} onChange={(e) => setOvernight(e.target.checked)} /> Overnight (end is on the next day)</label>
      </> : <Field label="Durations (one per line — HH:MM:SS, MM:SS or seconds)"><textarea className="input w-full font-mono" rows={5} value={durations} onChange={(e) => setDurations(e.target.value)} /></Field>}
    </CalcForm>
    {error && <p role="alert" className="text-sm font-semibold">{error}</p>}
    {result && <Rows rows={[[mode === "difference" ? "Elapsed time" : "Total duration", result]]} />}
  </div>;
}

/* 40 — Average */
export function AverageCalculator() {
  const [values, setValues] = useState("10\n20\n30\n40");
  const [weighted, setWeighted] = useState(false);
  const [weights, setWeights] = useState("");
  const calc = useCalc(() => {
    const list = values.split(/[\s,;]+/).filter(Boolean).map(Number);
    const w = weighted ? weights.split(/[\s,;]+/).filter(Boolean).map(Number) : undefined;
    return averageCalculator(list, w);
  });
  return <div className="grid gap-4">
    <CalcForm button="Calculate statistics" onSubmit={calc.run} onChange={calc.clear}>
      <Field label="Values (space, comma or newline separated)"><textarea className="input w-full font-mono" rows={4} value={values} onChange={(e) => setValues(e.target.value)} /></Field>
      <div className="grid gap-3">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={weighted} onChange={(e) => setWeighted(e.target.checked)} /> Weighted mean</label>
        {weighted && <Field label="Weights (same count as values)"><textarea className="input w-full font-mono" rows={4} value={weights} onChange={(e) => setWeights(e.target.value)} /></Field>}
      </div>
    </CalcForm>
    {calc.error && <p role="alert" className="text-sm font-semibold">{calc.error}</p>}
    {calc.result && <Rows rows={[
      ["Count", String(calc.result.count)],
      ["Sum", String(calc.result.sum)],
      ["Mean", String(calc.result.mean)],
      ["Median", String(calc.result.median)],
      ["Minimum", String(calc.result.min)],
      ["Maximum", String(calc.result.max)],
      ...(calc.result.weightedMean !== null ? [["Weighted mean", String(calc.result.weightedMean)] as [string, string]] : []),
    ]} />}
  </div>;
}

/* 41 — Calorie */
export function CalorieCalculator() {
  const [units, setUnits] = useState("metric");
  const [sex, setSex] = useState<"male" | "female">("male");
  const [age, setAge] = useState("30");
  const [height, setHeight] = useState("175");
  const [weight, setWeight] = useState("70");
  const [activity, setActivity] = useState("moderate");
  const calc = useCalc(() => {
    const h = num(height), w = num(weight);
    const heightCm = units === "imperial" ? h * 2.54 : h;
    const weightKg = units === "imperial" ? w * 0.45359237 : w;
    return calorieCalculator({ sex, age: num(age), heightCm, weightKg, activity });
  });
  return <div className="grid gap-4">
    <CalcForm button="Estimate calories" onSubmit={calc.run} onChange={calc.clear}>
      <Field label="Units"><select className="input w-full" value={units} onChange={(e) => setUnits(e.target.value)}>
        <option value="metric">Metric (cm, kg)</option><option value="imperial">Imperial (in, lb)</option>
      </select></Field>
      <Field label="Sex"><select className="input w-full" value={sex} onChange={(e) => setSex(e.target.value as "male" | "female")}>
        <option value="male">Male</option><option value="female">Female</option>
      </select></Field>
      <Field label="Age (18–100)"><input className="input w-full" type="number" min="18" max="100" step="1" value={age} onChange={(e) => setAge(e.target.value)} /></Field>
      <Field label={units === "metric" ? "Height (cm)" : "Height (inches)"}><input className="input w-full" type="number" min="0" step="any" value={height} onChange={(e) => setHeight(e.target.value)} /></Field>
      <Field label={units === "metric" ? "Weight (kg)" : "Weight (lb)"}><input className="input w-full" type="number" min="0" step="any" value={weight} onChange={(e) => setWeight(e.target.value)} /></Field>
      <Field label="Activity level"><select className="input w-full" value={activity} onChange={(e) => setActivity(e.target.value)}>
        {ACTIVITY_LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
      </select></Field>
    </CalcForm>
    {calc.error && <p role="alert" className="text-sm font-semibold">{calc.error}</p>}
    {calc.result && <>
      <Rows rows={[
        ["Basal metabolic rate (BMR)", calc.result.bmr.toLocaleString() + " kcal/day"],
        ["Estimated maintenance (TDEE)", calc.result.tdee.toLocaleString() + " kcal/day"],
        ["Activity level", calc.result.activity],
      ]} />
      <Note>{calc.result.formula} — {calc.result.disclaimer}</Note>
    </>}
  </div>;
}
