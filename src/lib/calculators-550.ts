import { numberIn } from "./mission-550-input";

export function cents(value: string, label: string) {
  const clean = value.trim();
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(clean)) throw new Error(label + " must be a non-negative decimal amount with up to two decimal places.");
  const [whole, decimal = ""] = clean.split(".");
  return Number(whole) * 100 + Number(decimal.padEnd(2, "0"));
}

export const amount = (minor: number) => (minor / 100).toFixed(2);
export type LoanRow = { month: number; payment: number; principal: number; interest: number; extra: number; balance: number };

export function monthlyLoan(principal: number, annualPercent: number, months: number) {
  numberIn(principal, 1, 999_999_999_999, "Principal cents", true);
  numberIn(annualPercent, 0, 40, "Annual interest rate");
  numberIn(months, 1, 600, "Loan term", true);
  const rate = annualPercent / 1200;
  const exact = rate ? principal * rate / -Math.expm1(-months * Math.log1p(rate)) : principal / months;
  return Math.max(1, Math.round(exact));
}

export function loanSchedule(principal: number, annualPercent: number, months: number, extra?: { once: number; monthly: number; from: number }) {
  const regularPayment = monthlyLoan(principal, annualPercent, months);
  let balance = principal;
  let totalInterest = 0;
  const rows: LoanRow[] = [];
  for (let month = 1; balance && month <= months; month++) {
    const interest = Math.round(balance * annualPercent / 1200);
    const due = balance + interest;
    const payment = month === months ? due : Math.min(regularPayment, due);
    const added = extra && month >= extra.from ? Math.min(due - payment, extra.monthly + (month === extra.from ? extra.once : 0)) : 0;
    const paidPrincipal = payment + added - interest;
    totalInterest += interest;
    balance -= paidPrincipal;
    rows.push({ month, payment: payment + added, principal: paidPrincipal, interest, extra: added, balance });
  }
  return { regularPayment, totalInterest, rows };
}

export function mortgage(values: Record<string, string>) {
  const price = cents(values.price, "Property price");
  const down = cents(values.down, "Down payment");
  const taxes = cents(values.tax || "0", "Annual property tax");
  const insurance = cents(values.insurance || "0", "Annual insurance");
  if (price <= 0 || down > price) throw new Error("Property price must be positive and down payment must fit within it.");
  const rate = numberIn(values.rate, 0, 40, "Annual interest rate");
  const months = numberIn(values.months, 1, 600, "Loan term", true);
  const principal = price - down;
  const loan = principal ? loanSchedule(principal, rate, months) : { regularPayment: 0, totalInterest: 0, rows: [] };
  const taxPerMonth = Math.round(taxes / 12), insurancePerMonth = Math.round(insurance / 12);
  return { price, down, principal, taxPerMonth, insurancePerMonth,
    regularPayment: loan.regularPayment, totalMonthly: loan.regularPayment + taxPerMonth + insurancePerMonth,
    totalInterest: loan.totalInterest, rows: loan.rows };
}

export function mortgageCsv(result: ReturnType<typeof mortgage>) {
  return ["month,principal,interest,principal_and_interest,tax,insurance,total_payment,remaining_balance",
    ...result.rows.map((row) => [row.month, amount(row.principal), amount(row.interest), amount(row.payment), amount(result.taxPerMonth),
      amount(result.insurancePerMonth), amount(row.payment + result.taxPerMonth + result.insurancePerMonth), amount(row.balance)].join(",")),
  ].join("\r\n");
}

export function loanPrepayment(values: Record<string, string>) {
  const principal = cents(values.principal, "Outstanding principal");
  const rate = numberIn(values.rate, 0, 40, "Interest rate");
  const months = numberIn(values.months, 1, 600, "Remaining months", true);
  const once = cents(values.once || "0", "One-time extra payment");
  const monthly = cents(values.monthly || "0", "Recurring extra payment");
  const from = numberIn(values.from, 1, months, "First extra-payment month", true);
  const original = loanSchedule(principal, rate, months);
  const revised = loanSchedule(principal, rate, months, { once, monthly, from });
  return { original, revised, interestSaved: original.totalInterest - revised.totalInterest,
    monthsSaved: original.rows.length - revised.rows.length };
}

