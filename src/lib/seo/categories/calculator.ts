import type { ToolSeoContent } from "../tool-seo-types";

export const CALCULATOR_SEO: Record<string, ToolSeoContent> = {
  "percentage-calculator": {
    seoTitle: "Percentage Calculator — Percent of, Change & Reverse",
    metaDescription: "Calculate percentages, percentage change, difference and reverse percentages — press Calculate to get results.",
    introduction: "Percentage Calculator handles the common percent calculations — percent of a number, percentage increase or decrease, percentage difference and reverse percentages — press Calculate to compute each result.",
    howToUse: [
      "Choose the calculation type you need.",
      "Enter the required values.",
      "Press Calculate to compute the result.",
    ],
    useCases: [
      "Find what percent one number is of another",
      "Calculate percentage increase or decrease",
      "Work out discounts and reverse percentages",
    ],
    faqs: [
      { q: "What calculations are supported?", a: "Percent of a number, percentage change, percentage difference and reverse percentages." },
      { q: "How do I get a result?", a: "Enter both values and press Calculate — results are computed on demand, not updated as you type." },
    ],
  },
  "scientific-calculator": {
    seoTitle: "Scientific Calculator — Powers, Roots, Trig & Logs",
    metaDescription: "Evaluate mathematical expressions with powers, roots, trigonometry and logarithms — a full scientific calculator online.",
    introduction: "Scientific Calculator evaluates mathematical expressions with advanced functions — powers, roots, trigonometry and logarithms — for engineering, homework and technical calculations.",
    howToUse: [
      "Enter your expression using the calculator keys.",
      "Use function keys for powers, roots, trig and logs.",
      "Review the computed result.",
      "Clear and start a new calculation.",
    ],
    useCases: [
      "Solve engineering calculations",
      "Evaluate trigonometric expressions",
      "Work through math homework problems",
    ],
    faqs: [
      { q: "What functions are available?", a: "Powers, roots, trigonometric functions and logarithms." },
      { q: "Can I enter expressions?", a: "Yes — enter full mathematical expressions, not just single operations." },
    ],
  },
  "age-calculator": {
    seoTitle: "Age Calculator — Years, Months, Days & Birthday",
    metaDescription: "Calculate exact age in years, months and days plus days lived and next birthday — precise age calculation online.",
    introduction: "Age Calculator computes your exact age — in years, months and days — along with total days lived and countdown to your next birthday, based on your birth date.",
    howToUse: [
      "Enter your date of birth.",
      "Optionally enter a target date.",
      "Read your age in years, months and days.",
      "Check total days lived and next birthday.",
    ],
    useCases: [
      "Calculate exact age for forms",
      "Find days lived since birth",
      "Count down to a birthday",
    ],
    faqs: [
      { q: "How precise is the result?", a: "Age is calculated in years, months and days." },
      { q: "Can I calculate age at a past date?", a: "Yes — enter a target date to see age at that point." },
    ],
  },
  "emi-calculator": {
    seoTitle: "EMI Calculator — Loan Installments & Amortization",
    metaDescription: "Calculate monthly loan EMI, total interest and a full amortization schedule — plan loan repayments online.",
    introduction: "EMI Calculator computes your monthly loan installment (EMI) along with total interest payable — and generates a full amortization schedule showing principal and interest per payment.",
    howToUse: [
      "Enter the loan amount (principal).",
      "Set the interest rate and loan tenure.",
      "Review the installment amount.",
      "Check the amortization schedule and total interest.",
    ],
    useCases: [
      "Estimate monthly loan payments",
      "Plan loan repayment schedules",
      "Compare loan tenures by EMI",
      "Plan extra payments with [Loan Prepayment Calculator](/tools/loan-prepayment-calculator) or compare mortgages with [Mortgage Calculator](/tools/mortgage-calculator).",
    ],
    limitations: "Uses a standard reducing-balance formula; actual lender terms may vary.",
    faqs: [
      { q: "What does EMI stand for?", a: "Equated Monthly Installment — the fixed monthly loan payment." },
      { q: "Does it show the schedule?", a: "Yes — a full amortization schedule breaks down each payment." },
    ],
  },
  "mortgage-calculator": {
    seoTitle: "Mortgage Calculator — Monthly Payment & Amortization",
    metaDescription: "Estimate monthly mortgage payments with principal, interest, tax and insurance plus an amortization schedule — plan home loans.",
    introduction: "Mortgage Calculator estimates your monthly mortgage payment — including principal, interest, property tax and insurance — and generates an amortization schedule showing how each payment splits over the loan term.",
    howToUse: [
      "Enter the home price and down payment.",
      "Set the interest rate and loan term.",
      "Add annual property tax and insurance if applicable.",
      "Review the monthly payment and amortization schedule.",
    ],
    useCases: [
      "Estimate monthly mortgage payments",
      "Compare loan terms and down payments",
      "See how much interest a mortgage costs",
      "Compare loan tenures with [EMI Calculator](/tools/emi-calculator) or estimate the maximum loan with [Loan Affordability Calculator](/tools/loan-affordability-calculator).",
    ],
    limitations: "An estimate — actual payments depend on lender terms, PMI, points and rate changes.",
    faqs: [
      { q: "Does it include taxes and insurance?", a: "Yes — optional property tax and insurance amounts can be added." },
      { q: "Does it show the payment breakdown?", a: "Yes — an amortization schedule shows principal vs interest per payment." },
      { q: "Is the payment guaranteed?", a: "No — it's an estimate based on your inputs." },
    ],
  },
  "compound-interest-calculator": {
    seoTitle: "Compound Interest Calculator — Growth Projections",
    metaDescription: "Project compound growth with compounding frequency and recurring contributions — see interest earned over time.",
    introduction: "Compound Interest Calculator projects investment growth over time — with compounding frequency options and support for recurring contributions — showing final value and total interest earned.",
    howToUse: [
      "Enter the principal amount.",
      "Set the annual interest rate and time period.",
      "Choose compounding frequency.",
      "Optionally add recurring contributions.",
      "Review projected value and interest earned.",
    ],
    useCases: [
      "Project savings growth",
      "Estimate investment returns",
      "See how compounding affects savings",
      "Plan recurring investments with [SIP Calculator](/tools/sip-calculator) or a savings target with [Savings Goal Calculator](/tools/savings-goal-calculator).",
    ],
    faqs: [
      { q: "What compounding frequencies are supported?", a: "Common frequencies like monthly, quarterly and annually." },
      { q: "Can I add regular deposits?", a: "Yes — recurring contributions are supported." },
    ],
  },
  "bmi-calculator": {
    seoTitle: "BMI Calculator — Body Mass Index Metric & Imperial",
    metaDescription: "Calculate body mass index in metric or imperial units with adult reference categories — quick BMI check online.",
    introduction: "BMI Calculator computes your Body Mass Index from height and weight — in either metric or imperial units — with adult reference categories for interpreting the result.",
    howToUse: [
      "Choose metric or imperial units.",
      "Enter your height and weight.",
      "Read your BMI value.",
      "Check the reference category.",
    ],
    useCases: [
      "Calculate BMI quickly",
      "Check weight status category",
      "Track BMI changes over time",
      "Estimate daily calories with [Calorie Calculator](/tools/calorie-calculator) or body fat with [Body Fat Estimator](/tools/body-fat-estimator).",
    ],
    limitations: "BMI is a general screening measure and does not account for muscle mass, age or other individual factors.",
    faqs: [
      { q: "Which units are supported?", a: "Both metric (kg/cm) and imperial (lb/ft-in)." },
      { q: "Is BMI accurate for everyone?", a: "It's a screening measure — athletes and older adults may need other assessments." },
    ],
  },
  "discount-calculator": {
    seoTitle: "Discount Calculator — Sequential Discounts & Tax",
    metaDescription: "Apply single or sequential discounts with optional tax and a savings breakdown — calculate sale prices online.",
    introduction: "Discount Calculator applies percentage discounts to prices — supporting multiple sequential discounts and optional tax — with a clear breakdown of savings.",
    howToUse: [
      "Enter the original price.",
      "Add one or more discount percentages.",
      "Optionally add tax rate.",
      "Review final price and total savings.",
    ],
    useCases: [
      "Calculate sale prices",
      "Apply stacked discounts",
      "Find total savings on purchases",
    ],
    faqs: [
      { q: "Can I apply multiple discounts?", a: "Yes — sequential discounts are applied in order." },
      { q: "Does it handle tax?", a: "Yes — an optional tax rate can be added." },
    ],
  },
  "gst-calculator": {
    seoTitle: "GST Calculator — Inclusive & Exclusive GST Amounts",
    metaDescription: "Calculate GST-inclusive or exclusive amounts with CGST/SGST or IGST breakdowns — Indian GST tax math online.",
    introduction: "GST Calculator computes Goods and Services Tax amounts — for GST-inclusive or exclusive prices — with CGST/SGST or IGST breakdowns for Indian tax calculations.",
    howToUse: [
      "Enter the amount.",
      "Choose whether GST is inclusive or exclusive.",
      "Set the GST rate.",
      "Review the tax breakdown (CGST/SGST or IGST).",
    ],
    useCases: [
      "Calculate GST on invoices",
      "Break down CGST/SGST components",
      "Find GST-exclusive prices",
    ],
    faqs: [
      { q: "What's the difference between inclusive and exclusive?", a: "Inclusive prices already contain GST; exclusive adds GST on top." },
      { q: "Does it show CGST/SGST split?", a: "Yes — intrastate splits into CGST+SGST, interstate shows IGST." },
    ],
  },
  "date-difference-calculator": {
    seoTitle: "Date Difference Calculator — Days Between Dates",
    metaDescription: "Calculate calendar and elapsed days between two dates with weekday and inclusive options — date math online.",
    introduction: "Date Difference Calculator finds the number of days between two dates — offering calendar day counts, elapsed days, weekday details and inclusive counting options.",
    howToUse: [
      "Enter the start and end dates.",
      "Choose calendar or elapsed-day counting.",
      "Toggle weekday or inclusive options.",
      "Read the day difference.",
    ],
    useCases: [
      "Count days between dates",
      "Calculate project durations",
      "Find days until an event",
    ],
    faqs: [
      { q: "What's the difference between calendar and elapsed days?", a: "Calendar counts dates inclusive of boundaries; elapsed counts 24-hour periods." },
      { q: "Can I include both start and end dates?", a: "Yes — inclusive counting is an option." },
    ],
  },
  "fuel-cost-calculator": {
    seoTitle: "Fuel Cost Calculator — Trip Fuel & Cost Estimate",
    metaDescription: "Estimate trip fuel consumption and cost from distance, efficiency and fuel price — plan travel expenses online.",
    introduction: "Fuel Cost Calculator estimates fuel needed and cost for a trip — based on distance, vehicle efficiency (mileage) and current fuel price — for budgeting travel.",
    howToUse: [
      "Enter the trip distance.",
      "Set your vehicle's fuel efficiency.",
      "Enter the fuel price per unit.",
      "Review estimated fuel needed and total cost.",
    ],
    useCases: [
      "Budget fuel for road trips",
      "Compare vehicle running costs",
      "Estimate commute fuel expenses",
    ],
    faqs: [
      { q: "What units does it use?", a: "Supports common distance and fuel efficiency units." },
      { q: "Is the estimate accurate?", a: "It's an estimate based on your inputs — actual consumption varies." },
    ],
  },
  "simple-interest-calculator": {
    seoTitle: "Simple Interest Calculator — Interest & Total Repayment",
    metaDescription: "Calculate simple interest and total repayment for principal, rate and time — straightforward loan math online.",
    introduction: "Simple Interest Calculator computes interest on a principal amount — based on rate and time — showing both the interest earned and total repayment amount.",
    howToUse: [
      "Enter the principal amount.",
      "Set the annual interest rate.",
      "Enter the time period.",
      "Review interest and total repayment.",
    ],
    useCases: [
      "Calculate simple loan interest",
      "Estimate short-term borrowing costs",
      "Learn basic interest math",
    ],
    faqs: [
      { q: "How is it different from compound interest?", a: "Simple interest doesn't earn interest on interest — it's linear." },
      { q: "What time units are supported?", a: "Common units like years, months or days." },
    ],
  },
  "loan-affordability-calculator": {
    seoTitle: "Loan Affordability Calculator — Max Loan Estimate",
    metaDescription: "Estimate maximum affordable loan principal from monthly budget, interest rate and term — check borrowing capacity.",
    introduction: "Loan Affordability Calculator estimates the maximum loan principal you could afford — based on your monthly budget, interest rate and loan term — helping you gauge borrowing capacity.",
    howToUse: [
      "Enter your available monthly payment budget.",
      "Set the expected interest rate.",
      "Choose the loan term.",
      "Read the estimated maximum principal.",
    ],
    useCases: [
      "Estimate how much house you can afford",
      "Check borrowing capacity before applying",
      "Plan loan amounts within budget",
    ],
    limitations: "An estimate only — lenders consider many other factors like credit score and existing debts.",
    faqs: [
      { q: "Is this a guaranteed loan amount?", a: "No — it's an estimate; actual approval depends on lender criteria." },
      { q: "Does it include taxes or fees?", a: "The calculation focuses on principal, rate and term." },
    ],
  },
  "sip-calculator": {
    seoTitle: "SIP Calculator — Mutual Fund Investment Growth",
    metaDescription: "Project mutual fund SIP growth with invested amount, expected returns and a visual growth bar — plan investments.",
    introduction: "SIP Calculator projects the growth of a Systematic Investment Plan — computing invested amount versus returns over time with a visual growth bar for mutual fund planning.",
    howToUse: [
      "Enter the monthly SIP amount.",
      "Set the expected annual return.",
      "Choose the investment duration.",
      "Review projected corpus and growth bar.",
    ],
    useCases: [
      "Plan mutual fund SIP investments",
      "Project long-term wealth growth",
      "Compare SIP durations and returns",
      "Project inflation-adjusted costs with [Inflation Calculator](/tools/inflation-calculator) or see compound growth with [Compound Interest Calculator](/tools/compound-interest-calculator).",
    ],
    limitations: "Projections assume constant returns — actual market returns vary.",
    faqs: [
      { q: "What is SIP?", a: "Systematic Investment Plan — investing a fixed amount regularly in mutual funds." },
      { q: "Are returns guaranteed?", a: "No — projections are estimates based on your assumed return rate." },
    ],
  },
  "inflation-calculator": {
    seoTitle: "Inflation Calculator — Future Cost of Money",
    metaDescription: "Calculate the future equivalent cost of money at a user-entered inflation rate — see how prices rise over time.",
    introduction: "Inflation Calculator shows how the purchasing power of money changes — calculating the future cost equivalent of today's amount at an inflation rate you specify.",
    howToUse: [
      "Enter today's amount.",
      "Set the inflation rate.",
      "Enter the number of years.",
      "Read the future equivalent cost.",
    ],
    useCases: [
      "See how inflation affects savings",
      "Estimate future costs of expenses",
      "Understand purchasing power decline",
    ],
    faqs: [
      { q: "Is the inflation rate fixed?", a: "Yes — you enter the rate; actual inflation varies." },
      { q: "Does it compound?", a: "Yes — the calculation applies compounding inflation." },
    ],
  },
  "salary-calculator": {
    seoTitle: "Salary Calculator — Annual to Monthly/Hourly",
    metaDescription: "Convert annual salary to monthly, weekly, daily and hourly rates with optional deductions — salary breakdown online.",
    introduction: "Salary Calculator converts an annual salary into monthly, weekly, daily and hourly equivalents — with optional deductions — for understanding take-home pay structure.",
    howToUse: [
      "Enter your annual salary.",
      "Optionally add deductions.",
      "Review monthly, weekly, daily and hourly rates.",
      "Compare gross and net amounts.",
    ],
    useCases: [
      "Convert salary to hourly rate",
      "Understand pay breakdowns",
      "Estimate take-home pay",
    ],
    faqs: [
      { q: "What conversions are shown?", a: "Monthly, weekly, daily and hourly equivalents." },
      { q: "Can I add deductions?", a: "Yes — optional deductions reduce the net figures." },
    ],
  },
  "time-duration-calculator": {
    seoTitle: "Time Duration Calculator — Elapsed Time & Durations",
    metaDescription: "Calculate elapsed time between clock times or add multiple durations — time math for scheduling online.",
    introduction: "Time Duration Calculator computes elapsed time between two clock times — or adds multiple durations together — for scheduling, time tracking and duration calculations.",
    howToUse: [
      "Enter start and end clock times.",
      "Or add multiple durations.",
      "Read the elapsed time result.",
    ],
    useCases: [
      "Calculate time between events",
      "Add up work durations",
      "Find elapsed time for timesheets",
    ],
    faqs: [
      { q: "Can it handle overnight periods?", a: "Yes — elapsed time across midnight is handled." },
      { q: "Can I add multiple durations?", a: "Yes — add several time periods together." },
    ],
  },
  "average-calculator": {
    seoTitle: "Average Calculator — Mean, Median & Statistics",
    metaDescription: "Compute mean, weighted mean, median, min, max, count and sum for number lists — quick statistics online.",
    introduction: "Average Calculator computes statistics for a list of numbers — mean, weighted mean, median, minimum, maximum, count and sum — for quick data analysis.",
    howToUse: [
      "Enter your list of numbers.",
      "Optionally add weights for weighted mean.",
      "Read all computed statistics.",
    ],
    useCases: [
      "Find the average of a dataset",
      "Calculate weighted averages",
      "Get median and range statistics",
    ],
    faqs: [
      { q: "What's the difference between mean and median?", a: "Mean is the arithmetic average; median is the middle value." },
      { q: "Can I weight values?", a: "Yes — weighted mean is supported." },
    ],
  },
  "calorie-calculator": {
    seoTitle: "Calorie Calculator — BMR & TDEE Estimate",
    metaDescription: "Estimate BMR and TDEE using Mifflin-St Jeor and Harris-Benedict formulas — daily calorie needs online.",
    introduction: "Calorie Calculator estimates your Basal Metabolic Rate (BMR) and Total Daily Energy Expenditure (TDEE) — using Mifflin-St Jeor and Harris-Benedict formulas — for calorie planning.",
    howToUse: [
      "Enter age, gender, height and weight.",
      "Select your activity level.",
      "Review BMR and TDEE estimates.",
      "Use the result for calorie planning.",
    ],
    useCases: [
      "Estimate daily calorie needs",
      "Plan weight management calories",
      "Compare BMR formulas",
    ],
    limitations: "Estimates only — individual metabolism varies; consult a professional for medical guidance.",
    faqs: [
      { q: "Which formulas are used?", a: "Mifflin-St Jeor and Harris-Benedict." },
      { q: "Is this medical advice?", a: "No — it's a general estimate for planning, not professional guidance." },
    ],
  },
  "loan-prepayment-calculator": {
    seoTitle: "Loan Prepayment Calculator — Interest Saved",
    metaDescription: "Estimate time and interest saved from one-time or recurring extra loan payments — see prepayment benefits.",
    introduction: "Loan Prepayment Calculator shows how extra payments affect your loan — estimating interest saved and time reduced from one-time or recurring prepayments.",
    howToUse: [
      "Enter your loan details (amount, rate, tenure).",
      "Add extra payment amount and frequency.",
      "Review interest saved and new payoff time.",
      "Compare scenarios.",
    ],
    useCases: [
      "See benefits of prepaying loans",
      "Calculate interest savings from extra payments",
      "Plan faster debt payoff",
    ],
    limitations: "Estimates assume no prepayment penalties; check your lender's terms.",
    faqs: [
      { q: "Does it account for prepayment penalties?", a: "No — check your loan terms for penalty clauses." },
      { q: "Can I model recurring extra payments?", a: "Yes — recurring prepayments are supported." },
    ],
  },
  "savings-goal-calculator": {
    seoTitle: "Savings Goal Calculator — Monthly Contributions",
    metaDescription: "Calculate monthly contributions needed and projected progress toward a savings target — plan goals online.",
    introduction: "Savings Goal Calculator determines how much you need to save monthly to reach a target — showing required contributions and projected progress over time.",
    howToUse: [
      "Enter your savings goal amount.",
      "Set the target date or timeframe.",
      "Optionally add expected returns.",
      "Review required monthly contribution.",
    ],
    useCases: [
      "Plan savings for a purchase",
      "Calculate monthly savings needed",
      "Track progress toward goals",
    ],
    faqs: [
      { q: "Does it account for interest?", a: "Yes — optional expected returns improve projections." },
      { q: "Can I adjust the timeframe?", a: "Yes — set any target period." },
    ],
  },
  "break-even-calculator": {
    seoTitle: "Break-Even Calculator — Units to Break Even",
    metaDescription: "Calculate contribution margin and units needed to break even or meet a profit target — business planning online.",
    introduction: "Break-Even Calculator computes your contribution margin and the number of units needed to break even — or reach a profit target — for business planning.",
    howToUse: [
      "Enter fixed costs.",
      "Set price per unit and variable cost per unit.",
      "Optionally set a profit target.",
      "Review break-even units and contribution margin.",
    ],
    useCases: [
      "Calculate break-even point for products",
      "Plan pricing and costs",
      "Determine units needed for profit targets",
    ],
    faqs: [
      { q: "What is contribution margin?", a: "Price minus variable cost per unit — what each sale contributes to fixed costs." },
      { q: "Can I target a profit?", a: "Yes — set a profit goal to see units needed beyond break-even." },
    ],
  },
  "profit-margin-markup-calculator": {
    seoTitle: "Profit Margin & Markup Calculator — Pricing Math",
    metaDescription: "Compare gross margin and markup or solve for price from a target percentage — pricing calculations online.",
    introduction: "Profit Margin & Markup Calculator converts between margin and markup percentages — or solves for the price needed to hit a target margin — for accurate product pricing.",
    howToUse: [
      "Enter cost and either price or target percentage.",
      "Choose margin or markup mode.",
      "Review calculated values.",
      "Solve for price if needed.",
    ],
    useCases: [
      "Calculate profit margins on products",
      "Convert between margin and markup",
      "Set prices for target margins",
    ],
    faqs: [
      { q: "What's the difference between margin and markup?", a: "Margin is profit as % of price; markup is profit as % of cost." },
      { q: "Can I solve for price?", a: "Yes — enter a target margin to find the required price." },
    ],
  },
  "tip-bill-split-calculator": {
    seoTitle: "Tip & Bill Split Calculator — Exact Splits to the Cent",
    metaDescription: "Split a tipped bill and additional fees exactly to the cent — fair bill division online.",
    introduction: "Tip & Bill Split Calculator divides a restaurant bill — including tip and additional fees — exactly to the cent across any number of people.",
    howToUse: [
      "Enter the bill amount.",
      "Set the tip percentage.",
      "Add any additional fees.",
      "Enter the number of people.",
      "Read the exact amount per person.",
    ],
    useCases: [
      "Split restaurant bills fairly",
      "Calculate tips precisely",
      "Divide costs among groups",
    ],
    faqs: [
      { q: "Is the split exact?", a: "Yes — amounts are calculated to the cent." },
      { q: "Can I add fees?", a: "Yes — service charges and fees can be included." },
    ],
  },
  "ratio-proportion-calculator": {
    seoTitle: "Ratio & Proportion Calculator — Solve Proportions",
    metaDescription: "Reduce whole-number ratios or solve the missing term in a proportion — ratio math online.",
    introduction: "Ratio & Proportion Calculator reduces ratios to simplest form — or solves for the missing term in a proportion — for math problems and real-world ratio calculations.",
    howToUse: [
      "Enter the ratio or proportion values.",
      "Leave one term blank to solve for it.",
      "Read the reduced ratio or solved value.",
    ],
    useCases: [
      "Simplify ratios",
      "Solve proportion problems",
      "Calculate scaling factors",
    ],
    faqs: [
      { q: "Can it solve for a missing term?", a: "Yes — leave one value blank and it solves for it." },
      { q: "Does it reduce ratios?", a: "Yes — ratios are simplified to lowest terms." },
    ],
  },
  "body-fat-estimator": {
    seoTitle: "Body Fat Estimator — Circumference-Based Estimate",
    metaDescription: "Estimate adult body-fat percentage from circumference measurements using a documented equation — fitness tracking.",
    introduction: "Body Fat Estimator calculates approximate body-fat percentage from circumference measurements — using a documented equation — for adults tracking fitness progress.",
    howToUse: [
      "Enter gender and age.",
      "Measure and enter required circumferences.",
      "Read the estimated body-fat percentage.",
      "Track changes over time.",
    ],
    useCases: [
      "Estimate body fat without special equipment",
      "Track fitness progress",
      "Compare body composition changes",
    ],
    limitations: "An estimate based on a documented equation — not as accurate as professional methods like DEXA or hydrostatic weighing.",
    faqs: [
      { q: "How accurate is it?", a: "It's an estimate — professional methods are more accurate." },
      { q: "What measurements are needed?", a: "Circumference measurements specific to your gender." },
    ],
  },
  "pace-calculator": {
    seoTitle: "Pace Calculator — Speed, Mile/KM Pace & Finish Time",
    metaDescription: "Calculate speed, mile and kilometer pace, and estimated finish time — running and cycling pace math online.",
    introduction: "Pace Calculator computes speed and pace — mile pace, kilometer pace and estimated finish time — for runners and cyclists planning workouts and races.",
    howToUse: [
      "Enter distance and time (or vice versa).",
      "Read speed and pace results.",
      "Get estimated finish time for target distances.",
    ],
    useCases: [
      "Calculate running pace",
      "Estimate race finish times",
      "Convert between speed and pace",
    ],
    faqs: [
      { q: "Does it support both miles and kilometers?", a: "Yes — mile and kilometer paces are both calculated." },
      { q: "Can I estimate finish times?", a: "Yes — enter a target distance to get projected finish time." },
    ],
  },
  "electricity-cost-calculator": {
    seoTitle: "Electricity Cost Calculator — Appliance Energy Costs",
    metaDescription: "Estimate energy use and cost for several appliances under one flat tariff — household electricity budgeting online.",
    introduction: "Electricity Cost Calculator estimates energy consumption and cost for multiple appliances — under a single flat tariff rate — for household electricity budgeting.",
    howToUse: [
      "Enter your electricity tariff rate.",
      "Add appliances with wattage and usage hours.",
      "Review estimated energy use and cost.",
      "Compare appliance costs.",
    ],
    useCases: [
      "Estimate appliance electricity costs",
      "Budget household energy expenses",
      "Compare energy usage of devices",
    ],
    limitations: "Uses a flat tariff assumption — actual bills include taxes, fixed charges and tiered rates.",
    faqs: [
      { q: "Does it handle tiered pricing?", a: "No — it uses a single flat tariff rate." },
      { q: "Can I add multiple appliances?", a: "Yes — add several devices with wattage and hours." },
    ],
  },
};
