import { expect, test } from "@playwright/test";
import { gotoTool } from "./readiness";

const cases = [
  { slug: "loan-prepayment-calculator", action: "Compare repayments", inputs: { "Outstanding principal": "1200", "Annual interest rate (%)": "0", "Remaining months": "12", "Monthly additional payment": "100" }, label: "Months saved", value: "6" },
  { slug: "savings-goal-calculator", action: "Calculate savings goal", inputs: { "Savings target": "1300", "Initial savings": "100", "Target duration (months)": "12", "Assumed annual return (%)": "0" }, label: "Required monthly contribution", value: "100.00" },
  { slug: "break-even-calculator", action: "Calculate break-even", inputs: { "Fixed costs": "100", "Variable cost per unit": "4", "Selling price per unit": "7" }, label: "Break-even units", value: "34" },
  { slug: "profit-margin-markup-calculator", action: "Calculate profit", inputs: {}, label: "Gross margin", value: "40.00%" },
  { slug: "tip-bill-split-calculator", action: "Split the bill", inputs: { "Bill amount": "1.05", "Additional charges": "0.01", "Tip value": "10", "Number of people": "4" }, label: "Rounded-up share (1)", value: "0.30" },
  { slug: "ratio-proportion-calculator", action: "Calculate ratio", inputs: { A: "36", B: "48" }, label: "Simplified ratio", value: "3 : 4" },
  { slug: "body-fat-estimator", action: "Estimate body fat", inputs: { "Standing height": "177.8", "Neck circumference": "38.1", "Waist or abdomen circumference": "86.36" }, label: "Estimated body fat", value: "18%" },
  { slug: "pace-calculator", action: "Calculate pace", inputs: {}, label: "Speed (km/h)", value: "12.00" },
];

for (const entry of cases) {
  test(entry.slug + " computes and clears an actual result", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await gotoTool(page, entry.slug);
    for (const [name, value] of Object.entries(entry.inputs)) if (value !== undefined) await page.getByLabel(name, { exact: true }).fill(value);
    await page.getByRole("button", { name: entry.action, exact: true }).click();
    const result = page.locator("dt").filter({ hasText: entry.label }).locator("..").locator("dd");
    await expect(result).toHaveText(entry.value);
    await page.getByRole("button", { name: "Copy output", exact: true }).click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(entry.label + "\t" + entry.value);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(result).toHaveCount(0);
  });
}

test("electricity calculator uses all appliance rows and removes an appliance", async ({ page }) => {
  await gotoTool(page, "electricity-cost-calculator");
  await page.getByRole("button", { name: "Add appliance" }).click();
  await page.getByRole("group", { name: "Appliance 1", exact: true }).getByLabel("Power (watts)").fill("300");
  await page.getByRole("group", { name: "Appliance 2", exact: true }).getByLabel("Hours per day").fill("5");
  await page.getByRole("button", { name: "Estimate electricity cost" }).click();
  await expect(page.locator("dt").filter({ hasText: "Monthly cost" }).locator("..").locator("dd")).toHaveText("12.00");
  await page.getByRole("button", { name: "Remove appliance 2" }).click();
  await expect(page.getByRole("group", { name: "Appliance 2", exact: true })).toHaveCount(0);
});

test("pomodoro follows the elapsed clock through pause, resume and a skipped tick", async ({ page }) => {
  await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
  await gotoTool(page, "pomodoro-timer");
  await page.getByLabel("Focus minutes", { exact: true }).fill("1");
  await page.getByLabel("Short break minutes", { exact: true }).fill("1");
  await page.getByLabel("Focus sessions", { exact: true }).fill("2");
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await page.clock.fastForward(18000);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  const timer = page.getByRole("timer");
  await expect(timer).toHaveText("00:42");
  await page.clock.fastForward(30000);
  await expect(timer).toHaveText("00:42");
  await page.getByRole("button", { name: "Resume", exact: true }).click();
  await page.clock.fastForward(45000);
  await expect(page.getByRole("status").filter({ hasText: "Short break" })).toBeVisible();
  await expect(timer).toHaveText("00:57");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await expect(timer).toHaveText("01:00");
});
