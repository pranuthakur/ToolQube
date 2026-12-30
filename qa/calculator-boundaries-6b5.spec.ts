import { test, expect } from "@playwright/test";
import { emiCalculator, dateDifference, compoundInterest } from "../src/lib/calculators-450";
import {
  loanAffordability,
  sipCalculator,
  averageCalculator,
  addDurations,
} from "../src/lib/calculators-500";

test("emi-calculator rejects terms rounding to no payments", () => {
  expect(() => emiCalculator(1000, 0, 0.01)).toThrow(/month/i);
});
test("emi-calculator tiny positive rates converge to zero rate", () => {
  expect(emiCalculator(1200, 1e-15, 1).emi).toBeCloseTo(100, 9);
});
test("loan-affordability-calculator tiny rates preserve principal", () => {
  expect(loanAffordability(100, 1e-15, 1).principal).toBe(1200);
});
test("sip-calculator tiny rates preserve deposits", () => {
  expect(sipCalculator(100, 1, 1e-15).futureValue).toBe(1200);
});
test("date-difference-calculator counts weekdays over the selected interval", () => {
  expect(dateDifference("2024-01-01", "2024-01-02", { weekdaysOnly: true }).weekdays).toBe(1);
  expect(dateDifference("2024-01-01", "2024-01-02", { weekdaysOnly: true, inclusive: true }).weekdays).toBe(
    2,
  );
});
test("date-difference-calculator clamps month end after borrowing", () => {
  expect(dateDifference("2024-01-31", "2024-03-15")).toMatchObject({ months: 1, remainingDays: 15 });
});
test("time-duration-calculator rejects malformed duration fields", () => {
  for (const s of ["1::2", "1:2:3:4", "1:99", "1:02:60"]) expect(() => addDurations([s])).toThrow();
});
test("average-calculator rejects overflowing results", () => {
  expect(() => averageCalculator([1e308, 1e308])).toThrow();
  expect(() => averageCalculator([1e308], [100])).toThrow();
});
test("compound-interest-calculator rejects overflow in either direction", () => {
  expect(() => compoundInterest(0, 100, 100, 12, -1e9)).toThrow();
});
test("compound-interest-calculator contribution totals match rounded periods", () => {
  const result = compoundInterest(100, 0, 1.25, 2, 10);
  expect(result.periods).toBe(3);
  expect(result.finalBalance).toBe(280);
  expect(result.totalContributed).toBe(280);
  expect(result.interestEarned).toBe(0);
});
