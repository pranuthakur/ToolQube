import { expect } from "@playwright/test";
import { test, fill, btn, copy, download, evidence } from "./phase6b5";

type Inputs = (string | null)[];
type Example = [Inputs, string];
type Case = [string, string, string, Inputs, Example, Example, string];
const fat = (waist: number) =>
  Math.round(86.01 * Math.log10((waist - 40) / 2.54) - 70.041 * Math.log10(180 / 2.54) + 36.76) + "%";
const cases: Case[] = [
  [
    "emi",
    "Calculate EMI",
    "Monthly EMI",
    ["0"],
    [["1200", "0", "1"], "100"],
    [["1200", "12", "1"], "106.62"],
    "Monthly annuity, 12 payments, annual nominal rate divided by 12",
  ],
  [
    "compound-interest",
    "",
    "Final balance",
    ["-1"],
    [["1000", "10", "2", "1", "0"], "1,210"],
    [["1000", "0", "1", "12", "10"], "1,120"],
    "Principal times compound factor plus end-period deposits",
  ],
  [
    "bmi",
    "",
    "BMI",
    ["metric", "0"],
    [["metric", "100", "200"], "25.0"],
    [["imperial", "154", "70"], "22.1"],
    "kg / m squared, 0.45359237 kg/lb and 0.0254 m/in",
  ],
  [
    "discount",
    "",
    "Final price",
    ["100", "101"],
    [["100", "20,10", "10"], "79.2"],
    [["200", "50", "0"], "100"],
    "Successive discount factors, then tax",
  ],
  [
    "gst",
    "",
    "GST amount",
    ["-1"],
    [["100", "18", "exclusive", "cgst-sgst"], "18"],
    [["105", "5", "inclusive", "igst"], "5"],
    "Exclusive base times rate or inclusive gross minus base",
  ],
  [
    "date-difference",
    "Calculate difference",
    "Total days",
    ["2024-03-01", "2024-02-29"],
    [["2024-02-28", "2024-03-01"], "2"],
    [["2024-12-31", "2024-12-31"], "0"],
    "UTC elapsed days excluding end",
  ],
  [
    "fuel-cost",
    "",
    "Estimated cost",
    ["100", "0"],
    [["150", "15", "4.5", "5"], "45"],
    [["100", "20", "3"], "15"],
    "Distance / efficiency times price",
  ],
  [
    "simple-interest",
    "",
    "Simple interest",
    ["-1"],
    [["1000", "5", "1.5"], "75"],
    [["1000", "-2", "1"], "-20"],
    "Principal times annual rate times years",
  ],
  [
    "loan-affordability",
    "Calculate affordability",
    "Affordable principal",
    ["0"],
    [["100", "0", "1"], "1,200"],
    [["100", "12", "1"], "1,125.51"],
    "Present value of end-of-month payments",
  ],
  [
    "sip",
    "Project SIP",
    "Estimated maturity value",
    ["0"],
    [["100", "1", "0"], "1,200"],
    [["100", "1", "12"], "1,280.93"],
    "Start-of-month deposits compounded monthly",
  ],
  [
    "inflation",
    "Calculate",
    "Equivalent cost in the future",
    ["0"],
    [["100", "10", "2"], "121"],
    [["200", "-5", "1"], "190"],
    "Amount times annual growth factor to duration",
  ],
  [
    "salary",
    "Convert salary",
    "Hourly gross",
    ["52000", "0"],
    [["52000", "40", "5", "10"], "25"],
    [["52000", "20", "5", "0"], "50"],
    "Annual gross / 52 / weekly hours",
  ],
  [
    "time-duration",
    "Calculate",
    "Elapsed time",
    [null, "20:00", "10:00"],
    [[null, "09:00", "11:30"], "2h 30m 00s"],
    [[null, "01:00", "01:45"], "0h 45m 00s"],
    "Same-day end minus start in seconds",
  ],
  [
    "average",
    "Calculate statistics",
    "Mean",
    ["bad"],
    [["-2 0 2.75"], "0.25"],
    [["10,20,30"], "20"],
    "Sum / count",
  ],
  [
    "calorie",
    "Estimate calories",
    "Basal metabolic rate (BMR)",
    [null, null, "10"],
    [["metric", "male", "30", "180", "70"], "1,680 kcal/day"],
    [["metric", "female", "30", "180", "70"], "1,514 kcal/day"],
    "Mifflin-St Jeor 10W + 6.25H - 5A + sex constant",
  ],
  [
    "mortgage",
    "Calculate mortgage",
    "Monthly total",
    ["bad"],
    [["1200", "0", "0", "12", "120", "0"], "110.00"],
    [["2400", "0", "0", "12", "0", "0"], "200.00"],
    "Zero-rate loan divided by months plus prorated tax",
  ],
  [
    "loan-prepayment",
    "Compare repayments",
    "Months saved",
    ["bad"],
    [["1200", "0", "12", "0", "100", "1"], "6"],
    [["1200", "0", "12", "0", "200", "1"], "8"],
    "Zero-rate repayment with extra monthly principal",
  ],
  [
    "savings-goal",
    "Calculate savings goal",
    "Required monthly contribution",
    ["bad"],
    [["1200", "0", "12", "0"], "100.00"],
    [["2400", "0", "12", "0"], "200.00"],
    "Remaining target / months at zero return",
  ],
  [
    "break-even",
    "Calculate break-even",
    "Break-even units",
    ["bad"],
    [["100", "4", "10"], "17"],
    [["90", "4", "10"], "15"],
    "Ceiling of fixed costs / contribution margin",
  ],
  [
    "profit-margin-markup",
    "Calculate profit",
    "Gross profit",
    [null, "bad"],
    [[null, "60", "100"], "40.00"],
    [[null, "85", "100"], "15.00"],
    "Sale price minus cost",
  ],
  [
    "tip-bill-split",
    "Split the bill",
    "Total",
    ["bad"],
    [["100", "0", null, "15", "3"], "115.00"],
    [["120", "0", null, "10", "2"], "132.00"],
    "Bill plus percent tip",
  ],
  [
    "ratio-proportion",
    "Calculate ratio",
    "Simplified ratio",
    [null, "", "0"],
    [[null, "12", "18"], "2 : 3"],
    [[null, "15", "20"], "3 : 4"],
    "Reduce by greatest common divisor",
  ],
  [
    "body-fat-estimator",
    "Estimate body fat",
    "Estimated body fat",
    [null, null, ""],
    [[null, null, "180", "40", "90"], fat(90)],
    [[null, null, "180", "40", "95"], fat(95)],
    "Adult male circumference log equation with inch inputs",
  ],
  [
    "pace",
    "Calculate pace",
    "Pace per kilometer",
    ["0"],
    [["5", null, "25:00"], "0h 05m 00s"],
    [["5", null, "30:00"], "0h 06m 00s"],
    "Elapsed seconds / kilometers",
  ],
  [
    "electricity-cost",
    "Estimate electricity cost",
    "Monthly cost",
    ["Lamp", "100", "25"],
    [["Lamp", "100", "5", "2", "0.2", "30"], "6.00"],
    [["Lamp", "200", "5", "2", "0.2", "30"], "12.00"],
    "Watts / 1000 times hours, quantity, days and tariff",
  ],
  [
    "percentage",
    "Calculate",
    "",
    ["Reverse percentage", "10", "0"],
    [["Percentage increase", "100", "20"], "120"],
    [["Percentage decrease", "100", "20"], "80"],
    "Base times one plus or minus percentage",
  ],
  [
    "scientific",
    "Calculate",
    "",
    ["1/0"],
    [["2+3*4"], "14"],
    [["sqrt(16)+2^3"], "12"],
    "Precedence, powers and square root",
  ],
  [
    "age",
    "Calculate age",
    "",
    ["2025-01-01", "2024-01-01"],
    [["2000-02-29", "2024-02-29"], "24 years, 0 months, 0 days"],
    [["2023-12-31", "2024-01-01"], "0 years, 0 months, 1 days"],
    "Calendar anniversaries and residual days",
  ],
];
for (const [id, action, label, bad, a, b, method] of cases) {
  const slug = id === "body-fat-estimator" ? id : id + "-calculator";
  test(slug + " independent values", async ({ page, open }) => {
    await page.clock.setFixedTime(new Date("2024-03-01T00:00:00+05:30"));
    const r = await open(slug),
      result = r.locator('dl,pre[aria-label="Output"]').first();
    const run = async () => {
      if (action) await btn(r, action).click();
    };
    await fill(r, bad);
    await run();
    await expect(r.locator("[role=alert],input:invalid,textarea:invalid").first()).toBeVisible();
    await expect(result).toHaveCount(0);
    for (const [inputs, expected] of [a, a, b]) {
      await fill(r, inputs);
      await run();
      await expect(result).toBeVisible();
      const actual = (await result.innerText()).replace(/\r/g, "");
      expect(actual).not.toMatch(/NaN|Infinity|undefined/);
      const pairs = await r
        .locator("dt")
        .evaluateAll((nodes) => nodes.map((el) => [el.textContent, el.nextElementSibling?.textContent]));
      expect(label ? Object.fromEntries(pairs)[label] : actual.split("\n")[0]).toBe(expected);
      await evidence({ method, inputs, expected, label, actual, bad });
      const c = btn(r, "Copy output");
      if (await c.count()) await copy(page, c, label ? pairs.map((v) => v.join("\t")).join("\n") : actual);
      const d = r.getByTestId("result-download");
      if (await d.count()) {
        const csv = await download(page, d);
        expect(csv.split(/\r?\n/)[0]).toMatch(/^month,/);
        expect(csv).toContain(inputs[0] === "2400" ? "200.00" : "100.00");
      }
    }
    if (await btn(r, "Reset").count()) {
      await btn(r, "Reset").click();
      await expect(result).toHaveCount(0);
    } else {
      await r.locator("input:not([type=checkbox]),textarea").first().fill("");
      await expect(result).toHaveCount(0);
      await run();
      await expect(r.locator("[role=alert],input:invalid,textarea:invalid").first()).toBeVisible();
    }
  });
}
