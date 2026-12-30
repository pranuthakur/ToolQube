/** Financial, health and date calculators for Mission 450. Pure functions with
 *  explicit formulas; results are estimates, not financial or medical advice. */

const DAY_MS = 86_400_000;

function num(value: number, label: string, min?: number, max?: number) {
  if (!Number.isFinite(value) || (min !== undefined && value < min) || (max !== undefined && value > max)) {
    throw new Error("Enter a valid " + label + (min !== undefined ? " of at least " + min : "") + (max !== undefined ? " up to " + max : "") + ".");
  }
  return value;
}

export function emiCalculator(principal: number, annualRatePercent: number, years: number) {
  num(principal, "loan amount", 0.01, 1e12);
  num(annualRatePercent, "annual interest rate", 0, 100);
  num(years, "loan term in years", 0.01, 100);
  const months = Math.round(years * 12);
  if (months < 1) throw new Error("Enter a loan term of at least one monthly payment.");
  const monthlyRate = annualRatePercent / 100 / 12;
  const emi = monthlyRate === 0 ? principal / months
    : principal * monthlyRate / -Math.expm1(-months * Math.log1p(monthlyRate));
  const totalPayment = emi * months;
  const totalInterest = totalPayment - principal;
  const schedule: Array<{ month: number; payment: number; principal: number; interest: number; balance: number }> = [];
  let balance = principal;
  for (let month = 1; month <= months && schedule.length < 600; month++) {
    const interest = balance * monthlyRate;
    const principalPaid = emi - interest;
    balance = Math.max(0, balance - principalPaid);
    schedule.push({ month, payment: emi, principal: principalPaid, interest, balance });
  }
  return {
    emi, months, totalPayment, totalInterest,
    firstPayment: schedule[0]?.payment ?? 0,
    lastPayment: schedule[schedule.length - 1]?.payment ?? 0,
    schedule,
  };
}

export function compoundInterest(principal: number, annualRatePercent: number, years: number, compoundsPerYear: number, monthlyContribution = 0) {
  num(principal, "principal", 0, 1e12);
  num(annualRatePercent, "annual interest rate", -100, 100);
  num(years, "duration in years", 0.01, 100);
  num(compoundsPerYear, "compounding frequency", 1, 365);
  num(monthlyContribution, "monthly contribution", -1e9, 1e9);
  const periods = Math.round(years * compoundsPerYear);
  if (periods > 100000) throw new Error("The calculation exceeds 100,000 compounding periods.");
  const rate = annualRatePercent / 100 / compoundsPerYear;
  // Contributions are applied at each compounding period boundary, prorated monthly.
  const contributionPerPeriod = monthlyContribution * (12 / compoundsPerYear);
  let balance = principal;
  for (let i = 0; i < periods; i++) {
    balance = balance * (1 + rate) + contributionPerPeriod;
    if (!Number.isFinite(balance) || Math.abs(balance) > 1e15) throw new Error("The result exceeds the supported numeric range.");
  }
  const contributed = contributionPerPeriod * periods;
  return {
    finalBalance: balance,
    totalContributed: principal + contributed,
    interestEarned: balance - principal - contributed,
    periods,
    effectiveAnnualRate: Math.pow(1 + rate, compoundsPerYear) - 1,
  };
}

export function bmiCalculator(weight: number, height: number, unitSystem: "metric" | "imperial") {
  let kg: number, meters: number;
  if (unitSystem === "metric") {
    num(weight, "weight in kilograms", 20, 500);
    num(height, "height in centimeters", 100, 250);
    kg = weight; meters = height / 100;
  } else {
    num(weight, "weight in pounds", 44, 1100);
    num(height, "height in inches", 39, 100);
    kg = weight * 0.45359237; meters = height * 0.0254;
  }
  const bmi = kg / (meters * meters);
  const category = bmi < 18.5 ? "Underweight" : bmi < 25 ? "Normal range" : bmi < 30 ? "Overweight" : "Obese";
  return { bmi, category, kg, meters };
}