export function loanComparisonCsv(original: LoanRow[], revised: LoanRow[]) {
  const columns = (row?: LoanRow) => row ? [amount(row.payment), amount(row.interest), amount(row.principal), amount(row.extra), amount(row.balance)] : ["", "", "", "", ""];
  return ["month,original_payment,original_interest,original_principal,original_extra,original_balance,revised_payment,revised_interest,revised_principal,revised_extra,revised_balance",
    ...original.map((row, i) => [row.month, ...columns(row), ...columns(revised[i])].join(",")),
  ].join("\r\n");
}

export function savingsGoal(values: Record<string, string>) {
  const target = cents(values.target, "Savings target") / 100;
  const initial = cents(values.initial || "0", "Initial savings") / 100;
  const months = numberIn(values.months, 1, 600, "Months", true);
  const annual = numberIn(values.rate, -50, 40, "Assumed annual return") / 100;
  const logRate = Math.log1p(annual) / 12;
  const periodic = Math.expm1(logRate);
  const growth = Math.exp(logRate * months);
  const factor = periodic === 0 ? months : Math.expm1(logRate * months) / periodic;
  const monthly = Math.max(0, Math.ceil((target - initial * growth) / factor * 100 - 1e-8) / 100);
  let balance = initial;
  const progression = Array.from({ length: months }, (_, index) => {
    balance = balance * (1 + periodic) + monthly;
    return { month: index + 1, balance };
  });
  if (balance > Number.MAX_SAFE_INTEGER / 100 || monthly > Number.MAX_SAFE_INTEGER / 100) {
    throw new Error("Reduce the amounts, assumed return or duration to preserve cent precision.");
  }
  return { monthly, projected: balance, progression };
}

export function breakEven(values: Record<string, string>) {
  const fixed = cents(values.fixed, "Fixed costs");
  const variable = cents(values.variable, "Variable cost");
  const price = cents(values.price, "Selling price");
  const target = cents(values.target || "0", "Target profit");
  const contribution = price - variable;
  if (contribution <= 0) return { contribution, units: null, revenue: null, targetUnits: null };
  const units = Math.ceil(fixed / contribution);
  const revenue = units * price;
  if (!Number.isSafeInteger(revenue)) throw new Error("Break-even revenue is too large to report to the cent.");
  return { contribution, units, revenue, targetUnits: Math.ceil((fixed + target) / contribution) };
}

export function profitMarkup(values: Record<string, string>) {
  const mode = values.mode;
  const cost = cents(values.cost, "Cost");
  let price: number;
  if (mode === "From selling price") price = cents(values.price, "Selling price");
  else if (mode === "From target margin") price = Math.round(cost / (1 - numberIn(values.percentage, -10000, 99.99, "Margin") / 100));
  else if (mode === "From target markup") price = Math.round(cost * (1 + numberIn(values.percentage, -100, 10000, "Markup") / 100));
  else throw new Error("Choose a calculation mode.");
  if (cost === 0 && mode !== "From selling price") throw new Error("Reverse calculations require a positive cost.");
  return { price, cost, profit: price - cost, margin: price ? (price - cost) / price * 100 : null, markup: cost ? (price - cost) / cost * 100 : null };
}

export function splitBill(values: Record<string, string>) {
  const bill = cents(values.bill, "Bill");
  const fees = cents(values.fees || "0", "Additional charges");
  const people = numberIn(values.people, 1, 10000, "People", true);
  const tip = values.mode === "Percent of bill"
    ? Number((BigInt(bill) * BigInt(cents(values.tip, "Tip percentage")) + BigInt(5000)) / BigInt(10000))
    : cents(values.tip, "Fixed tip");
  if (values.mode === "Percent of bill") numberIn(Number(values.tip), 0, 100, "Tip percentage");
  const total = bill + fees + tip;
  const base = Math.floor(total / people), remainder = total % people;
  return { bill, fees, people, tip, total, base, remainder };
}

