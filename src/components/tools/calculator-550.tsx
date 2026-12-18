"use client";

import { useState } from "react";
import { formatHms } from "@/lib/calculators-500";
import { ResultCard } from "@/components/result-card";
import { amount, bodyFat, breakEven, electricity, loanComparisonCsv, loanPrepayment, mortgage, mortgageCsv, pace, profitMarkup, proportions, savingsGoal, splitBill, type Appliance } from "@/lib/calculators-550";
import { Actions, Copy, ToolError, useOperation } from "./expansion-shared";
import { Control, initialValues, type Input, type Values } from "./mission-550-shared";

const fields: Input[] = [
  { name: "price", label: "Property price", initial: "300000", limit: 13 },
  { name: "down", label: "Down payment", initial: "60000", limit: 13 },
  { name: "rate", label: "Fixed annual interest (%)", initial: "5", type: "number", min: 0, max: 40 },
  { name: "months", label: "Loan term (months)", initial: "360", type: "number", min: 1, max: 600, step: "1" },
  { name: "tax", label: "Annual property taxes (optional)", limit: 13 },
  { name: "insurance", label: "Annual insurance (optional)", limit: 13 },
];

export function MortgageCalculator() {
  const [values, setValues] = useState(() => initialValues(fields));
  const output = useOperation<ReturnType<typeof mortgage>>();
  const result = output.result;
  return <form className="card grid min-w-0 gap-4 p-4 sm:p-6" onSubmit={(event) => { event.preventDefault(); void output.run(() => mortgage(values)); }}>
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map((field) => <Control key={field.name} field={field} value={values[field.name]} change={(value) => {
        output.reset(); setValues((previous) => ({ ...previous, [field.name]: value }));
      }} />)}
    </div>
    <p className="text-sm text-[var(--desc)]">Estimate in one currency. Assumes end-of-month payments, a fixed rate, and constant tax and insurance. Lender fees and charges are outside the estimate.</p>
    <Actions label="Calculate mortgage" busy={output.busy} reset={() => { output.reset(); setValues(initialValues(fields)); }} />
    <ToolError message={output.error} />
    {result && <>
      <dl className="grid gap-3 rounded-xl bg-[var(--elevated)] p-4 sm:grid-cols-2">
        {([
          ["Monthly total", result.totalMonthly], ["Principal and interest", result.regularPayment],
          ["Monthly property tax", result.taxPerMonth], ["Monthly insurance", result.insurancePerMonth],
          ["Loan amount", result.principal], ["Total loan interest", result.totalInterest],
        ] as const).map(([label, value]) => <div key={label}><dt className="text-sm text-[var(--desc)]">{label}</dt><dd className="break-all text-lg font-semibold tabular-nums">{amount(value)}</dd></div>)}
      </dl>
      {result.rows.length > 0 && <>
        <details>
          <summary className="cursor-pointer font-semibold">Monthly amortization schedule</summary>
          <div className="mt-2 max-h-80 overflow-auto" tabIndex={0} aria-label="Mortgage amortization table">
            <table className="w-full text-left text-sm tabular-nums">
              <thead><tr>{["Month", "Principal", "Interest", "Payment", "Balance"].map((label) => <th className="p-2" scope="col" key={label}>{label}</th>)}</tr></thead>
              <tbody>{result.rows.map((row) => <tr key={row.month}><th scope="row" className="p-2">{row.month}</th>
                {[row.principal, row.interest, row.payment, row.balance].map((value, i) => <td key={i} className="p-2">{amount(value)}</td>)}
              </tr>)}</tbody>
            </table>
          </div>
        </details>
        <ResultCard blob={new Blob([mortgageCsv(result)], { type: "text/csv" })} filename="mortgage-amortization.csv" />
      </>}
    </>}
  </form>;
}

type Metric = [label: string, value: string];
type Estimate = { metrics: Metric[]; schedule?: { columns: string[]; rows: string[][] }; csv?: string; filename?: string };
type Calculation = {
  action: string; fields: Input[]; note: string; calculate: (values: Values) => Estimate;
  show?: (field: Input, values: Values) => boolean;
};
const decimal = (name: string, label: string, initial = ""): Input => ({ name, label, initial, limit: 16 });
const numeric = (name: string, label: string, initial: string, min: number, max: number, step?: string): Input => ({ name, label, initial, min, max, type: "number", step });
const choice = (name: string, label: string, choices: string[]): Input => ({ name, label, choices });
const money = (value: number) => value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moneyCents = (value: number) => money(value / 100);
const percent = (value: number | null) => value === null ? "Undefined" : value.toFixed(2) + "%";

