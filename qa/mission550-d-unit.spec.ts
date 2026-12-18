import { expect, test } from "@playwright/test";
import { bodyFat, breakEven, electricity, loanPrepayment, pace, profitMarkup, proportions, savingsGoal, splitBill } from "../src/lib/calculators-550";
import { pomodoroPhases, timerAt } from "../src/lib/pomodoro-550";

test("loan prepayment compares principal schedules with zero or fixed interest", () => {
  const input = { principal: "1200", rate: "0", months: "12", once: "", monthly: "100", from: "1" };
  const free = loanPrepayment(input);
  expect(free.monthsSaved).toBe(6);
  expect(free.interestSaved).toBe(0);
  const fixed = loanPrepayment({ ...input, principal: "100000", months: "360", rate: "4" });
  expect(fixed.interestSaved).toBeGreaterThan(1500000);
  expect(fixed.original.rows.reduce((sum, row) => sum + row.principal, 0)).toBe(fixed.revised.rows.reduce((sum, row) => sum + row.principal, 0));
});
test("required savings contributions use effective interest and cover the zero-rate case", () => {
  const input = { target: "1300", initial: "100", months: "12", rate: "0" };
  expect(savingsGoal(input).monthly).toBe(100);
  expect(savingsGoal({ ...input, rate: "12" }).monthly).toBeCloseTo(93.97, 1);
  expect(savingsGoal({ ...input, rate: "-5" }).projected).toBeGreaterThanOrEqual(1300);
});
test("break-even units round up and non-positive contribution is reported", () => {
  const input = { fixed: "100", price: "7", variable: "4", target: "10" };
  expect(breakEven(input)).toMatchObject({ contribution: 300, units: 34, revenue: 23800, targetUnits: 37 });
  expect(breakEven({ ...input, variable: "8" }).units).toBeNull();
});
test("gross margin and markup use different denominators, including reverse modes", () => {
  const input = { cost: "60", price: "100", mode: "From selling price", percentage: "40" };
  const direct = profitMarkup(input);
  expect(direct.profit).toBe(4000);
  expect(direct.margin).toBe(40);
  expect(direct.markup).toBeCloseTo(66.6667);
  expect(profitMarkup({ ...input, mode: "From target margin" }).price).toBe(10000);
  expect(profitMarkup({ ...input, mode: "From target markup" }).price).toBe(8400);
});
test("tip rounds half a cent up and exact remainder accounting preserves the total", () => {
  const result = splitBill({ bill: "1.05", fees: "0.01", tip: "10", mode: "Percent of bill", people: "4" });
  expect(result.tip).toBe(11);
  expect(result.remainder).toBe(1);
  expect(result.base * result.people + result.remainder).toBe(result.total);
  expect(() => splitBill({ bill: "5", fees: "", tip: "0", mode: "Fixed amount", people: "0" })).toThrow();
});
test("ratio simplifies by GCD and solves each missing proportion term", () => {
  expect(proportions({ a: "36", b: "48", mode: "Simplify A:B" }).value).toBe("3 : 4");
  const input = { a: "2", b: "3", c: "8", d: "12" };
  for (const [term, expected] of Object.entries(input)) {
    expect(proportions({ ...input, [term]: "", mode: "Solve for " + term.toUpperCase() }).value).toBe(expected);
  }
});
test("body-fat circumference result agrees across units and rejects impossible inputs", () => {
  const input = { formula: "Men", units: "Inches", height: "70", neck: "15", waist: "34", hip: "" };
  expect(bodyFat(input)).toBeCloseTo(17.55, 1);
  expect(bodyFat({ ...input, units: "Centimeters", height: "177.8", neck: "38.1", waist: "86.36" })).toBeCloseTo(bodyFat(input), 10);
  expect(() => bodyFat({ ...input, waist: "14" })).toThrow();
});
test("pace conversions preserve the exact mile-to-kilometer relationship", () => {
  const result = pace({ distance: "5", unit: "Kilometers", elapsed: "25:00", target: "10", targetUnit: "Kilometers" });
  expect(result.perKm).toBe(300);
  expect(result.perMile).toBeCloseTo(482.8032, 5);
  expect(result.kmh).toBe(12);
  expect(result.estimate).toBe(3000);
  expect(() => pace({ distance: "0", unit: "Miles", elapsed: "25:00", target: "10", targetUnit: "Kilometers" })).toThrow();
});
test("electricity totals usage from multiple appliances", () => {
  const result = electricity([{ name: "A", watts: "1000", hours: "2", count: "1" }, { name: "B", watts: "100", hours: "10", count: "2" }], "0.20", "30");
  expect(result.daily).toBe(4);
  expect(result.monthly).toBe(120);
  expect(result.annual).toBe(1460);
  expect(result.monthlyCost).toBe(24);
});
test("pomodoro elapsed time carries overshoot into later phases", () => {
  const phases = pomodoroPhases(1, 1, 2, 2);
  const state = { phase: 0, deadline: 60000, remaining: 60000 };
  expect(timerAt(state, phases, 150000)).toEqual({ phase: 2, deadline: 180000, remaining: 30000 });
  expect(timerAt(state, phases, 400000)).toEqual({ phase: 4, deadline: null, remaining: 0 });
  expect(timerAt({ ...state, deadline: null }, phases, 400000).remaining).toBe(60000);
});