export function proportions(values: Record<string, string>) {
  const modes = ["Solve for A", "Solve for B", "Solve for C", "Solve for D"];
  const missing = modes.indexOf(values.mode);
  const terms = ["a", "b", "c", "d"];
  const parsed = terms.map((term, i) => i === missing || (values.mode === "Simplify A:B" && i > 1) ? 0 : numberIn(values[term], .000001, 1e12, term.toUpperCase(), values.mode === "Simplify A:B" && i < 2));
  const [a, b, c, d] = parsed;
  if (values.mode === "Simplify A:B") {
    let divisor = a, remainder = b;
    while (remainder) { const next = divisor % remainder; divisor = remainder; remainder = next; }
    return { label: "Simplified ratio", value: a / divisor + " : " + b / divisor };
  }
  if (missing < 0) throw new Error("Choose a proportion operation.");
  const answers = [b * c / d, a * d / c, a * d / b, b * c / a];
  return { label: terms[missing].toUpperCase(), value: Number(answers[missing].toPrecision(12)).toString() };
}

export function bodyFat(values: Record<string, string>) {
  const women = values.formula === "Women";
  const units = values.units === "Centimeters" ? 2.54 : 1;
  const dimension = (key: string, min: number, max: number) => numberIn(values[key], min * units, max * units, key) / units;
  const height = dimension("height", 36, 100);
  const neck = dimension("neck", 7, 30);
  const waist = dimension("waist", 15, 90);
  const hip = women ? dimension("hip", 20, 90) : 0;
  const circumference = waist + hip - neck;
  if (waist <= neck || circumference <= 0 || neck >= height || waist >= height * 1.6) throw new Error("Check the measurement locations, values and units.");
  const percentage = women
    ? 163.205 * Math.log10(circumference) - 97.684 * Math.log10(height) - 78.387
    : 86.010 * Math.log10(circumference) - 70.041 * Math.log10(height) + 36.76;
  if (percentage <= 0 || percentage >= 70) throw new Error("The measurements are outside the useful range of the estimate.");
  return percentage;
}

export function pace(values: Record<string, string>) {
  const [first, second, third] = values.elapsed.trim().split(":");
  if (!/^\d{1,4}$/.test(first) || !/^\d{2}$/.test(second ?? "") || (third !== undefined && !/^\d{2}$/.test(third)) || values.elapsed.trim().split(":").length > 3 ||
      Number(second) > 59 || Number(third ?? 0) > 59) throw new Error("Use MM:SS or HH:MM:SS for elapsed time.");
  const seconds = third === undefined ? Number(first) * 60 + Number(second) : Number(first) * 3600 + Number(second) * 60 + Number(third);
  if (!seconds) throw new Error("Elapsed time must be greater than zero.");
  const unit = values.unit === "Miles" ? 1.609344 : 1;
  const targetUnit = values.targetUnit === "Miles" ? 1.609344 : 1;
  const km = numberIn(values.distance, .001, 1_000_000, "Distance") * unit;
  const target = numberIn(values.target, .001, 1_000_000, "Target distance") * targetUnit;
  return { perKm: seconds / km, perMile: seconds * 1.609344 / km, kmh: 3600 * km / seconds,
    mph: 3600 * km / seconds / 1.609344, estimate: target * seconds / km };
}

export type Appliance = { name: string; watts: string; hours: string; count: string };
export function electricity(appliances: Appliance[], tariff: string, days: string) {
  if (!appliances.length || appliances.length > 30) throw new Error("Provide 1–30 appliances.");
  const cost = numberIn(tariff, 0, 10000, "Cost per kWh");
  const monthDays = numberIn(days, 1, 31, "Days in estimated month", true);
  const rows = appliances.map((appliance, i) => {
    const daily = numberIn(appliance.watts, 0, 1_000_000, "Power") / 1000 *
      numberIn(appliance.hours, 0, 24, "Daily use") * numberIn(appliance.count, 1, 10000, "Quantity", true);
    return { name: appliance.name.trim().slice(0, 60) || "Appliance " + (i + 1), daily, cost: daily * cost };
  });
  const daily = rows.reduce((sum, row) => sum + row.daily, 0);
  const annualCost = daily * 365 * cost;
  if (annualCost > Number.MAX_SAFE_INTEGER / 100) throw new Error("Annual cost exceeds the supported precision.");
  return { rows, daily, monthly: daily * monthDays, annual: daily * 365, dailyCost: daily * cost,
    monthlyCost: daily * monthDays * cost, annualCost };
}
