import { test, expect } from "@playwright/test";
import * as a from "../src/lib/calculators";
import * as b from "../src/lib/calculators-450";
import * as c from "../src/lib/calculators-500";
import * as d from "../src/lib/calculators-550";

// Fixed reference values in native units. Cent-denominated APIs return integers.
const checks: [string, () => number, number, number?][] = [
  ["percentage", () => a.percentage("Reverse percentage", 15, 12.5).value, 120],
  ["scientific", () => a.scientific("sin(pi/2)", false), 1, 1e-14],
  ["age", () => a.calendarAge("2024-02-29", "2025-02-28").totalDays, 365],
  ["emi", () => b.emiCalculator(1200, 12, 1).totalPayment, 144 / (1 - 1.01 ** -12), 1e-9],
  [
    "compound-interest",
    () => b.compoundInterest(1000, 12, 1, 12, 10).finalBalance,
    1000 * 1.01 ** 12 + (10 * (1.01 ** 12 - 1)) / 0.01,
    1e-9,
  ],
  ["bmi", () => b.bmiCalculator(72.5, 175, "metric").bmi, 72.5 / 3.0625, 1e-12],
  ["discount", () => b.discountCalculator(125, [20, 25], 8).total, 81],
  ["gst", () => b.gstCalculator(118, 18, "inclusive", "cgst-sgst").sgst, 9, 1e-12],
  ["date-difference", () => b.dateDifference("2023-12-31", "2024-03-01").hours, 61 * 24],
  ["fuel-cost", () => b.fuelCostCalculator(150, 15, 4.5, 4).tanks!, 3],
  ["simple-interest", () => b.simpleInterest(1e12, 0, 200).total, 1e12],
  ["loan-affordability", () => c.loanAffordability(100, 12, 1).totalInterest, 74.49],
  ["sip", () => c.sipCalculator(100, 1, 12).growth, 80.93],
  ["inflation", () => c.inflationCalculator(200, -5, 1).futureCost, 190],
  ["salary", () => c.salaryCalculator(52000, { deductionPercent: 10 }).estimatedNetMonthly, 3900],
  ["time-duration", () => c.timeDifference("23:59:59", "00:00:01", true).totalSeconds, 2],
  ["average", () => c.averageCalculator([1, 3, 9], [0, 1, 3]).weightedMean!, 7.5],
  [
    "calorie",
    () =>
      c.calorieCalculator({ sex: "female", age: 30, heightCm: 180, weightKg: 70, activity: "moderate" }).tdee,
    2347,
  ],
  [
    "mortgage",
    () => d.mortgage({ price: "1200", down: "0", rate: "0", months: "12", tax: "120" }).totalMonthly,
    11000,
  ],
  [
    "loan-prepayment",
    () =>
      d.loanPrepayment({ principal: "1200", months: "12", rate: "0", monthly: "100", from: "1" }).monthsSaved,
    6,
  ],
  [
    "savings-goal",
    () => d.savingsGoal({ target: "1300", initial: "100", months: "12", rate: "0" }).monthly,
    100,
  ],
  ["break-even", () => d.breakEven({ fixed: "100", variable: "4", price: "10" }).units!, 17],
  [
    "profit-margin-markup",
    () => d.profitMarkup({ mode: "From target margin", cost: "75", percentage: "25" }).price,
    10000,
  ],
  [
    "tip-bill-split",
    () => d.splitBill({ bill: "100", tip: "15", people: "3", mode: "Percent of bill" }).remainder,
    1,
  ],
  [
    "ratio-proportion",
    () => Number(d.proportions({ mode: "Solve for D", a: "3", b: "5", c: "12" }).value),
    20,
  ],
  [
    "body-fat-estimator",
    () => d.bodyFat({ formula: "Men", units: "Inches", height: "70", neck: "15", waist: "35" }),
    86.01 * Math.log10(20) - 70.041 * Math.log10(70) + 36.76,
    1e-10,
  ],
  [
    "pace",
    () =>
      d.pace({ distance: "1", unit: "Miles", target: "5", targetUnit: "Kilometers", elapsed: "08:00" }).kmh,
    12.07008,
    1e-10,
  ],
  [
    "electricity-cost",
    () => d.electricity([{ name: "lamp", watts: "50", hours: "5", count: "2" }], "0.2", "30").annualCost,
    36.5,
    1e-12,
  ],
];
for (const [name, calculate, expected, tolerance = 0] of checks) {
  const slug = name === "body-fat-estimator" ? name : name + "-calculator";
  test(slug + " raw reference", async ({}, info) => {
    const actual = calculate();
    expect(Number.isFinite(actual)).toBe(true);
    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
    await info.attach("reference", {
      body: JSON.stringify({ actual, expected, tolerance }),
      contentType: "application/json",
    });
  });
}