function EstimateResult({ result }: { result: Estimate }) {
  return <>
    <dl className="grid gap-3 rounded-xl bg-[var(--elevated)] p-4 sm:grid-cols-2">
      {result.metrics.map(([label, value]) => <div key={label}><dt className="text-sm text-[var(--desc)]">{label}</dt>
        <dd className="break-words text-lg font-semibold tabular-nums">{value}</dd></div>)}
    </dl>
    <div><Copy value={result.metrics.map(([label, value]) => label + "\t" + value).join("\n")} /></div>
    {result.schedule && <details>
      <summary className="cursor-pointer font-semibold">View calculation breakdown</summary>
      <div className="mt-2 max-h-80 overflow-auto" tabIndex={0} aria-label="Calculation breakdown">
        <table className="w-full text-left text-sm tabular-nums">
          <thead><tr>{result.schedule.columns.map((label) => <th className="p-2" scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{result.schedule.rows.map((row, index) => <tr key={index}>{row.map((value, cell) => <td className="p-2" key={cell}>{value}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>}
    {result.csv && result.filename && <ResultCard blob={new Blob([result.csv], { type: "text/csv" })} filename={result.filename} />}
  </>;
}

function CalculatorWorkspace({ tool }: { tool: Calculation }) {
  const [values, setValues] = useState(() => initialValues(tool.fields));
  const output = useOperation<Estimate>();
  return <form className="card grid min-w-0 gap-4 p-4 sm:p-6" onSubmit={(e) => { e.preventDefault(); void output.run(() => tool.calculate(values)); }}>
    <div className="grid gap-3 sm:grid-cols-2">{tool.fields.filter((field) => !tool.show || tool.show(field, values)).map((field) =>
      <Control key={field.name} field={field} value={values[field.name]} change={(value) => {
        output.reset(); setValues((previous) => ({ ...previous, [field.name]: value }));
      }} />)}</div>
    <p className="text-sm text-[var(--desc)]">{tool.note}</p>
    <Actions label={tool.action} busy={output.busy} reset={() => { output.reset(); setValues(initialValues(tool.fields)); }} />
    <ToolError message={output.error} />
    {output.result && <EstimateResult result={output.result} />}
  </form>;
}

const prepay: Calculation = {
  action: "Compare repayments", fields: [
    decimal("principal", "Outstanding principal", "100000"), numeric("rate", "Annual interest rate (%)", "5", 0, 40),
    numeric("months", "Remaining months", "120", 1, 600, "1"), decimal("once", "One-time additional payment", ""),
    decimal("monthly", "Monthly additional payment", "150"), numeric("from", "First extra-payment month", "1", 1, 600, "1"),
  ],
  note: "Extra payments reduce principal after the scheduled payment. The regular payment remains fixed. Estimates exclude lender fees and prepayment charges.",
  calculate(values) {
    const { original, revised, interestSaved, monthsSaved } = loanPrepayment(values);
    return { metrics: [["Estimated interest saved", moneyCents(interestSaved)], ["Months saved", String(monthsSaved)],
      ["Original interest", moneyCents(original.totalInterest)], ["Revised interest", moneyCents(revised.totalInterest)],
      ["Base monthly payment", moneyCents(original.regularPayment)]],
      schedule: { columns: ["Month", "Original balance", "Revised balance", "Extra payment"], rows: original.rows.map((row, i) => {
        const adjusted = revised.rows[i];
        return [String(row.month), amount(row.balance), adjusted ? amount(adjusted.balance) : "Paid off", adjusted ? amount(adjusted.extra) : "—"];
      }) }, csv: loanComparisonCsv(original.rows, revised.rows), filename: "loan-prepayment.csv" };
  },
};

const savings: Calculation = {
  action: "Calculate savings goal", fields: [
    decimal("target", "Savings target", "25000"), decimal("initial", "Initial savings", "2500"),
    numeric("months", "Target duration (months)", "36", 1, 600, "1"), numeric("rate", "Assumed annual return (%)", "3", -50, 40),
  ],
  note: "Monthly contributions occur at the end of each month. The annual return is converted to an effective monthly rate. Returns are hypothetical and exclude fees and tax.",
  calculate(values) {
    const result = savingsGoal(values);
    return { metrics: [["Required monthly contribution", money(result.monthly)], ["Projected balance", money(result.projected)]],
      schedule: { columns: ["Month", "Projected balance"], rows: result.progression.map((row) => [String(row.month), money(row.balance)]) } };
  },
};

const breakEvenTool: Calculation = {
  action: "Calculate break-even", fields: [
    decimal("fixed", "Fixed costs", "1500"), decimal("variable", "Variable cost per unit", "4"),
    decimal("price", "Selling price per unit", "10"), decimal("target", "Target profit (optional)"),
  ],
  note: "Assumes constant unit costs and price. Required unit counts are rounded up to a whole unit.",
  calculate(values) {
    const result = breakEven(values);
    return { metrics: [["Contribution margin per unit", moneyCents(result.contribution)],
      ["Break-even units", result.units === null ? "Unreachable at this margin" : String(result.units)],
      ["Break-even revenue", result.revenue === null ? "—" : moneyCents(result.revenue)],
      ["Units for target profit", result.targetUnits === null ? "—" : String(result.targetUnits)]] };
  },
};

const profit: Calculation = {
  action: "Calculate profit", fields: [
    choice("mode", "Calculation mode", ["From selling price", "From target margin", "From target markup"]),
    decimal("cost", "Cost price", "60"), decimal("price", "Selling price", "100"),
    numeric("percentage", "Target percentage", "40", -10000, 10000),
  ],
  show: ({ name }, values) => name === "price" ? values.mode === "From selling price" : name !== "percentage" || values.mode !== "From selling price",
  note: "Gross margin divides profit by selling price. Markup divides profit by cost. Reverse calculations round selling price to cents.",
  calculate(values) {
    const result = profitMarkup(values);
    return { metrics: [["Selling price", moneyCents(result.price)], ["Gross profit", moneyCents(result.profit)],
      ["Gross margin", percent(result.margin)], ["Markup", percent(result.markup)]] };
  },
};

const bill: Calculation = {
  action: "Split the bill", fields: [
    decimal("bill", "Bill amount", "75"), decimal("fees", "Additional charges"),
    choice("mode", "Tip mode", ["Percent of bill", "Fixed amount"]),
    decimal("tip", "Tip value", "18"), numeric("people", "Number of people", "3", 1, 10000, "1"),
  ],
  note: "A percentage tip applies to the bill before additional charges. Any extra cents are assigned one per person until the shares sum to the total.",
  calculate(values) {
    const result = splitBill(values);
    return { metrics: [["Tip amount", moneyCents(result.tip)], ["Total", moneyCents(result.total)],
      [result.remainder ? "Standard share (" + (result.people - result.remainder) + ")" : "Each person pays", moneyCents(result.base)],
      ...(result.remainder ? [["Rounded-up share (" + result.remainder + ")", moneyCents(result.base + 1)] as Metric] : [])] };
  },
};

const ratio: Calculation = {
  action: "Calculate ratio", fields: [
    choice("mode", "Operation", ["Simplify A:B", "Solve for A", "Solve for B", "Solve for C", "Solve for D"]),
    numeric("a", "A", "12", .000001, 1e12), numeric("b", "B", "18", .000001, 1e12),
    numeric("c", "C", "2", .000001, 1e12), numeric("d", "D", "3", .000001, 1e12),
  ],
  show: ({ name }, values) => values.mode === "Simplify A:B" ? !["c", "d"].includes(name) : values.mode !== "Solve for " + name.toUpperCase(),
  note: "Simplify positive whole numbers by their greatest common divisor, or solve a missing term in A:B = C:D.",
  calculate(values) { const result = proportions(values); return { metrics: [[result.label, result.value]] }; },
};

const composition: Calculation = {
  action: "Estimate body fat", fields: [
    choice("formula", "Adult circumference equation", ["Men", "Women"]), choice("units", "Measurement units", ["Centimeters", "Inches"]),
    decimal("height", "Standing height"), decimal("neck", "Neck circumference"), decimal("waist", "Waist or abdomen circumference"),
    decimal("hip", "Hip circumference"),
  ],
  show: ({ name }, values) => name !== "hip" || values.formula === "Women",
  note: "General adult estimate using the Hodgdon–Beckett circumference equations. Measure the neck below the larynx. Use abdomen at the navel for the men’s equation, or natural waist and widest hip for the women’s equation. Tape position and population differences affect accuracy.",
  calculate(values) { return { metrics: [["Estimated body fat", Math.round(bodyFat(values)) + "%"]] }; },
};

const paceTool: Calculation = {
  action: "Calculate pace", fields: [
    numeric("distance", "Distance", "5", .001, 1e6), choice("unit", "Distance unit", ["Kilometers", "Miles"]),
    decimal("elapsed", "Elapsed time (MM:SS or HH:MM:SS)", "25:00"),
    numeric("target", "Target distance", "10", .001, 1e6), choice("targetUnit", "Target distance unit", ["Kilometers", "Miles"]),
  ],
  note: "Completion time assumes the same average pace across the target distance.",
  calculate(values) {
    const result = pace(values);
    return { metrics: [["Pace per kilometer", formatHms(result.perKm).text], ["Pace per mile", formatHms(result.perMile).text],
      ["Speed (km/h)", result.kmh.toFixed(2)], ["Speed (mph)", result.mph.toFixed(2)], ["Estimated completion", formatHms(result.estimate).text]] };
  },
};

const applianceFields: Input[] = [
  decimal("name", "Appliance name"), numeric("watts", "Power (watts)", "100", 0, 1e6),
  numeric("hours", "Hours per day", "5", 0, 24), numeric("count", "Quantity", "1", 1, 10000, "1"),
];
const applianceDefaults = (): Appliance => ({ name: "", watts: "100", hours: "5", count: "1" });

export function ElectricityCalculator() {
  const [appliances, setAppliances] = useState<Appliance[]>([applianceDefaults()]);
  const [tariff, setTariff] = useState("0.20");
  const [days, setDays] = useState("30");
  const output = useOperation<Estimate>();
  return <form className="card grid min-w-0 gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void output.run(() => {
      const result = electricity(appliances, tariff, days);
      return { metrics: [["Daily energy (kWh)", result.daily.toFixed(2)], ["Daily cost", money(result.dailyCost)], ["Monthly energy (kWh)", result.monthly.toFixed(2)],
        ["Monthly cost", money(result.monthlyCost)], ["Annual energy (kWh)", result.annual.toFixed(2)], ["Annual cost", money(result.annualCost)]],
      schedule: { columns: ["Appliance", "Daily kWh", "Daily cost"], rows: result.rows.map((row) => [row.name, row.daily.toFixed(3), money(row.cost)]) } };
    });
  }}>
    {appliances.map((row, index) => <fieldset key={index} className="grid min-w-0 gap-3 rounded-xl border p-3">
      <legend className="px-2 text-sm font-semibold">Appliance {index + 1}</legend>
      <div className="grid gap-3 sm:grid-cols-2">{applianceFields.map((field) => <Control key={field.name}
        field={field} value={row[field.name as keyof Appliance]} change={(value) => {
          output.reset(); setAppliances((old) => old.map((entry, i) => i === index ? { ...entry, [field.name]: value } : entry));
        }} />)}</div>
      <div><button className="btn btn-soft px-4 py-2" type="button" disabled={appliances.length === 1} onClick={() => {
        output.reset(); setAppliances((old) => old.filter((_, i) => i !== index));
      }}>Remove appliance {index + 1}</button></div>
    </fieldset>)}
    <div><button className="btn btn-soft px-4 py-2" type="button" disabled={appliances.length === 30} onClick={() => {
      output.reset(); setAppliances((old) => [...old, applianceDefaults()]);
    }}>Add appliance</button></div>
    <div className="grid gap-3 sm:grid-cols-2">
      <Control field={numeric("tariff", "Tariff per kWh", "0.20", 0, 10000)} value={tariff} change={(value) => { output.reset(); setTariff(value); }} />
      <Control field={numeric("days", "Days in estimated month", "30", 1, 31, "1")} value={days} change={(value) => { output.reset(); setDays(value); }} />
    </div>
    <p className="text-sm text-[var(--desc)]">Uses one flat rate and consistent daily use. Annual estimates use 365 days. Fixed fees and tiered rates are outside the estimate.</p>
    <Actions label="Estimate electricity cost" busy={output.busy} reset={() => { output.reset(); setAppliances([applianceDefaults()]); setTariff("0.20"); setDays("30"); }} />
    <ToolError message={output.error} />
    {output.result && <EstimateResult result={output.result} />}
  </form>;
}

export const LoanPrepaymentCalculator = () => <CalculatorWorkspace tool={prepay} />;
export const SavingsGoalCalculator = () => <CalculatorWorkspace tool={savings} />;
export const BreakEvenCalculator = () => <CalculatorWorkspace tool={breakEvenTool} />;
export const ProfitMarginCalculator = () => <CalculatorWorkspace tool={profit} />;
export const TipBillCalculator = () => <CalculatorWorkspace tool={bill} />;
export const RatioProportionCalculator = () => <CalculatorWorkspace tool={ratio} />;
export const BodyFatEstimator = () => <CalculatorWorkspace tool={composition} />;
export const PaceCalculator = () => <CalculatorWorkspace tool={paceTool} />;
