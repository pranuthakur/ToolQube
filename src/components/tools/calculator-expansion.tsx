"use client";

import { useState } from "react";
import { calendarAge, percentage, scientific } from "@/lib/calculators";
import { Actions, Field, Output, Select, ToolError, useOperation } from "./expansion-shared";

const modes = ["Percentage of a number", "Percentage increase", "Percentage decrease", "Percentage difference", "Reverse percentage"];
const labels = [["Percentage", "Number"], ["Original value", "Percentage increase"], ["Original value", "Percentage decrease"], ["First value", "Second value"], ["Part", "Percentage"]];
const printNumber = (value: number) => String(Number(value.toPrecision(15)));

export function PercentageCalculator() {
  const [mode, setMode] = useState(modes[0]);
  const [inputs, setInputs] = useState(["", ""]);
  const operation = useOperation<string>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => {
      if (inputs.some((value) => !value.trim())) throw new Error("Enter both numbers.");
      const { value, formula } = percentage(mode, Number(inputs[0]), Number(inputs[1]));
      return printNumber(value) + (mode === modes[3] ? "%" : "") + "\nFormula: " + formula;
    });
  }}>
    <Select label="Calculation" value={mode} choices={modes} change={(value) => { operation.reset(); setMode(value); }} />
    <div className="grid gap-3 sm:grid-cols-2">
      {labels[modes.indexOf(mode)].map((label, index) => <Field label={label} key={index}><input type="number" step="any" className="input w-full" value={inputs[index]} onChange={(event) => {
        operation.reset();
        setInputs(inputs.map((value, position) => position === index ? event.target.value : value));
      }} /></Field>)}
    </div>
    <Actions label="Calculate" busy={operation.busy} reset={() => { operation.reset(); setInputs(["", ""]); setMode(modes[0]); }} />
    <ToolError message={operation.error} />
    {operation.result && <Output value={operation.result} />}
  </form>;
}

export function ScientificCalculator() {
  const [expression, setExpression] = useState("");
  const [mode, setMode] = useState("Degrees");
  const [history, setHistory] = useState<string[]>([]);
  const operation = useOperation<string>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => {
      const value = printNumber(scientific(expression, mode === "Degrees"));
      setHistory((previous) => [expression + " = " + value + " (" + mode.toLowerCase() + ")", ...previous].slice(0, 12));
      return value;
    });
  }}>
    <Field label="Expression"><input className="input w-full font-mono" spellCheck={false} autoComplete="off" placeholder="2^3 + sqrt(16)" maxLength={512}
      value={expression} onChange={(event) => { operation.reset(); setExpression(event.target.value); }} /></Field>
    <Select label="Angle mode" value={mode} choices={["Degrees", "Radians"]} change={(value) => { operation.reset(); setMode(value); }} />
    <p className="text-sm text-[var(--desc)]">Use +, −, *, /, ^ and % (remainder). Type pi or e, and use parentheses with sqrt, cbrt, abs, sin, cos, tan, asin, acos, atan, ln, log or exp.</p>
    <div className="flex flex-wrap gap-2">
      {["(", ")", "^", "sqrt(", "sin(", "cos(", "tan(", "log(", "pi", "e"].map((token) =>
        <button type="button" className="btn btn-soft px-3 py-2" key={token} onClick={() => { operation.reset(); setExpression((value) => (value + token).slice(0, 512)); }}>{token}</button>)}
    </div>
    <Actions label="Calculate" busy={operation.busy} reset={() => { operation.reset(); setExpression(""); setMode("Degrees"); setHistory([]); }} />
    <ToolError message={operation.error} />
    {operation.result && <Output value={operation.result} />}
    {history.length > 0 && <div><h2 className="font-semibold">Calculation history</h2>
      <ol className="grid gap-1 break-all text-sm text-[var(--desc)]">{history.map((item, index) => <li key={index}>{item}</li>)}</ol>
    </div>}
  </form>;
}

function today() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((value, index) => String(value).padStart(index ? 2 : 4, "0")).join("-");
}
export function AgeCalculator() {
  const [birth, setBirth] = useState("");
  const [reference, setReference] = useState("");
  const operation = useOperation<string>();
  return <form className="card grid gap-4 p-4 sm:p-6" onSubmit={(event) => {
    event.preventDefault();
    void operation.run(() => {
      const result = calendarAge(birth, reference || today());
      return [
        result.years + " years, " + result.months + " months, " + result.days + " days",
        "Total elapsed days: " + result.totalDays,
        "Next birthday: " + result.birthday + " (" + result.daysUntilBirthday + " days away)",
      ].join("\n");
    });
  }}>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Date of birth"><input className="input w-full" type="date" value={birth} onChange={(event) => { operation.reset(); setBirth(event.target.value); }} /></Field>
      <Field label="Reference date (defaults to today)"><input className="input w-full" type="date" value={reference} onChange={(event) => { operation.reset(); setReference(event.target.value); }} /></Field>
    </div>
    <p className="text-sm text-[var(--desc)]">Calendar months use the birth day, clamped to the last day of shorter months. February 29 birthdays fall on February 28 in common years. A birthday on the reference date is zero days away.</p>
    <Actions label="Calculate age" busy={operation.busy} reset={() => { operation.reset(); setBirth(""); setReference(""); }} />
    <ToolError message={operation.error} />
    {operation.result && <Output value={operation.result} />}
  </form>;
}