export function discountCalculator(price: number, discounts: number[], taxPercent = 0) {
  num(price, "original price", 0.01, 1e9);
  if (!Array.isArray(discounts) || discounts.length < 1 || discounts.length > 5) throw new Error("Provide 1–5 sequential discounts.");
  discounts.forEach((d, i) => num(d, "discount " + (i + 1), 0, 99.999));
  num(taxPercent, "tax rate", 0, 100);
  let current = price;
  const steps = discounts.map((d) => {
    const saved = current * d / 100;
    current -= saved;
    return { discount: d, saved, runningTotal: current };
  });
  const subtotal = current;
  const tax = subtotal * taxPercent / 100;
  return { original: price, steps, subtotal, tax, total: subtotal + tax, totalSaved: price - subtotal };
}

export function gstCalculator(amount: number, ratePercent: number, mode: "exclusive" | "inclusive", kind: "cgst-sgst" | "igst") {
  num(amount, "amount", 0.01, 1e12);
  num(ratePercent, "GST rate", 0, 100);
  const rate = ratePercent / 100;
  let base: number, gst: number;
  if (mode === "exclusive") { base = amount; gst = base * rate; }
  else { gst = amount * rate / (1 + rate); base = amount - gst; }
  const half = gst / 2;
  return {
    base, gst, total: base + gst,
    cgst: kind === "cgst-sgst" ? half : 0,
    sgst: kind === "cgst-sgst" ? half : 0,
    igst: kind === "igst" ? gst : 0,
  };
}

export function dateDifference(startValue: string, endValue: string, options: { inclusive?: boolean; weekdaysOnly?: boolean } = {}) {
  const parse = (value: string, label: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) throw new Error("Enter " + label + " as YYYY-MM-DD.");
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    if (date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[3])) {
      throw new Error("Enter a valid calendar date for " + label + ".");
    }
    return date;
  };
  const start = parse(startValue, "start date");
  const end = parse(endValue, "end date");
  if (end < start) throw new Error("The end date must be on or after the start date.");
  const days = Math.round((end.getTime() - start.getTime()) / DAY_MS) + (options.inclusive ? 1 : 0);
  let weekdays = 0;
  if (options.weekdaysOnly) {
    const cursor = new Date(start);
    const last = new Date(end);
    for (; options.inclusive ? cursor <= last : cursor < last; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      const day = cursor.getUTCDay();
      if (day !== 0 && day !== 6) weekdays++;
    }
  }
  // Calendar breakdown using whole months and remaining days.
  let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
  const anchor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0)).getUTCDate();
  anchor.setUTCDate(Math.min(start.getUTCDate(), lastDay));
  if (anchor > end) {
    months--;
    anchor.setUTCDate(1);
    anchor.setUTCMonth(anchor.getUTCMonth() - 1);
    const previousLast = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 0));
    anchor.setUTCDate(Math.min(start.getUTCDate(), previousLast.getUTCDate()));
  }
  const remainingDays = Math.round((end.getTime() - anchor.getTime()) / DAY_MS) + (options.inclusive ? 1 : 0);
  const years = Math.floor(months / 12);
  return {
    days,
    weekdays: options.weekdaysOnly ? weekdays : undefined,
    years, months: months % 12, remainingDays,
    weeks: Math.floor(days / 7),
    hours: days * 24,
  };
}

export function fuelCostCalculator(distance: number, efficiency: number, pricePerUnit: number, tankCapacity?: number) {
  num(distance, "distance", 0, 1e7);
  num(efficiency, "fuel efficiency", 0.1, 200);
  num(pricePerUnit, "fuel price", 0, 1e6);
  const unitsConsumed = distance / efficiency;
  const cost = unitsConsumed * pricePerUnit;
  const tanks = tankCapacity && tankCapacity > 0 ? Math.ceil(unitsConsumed / tankCapacity) : undefined;
  return { unitsConsumed, cost, tanks };
}

export function simpleInterest(principal: number, annualRatePercent: number, years: number) {
  num(principal, "principal", 0, 1e12);
  num(annualRatePercent, "annual interest rate", -100, 100);
  num(years, "time in years", 0, 200);
  const interest = principal * annualRatePercent / 100 * years;
  return { interest, total: principal + interest };
}
