"use client";

import { useMemo, useState } from "react";
import { bmiCalculator, compoundInterest, dateDifference, discountCalculator, emiCalculator, fuelCostCalculator, gstCalculator, simpleInterest } from "@/lib/calculators-450";
import { Field, Select } from "./expansion-shared";

const money = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

function InputGrid({ children }: { children: React.ReactNode }) {
  return <div className="card grid gap-3 p-4 sm:grid-cols-2 sm:p-6">{children}</div>;
}

function Rows({ rows }: { rows: Array<[string, string]> }) {
  return <dl className="card grid gap-2 p-4 sm:grid-cols-2 sm:p-6">{rows.map(([label, value]) =>
    <div key={label} className="flex items-baseline justify-between gap-3 border-b border-[var(--border)] pb-2 last:border-0 sm:[&:nth-last-child(2)]:border-0">
      <dt className="text-sm text-[var(--desc)]">{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>)}</dl>;
}

const num = (v: string) => v.trim() ? Number(v) : Number.NaN;

export function EmiCalculator() {
  const [principal, setPrincipal] = useState("250000");
  const [rate, setRate] = useState("8.5");
  const [years, setYears] = useState("20");
  const [result, setResult] = useState<ReturnType<typeof emiCalculator> | null>(null);
  const [error, setError] = useState("");
  function calculate() {
    try { setResult(emiCalculator(num(principal), num(rate), num(years))); setError(""); }
    catch (e) { setResult(null); setError(e instanceof Error ? e.message : "Invalid input."); }
  }
  return <div className="grid gap-4">
    <form className="card grid gap-4 p-4 sm:grid-cols-3 sm:p-6" onChange={() => { setResult(null); setError(""); }} onSubmit={(e) => { e.preventDefault(); calculate(); }}>
      <Field label="Loan amount"><input className="input w-full" type="number" min="0" step="any" value={principal} onChange={(e) => setPrincipal(e.target.value)} /></Field>
      <Field label="Annual interest rate (%)"><input className="input w-full" type="number" min="0" step="any" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
      <Field label="Term (years)"><input className="input w-full" type="number" min="0" step="any" value={years} onChange={(e) => setYears(e.target.value)} /></Field>
      <div className="sm:col-span-3"><button className="btn btn-primary px-5 py-2.5">Calculate EMI</button></div>
    </form>
    {error && <p role="alert" className="text-sm font-semibold">{error}</p>}
    {result && <>
      <Rows rows={[["Monthly EMI", money(result.emi)], ["Loan term", result.months + " months"],
        ["Total interest", money(result.totalInterest)], ["Total repayment", money(result.totalPayment)],
        ["Interest share", result.totalPayment ? (result.totalInterest / result.totalPayment * 100).toFixed(1) + "%" : "—"]]} />
      <details className="card p-4">
        <summary className="cursor-pointer text-sm font-semibold">Amortization schedule ({result.schedule.length} rows)</summary>
        <div className="mt-3 max-h-80 overflow-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[var(--desc)]"><th className="py-1">Month</th><th>Payment</th><th>Principal</th><th>Interest</th><th>Balance</th></tr></thead>
            <tbody>{result.schedule.map((row) => <tr key={row.month} className="border-t border-[var(--border)]">
              <td className="py-1">{row.month}</td><td className="tabular-nums">{money(row.payment)}</td>
              <td className="tabular-nums">{money(row.principal)}</td><td className="tabular-nums">{money(row.interest)}</td>
              <td className="tabular-nums">{money(row.balance)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
      <p className="text-xs text-[var(--desc)]">Estimate only — actual loan terms depend on your lender.</p>
    </>}
  </div>;
}

export function CompoundInterestCalculator() {
  const [principal, setPrincipal] = useState("10000");
  const [rate, setRate] = useState("7");
  const [years, setYears] = useState("10");
  const [frequency, setFrequency] = useState("12");
  const [contribution, setContribution] = useState("0");
  const estimate = useMemo(() => {
    try { return compoundInterest(num(principal), num(rate), num(years), num(frequency), num(contribution || "0")); }
    catch (error) { return error instanceof Error ? error : new Error("Invalid input."); }
  }, [principal, rate, years, frequency, contribution]);
  const result = estimate instanceof Error ? null : estimate;
  return <div className="grid gap-4">
    <InputGrid>
      <Field label="Principal"><input className="input w-full" type="number" min="0" step="any" value={principal} onChange={(e) => setPrincipal(e.target.value)} /></Field>
      <Field label="Annual rate (%)"><input className="input w-full" type="number" step="any" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
      <Field label="Years"><input className="input w-full" type="number" min="0" step="any" value={years} onChange={(e) => setYears(e.target.value)} /></Field>
      <Field label="Compounding frequency"><select className="input w-full" value={frequency} onChange={(e) => setFrequency(e.target.value)}>
        <option value="1">Annually</option><option value="2">Semi-annually</option><option value="4">Quarterly</option>
        <option value="12">Monthly</option><option value="365">Daily</option>
      </select></Field>
      <Field label="Monthly contribution (optional)"><input className="input w-full" type="number" step="any" value={contribution} onChange={(e) => setContribution(e.target.value)} /></Field>
    </InputGrid>
    {estimate instanceof Error && <p role="alert" className="text-sm font-semibold">{estimate.message}</p>}
    {result && <Rows rows={[
      ["Final balance", money(result.finalBalance)], ["Interest earned", money(result.interestEarned)],
      ["Total contributed", money(result.totalContributed)], ["Compounding periods", String(result.periods)],
      ["Effective annual rate", (result.effectiveAnnualRate * 100).toFixed(3) + "%"],
    ]} />}
    <p className="text-xs text-[var(--desc)]">Duration rounds to whole compounding periods. Contributions are prorated and added at each period end. Projection estimate — actual returns depend on the instrument and taxes.</p>
  </div>;
}

export function BmiCalculator() {
  const [system, setSystem] = useState<"metric" | "imperial">("metric");
  const [weight, setWeight] = useState("70");
  const [height, setHeight] = useState("175");
  const [inches, setInches] = useState("68");
  const [pounds, setPounds] = useState("154");
  const estimate = useMemo(() => {
    try {
      if (system === "metric") return bmiCalculator(num(weight), num(height), "metric");
      return bmiCalculator(num(pounds), num(inches), "imperial");
    } catch (error) { return error instanceof Error ? error : new Error("Invalid input."); }
  }, [system, weight, height, inches, pounds]);
  const result = estimate instanceof Error ? null : estimate;
  return <div className="grid gap-4">
    <div className="card grid gap-4 p-4 sm:p-6">
      <Select label="Unit system" value={system} choices={["metric", "imperial"]} change={(v) => setSystem(v as "metric" | "imperial")} />
      <div className="grid gap-3 sm:grid-cols-2">
        {system === "metric"
          ? <><Field label="Weight (kg)"><input className="input w-full" type="number" min="0" step="any" value={weight} onChange={(e) => setWeight(e.target.value)} /></Field>
              <Field label="Height (cm)"><input className="input w-full" type="number" min="0" step="any" value={height} onChange={(e) => setHeight(e.target.value)} /></Field></>
          : <><Field label="Weight (lb)"><input className="input w-full" type="number" min="0" step="any" value={pounds} onChange={(e) => setPounds(e.target.value)} /></Field>
              <Field label="Height (in)"><input className="input w-full" type="number" min="0" step="any" value={inches} onChange={(e) => setInches(e.target.value)} /></Field></>}
      </div>
    </div>
    {estimate instanceof Error && <p role="alert" className="text-sm font-semibold">{estimate.message}</p>}
    {result && <Rows rows={[["BMI", result.bmi.toFixed(1)], ["Category", result.category]]} />}
    <p className="text-xs text-[var(--desc)]">BMI is a screening estimate for adults, not a medical diagnosis. It does not account for muscle mass, age, sex or ethnicity.</p>
  </div>;
}

export function DiscountCalculator() {
  const [price, setPrice] = useState("199.99");
  const [discs, setDiscs] = useState("25, 10");
  const [tax, setTax] = useState("0");
  const estimate = useMemo(() => {
    const list = discs.split(",").map((s) => s.trim()).filter(Boolean).map(Number);
    if (!list.length || list.some((n) => !Number.isFinite(n))) return new Error("Enter one to five comma-separated discount percentages.");
    try { return discountCalculator(num(price), list, num(tax || "0")); }
    catch (error) { return error instanceof Error ? error : new Error("Invalid input."); }
  }, [price, discs, tax]);
  const result = estimate instanceof Error ? null : estimate;
  return <div className="grid gap-4">
    <InputGrid>
      <Field label="Original price"><input className="input w-full" type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
      <Field label="Discounts % (comma-separated, sequential)"><input className="input w-full" value={discs} onChange={(e) => setDiscs(e.target.value)} placeholder="25, 10" /></Field>
      <Field label="Tax % (optional)"><input className="input w-full" type="number" min="0" step="any" value={tax} onChange={(e) => setTax(e.target.value)} /></Field>
    </InputGrid>
    {estimate instanceof Error && <p role="alert" className="text-sm font-semibold">{estimate.message}</p>}
    {result && <>
      <Rows rows={[
        ["Final price", money(result.total)], ["Subtotal after discounts", money(result.subtotal)],
        ["Total savings", money(result.totalSaved)],
        ...(result.tax ? [["Tax", money(result.tax)] as [string, string]] : []),
      ]} />
      <ol className="card grid gap-1 p-4 text-sm">
        {result.steps.map((step, i) => <li key={i} className="flex justify-between gap-3">
          <span className="text-[var(--desc)]">Discount {i + 1}: {step.discount}%</span>
          <span className="tabular-nums">−{money(step.saved)} → {money(step.runningTotal)}</span>
        </li>)}
      </ol>
    </>}
  </div>;
}

export function GstCalculator() {
  const [amount, setAmount] = useState("1000");
  const [rate, setRate] = useState("18");
  const [mode, setMode] = useState<"exclusive" | "inclusive">("exclusive");
  const [kind, setKind] = useState<"cgst-sgst" | "igst">("cgst-sgst");
  const estimate = useMemo(() => {
    try { return gstCalculator(num(amount), num(rate), mode, kind); }
    catch (error) { return error instanceof Error ? error : new Error("Invalid input."); }
  }, [amount, rate, mode, kind]);
  const result = estimate instanceof Error ? null : estimate;
  return <div className="grid gap-4">
    <InputGrid>
      <Field label="Amount"><input className="input w-full" type="number" min="0" step="any" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
      <Field label="GST rate (%)"><input className="input w-full" type="number" min="0" step="any" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
      <Select label="Amount includes GST?" value={mode} choices={["exclusive", "inclusive"]} change={(v) => setMode(v as "exclusive" | "inclusive")} />
      <Select label="Tax type" value={kind} choices={["cgst-sgst", "igst"]} change={(v) => setKind(v as "cgst-sgst" | "igst")} />
    </InputGrid>
    {estimate instanceof Error && <p role="alert" className="text-sm font-semibold">{estimate.message}</p>}
    {result && (() => {
      const rows: Array<[string, string]> = [
        ["Taxable base", money(result.base)], ["GST amount", money(result.gst)], ["Total", money(result.total)],
      ];
      if (kind === "igst") rows.push(["IGST", money(result.igst)]);
      else rows.push(["CGST", money(result.cgst)], ["SGST", money(result.sgst)]);
      return <Rows rows={rows} />;
    })()}
    <p className="text-xs text-[var(--desc)]">Breakdown only — whether CGST+SGST or IGST applies depends on the supply; this tool does not classify it.</p>
  </div>;
}

export function DateDifferenceCalculator() {
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [inclusive, setInclusive] = useState(false);
  const [weekdays, setWeekdays] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof dateDifference> | null>(null);
  const [error, setError] = useState("");
  function calculate() {
    try { setResult(dateDifference(start, end, { inclusive, weekdaysOnly: weekdays })); setError(""); }
    catch (e) { setResult(null); setError(e instanceof Error ? e.message : "Invalid dates."); }
  }
  return <div className="grid gap-4">
    <form className="card grid gap-4 p-4 sm:grid-cols-2 sm:p-6" onChange={() => { setResult(null); setError(""); }} onSubmit={(e) => { e.preventDefault(); calculate(); }}>
      <Field label="Start date"><input className="input w-full" type="date" required value={start} onChange={(e) => setStart(e.target.value)} /></Field>
      <Field label="End date"><input className="input w-full" type="date" required value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={inclusive} onChange={(e) => setInclusive(e.target.checked)} /> Include both endpoints</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={weekdays} onChange={(e) => setWeekdays(e.target.checked)} /> Weekdays only</label>
      <div className="sm:col-span-2"><button className="btn btn-primary px-5 py-2.5">Calculate difference</button></div>
    </form>
    {error && <p role="alert" className="text-sm font-semibold">{error}</p>}
    {result && <Rows rows={[
      ["Total days", String(result.days)],
      ["Calendar breakdown", result.years + "y " + result.months + "m " + result.remainingDays + "d"],
      ["Weeks", String(result.weeks)], ["Hours", result.hours.toLocaleString()],
      ...(result.weekdays !== undefined ? [["Weekdays", String(result.weekdays)] as [string, string]] : []),
    ]} />}
  </div>;
}

export function FuelCostCalculator() {
  const [distance, setDistance] = useState("500");
  const [efficiency, setEfficiency] = useState("15");
  const [price, setPrice] = useState("4.50");
  const [tank, setTank] = useState("");
  const estimate = useMemo(() => {
    try { return fuelCostCalculator(num(distance), num(efficiency), num(price), tank.trim() ? num(tank) : undefined); }
    catch (error) { return error instanceof Error ? error : new Error("Invalid input."); }
  }, [distance, efficiency, price, tank]);
  const result = estimate instanceof Error ? null : estimate;
  return <div className="grid gap-4">
    <InputGrid>
      <Field label="Distance traveled"><input className="input w-full" type="number" min="0" step="any" value={distance} onChange={(e) => setDistance(e.target.value)} /></Field>
      <Field label="Fuel efficiency"><input className="input w-full" type="number" min="0" step="any" value={efficiency} onChange={(e) => setEfficiency(e.target.value)} /></Field>
      <Field label="Fuel price per unit"><input className="input w-full" type="number" min="0" step="any" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
      <Field label="Tank capacity (optional)"><input className="input w-full" type="number" min="0" step="any" value={tank} onChange={(e) => setTank(e.target.value)} /></Field>
    </InputGrid>
    {estimate instanceof Error && <p role="alert" className="text-sm font-semibold">{estimate.message}</p>}
    {result && <Rows rows={[
      ["Fuel consumed", result.unitsConsumed.toFixed(2) + " units"], ["Estimated cost", money(result.cost)],
      ...(result.tanks !== undefined ? [["Fill-ups needed", String(result.tanks)] as [string, string]] : []),
    ]} />}
    <p className="text-xs text-[var(--desc)]">Estimate only — keep distance and efficiency units consistent (km with km/L, miles with MPG). Actual consumption varies.</p>
  </div>;
}

export function SimpleInterestCalculator() {
  const [principal, setPrincipal] = useState("10000");
  const [rate, setRate] = useState("5");
  const [years, setYears] = useState("3");
  const estimate = useMemo(() => {
    try { return simpleInterest(num(principal), num(rate), num(years)); }
    catch (error) { return error instanceof Error ? error : new Error("Invalid input."); }
  }, [principal, rate, years]);
  const result = estimate instanceof Error ? null : estimate;
  return <div className="grid gap-4">
    <InputGrid>
      <Field label="Principal"><input className="input w-full" type="number" min="0" step="any" value={principal} onChange={(e) => setPrincipal(e.target.value)} /></Field>
      <Field label="Annual rate (%)"><input className="input w-full" type="number" step="any" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
      <Field label="Years"><input className="input w-full" type="number" min="0" step="any" value={years} onChange={(e) => setYears(e.target.value)} /></Field>
    </InputGrid>
    {estimate instanceof Error && <p role="alert" className="text-sm font-semibold">{estimate.message}</p>}
    {result && <Rows rows={[["Simple interest", money(result.interest)], ["Total amount", money(result.total)]]} />}
  </div>;
}
