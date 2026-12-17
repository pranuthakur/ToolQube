export function percentage(mode: string, a: number, b: number) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error("Enter two finite numbers.");
  let value: number;
  let formula: string;
  switch (mode) {
    case "Percentage of a number":
      value = a / 100 * b; formula = "percentage ÷ 100 × number"; break;
    case "Percentage increase":
      value = a * (1 + b / 100); formula = "original × (1 + percentage ÷ 100)"; break;
    case "Percentage decrease":
      value = a * (1 - b / 100); formula = "original × (1 − percentage ÷ 100)"; break;
    case "Percentage difference": {
      const mean = Math.abs(a) / 2 + Math.abs(b) / 2;
      if (!mean) throw new Error("The percentage difference is undefined when both values are zero.");
      value = Math.abs(a / mean - b / mean) * 100;
      formula = "|first − second| ÷ mean of absolute values × 100";
      break;
    }
    case "Reverse percentage":
      if (!b) throw new Error("The percentage must be nonzero.");
      value = a / (b / 100); formula = "part ÷ (percentage ÷ 100)"; break;
    default: throw new Error("Choose a percentage operation.");
  }
  if (!Number.isFinite(value)) throw new Error("The result is outside the supported numeric range.");
  return { value, formula };
}

export function scientific(expression: string, degrees: boolean) {
  if (!expression.trim() || expression.length > 512) throw new Error("Enter an expression of 1–512 characters.");
  const tokens = expression.replaceAll("−", "-").match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-z]+|[+\-*/^()%]|\S/gi) ?? [];
  if (tokens.length > 128) throw new Error("This expression has too many tokens.");
  let index = 0;
  const peek = () => tokens[index];
  const take = (token: string) => peek() === token && Boolean(++index);
  const check = (value: number) => {
    if (!Number.isFinite(value)) throw new Error("The calculation is undefined or outside the supported range.");
    return value;
  };
  const radians = (value: number) => degrees ? value * (Math.PI / 180) : value;
  const angle = (value: number) => degrees ? value * (180 / Math.PI) : value;
  const functions: Record<string, (value: number) => number> = {
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp,
    sin: (value) => Math.sin(radians(value)), cos: (value) => Math.cos(radians(value)),
    tan: (value) => Math.abs(Math.cos(radians(value))) < 1e-15 ? NaN : Math.tan(radians(value)),
    asin: (value) => angle(Math.asin(value)), acos: (value) => angle(Math.acos(value)),
    atan: (value) => angle(Math.atan(value)),
  };
  function primary(): number {
    if (take("(")) {
      const value = sum();
      if (!take(")")) throw new Error("Missing closing parenthesis.");
      return value;
    }
    const token = tokens[index++]?.toLowerCase();
    if (token === "pi") return Math.PI;
    if (token === "e") return Math.E;
    if (token && /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(token)) return check(Number(token));
    if (token && Object.hasOwn(functions, token) && take("(")) {
      const value = sum();
      if (!take(")")) throw new Error("Missing closing parenthesis.");
      return check(functions[token](value));
    }
    throw new Error("Expected a number, constant, parenthesized expression or supported function.");
  }
  function unary(): number {
    if (take("+")) return unary();
    if (take("-")) return -unary();
    const base = primary();
    return take("^") ? check(base ** unary()) : base;
  }
  function product(): number {
    let value = unary();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const operator = tokens[index++];
      const next = unary();
      if (operator !== "*" && next === 0) throw new Error("Division by zero is undefined.");
      value = check(operator === "*" ? value * next : operator === "/" ? value / next : value % next);
    }
    return value;
  }
  function sum(): number {
    let value = product();
    while (peek() === "+" || peek() === "-") {
      const operator = tokens[index++];
      const next = product();
      value = check(operator === "+" ? value + next : value - next);
    }
    return value;
  }
  const value = sum();
  if (index !== tokens.length) throw new Error("Unexpected token. Use * for explicit multiplication.");
  return check(value);
}

function dateFromParts(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month, day);
  return date;
}

function parseDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match || Number(match[1]) === 0) throw new Error("Enter valid calendar dates.");
  const [, year, month, day] = match.map(Number);
  const date = dateFromParts(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new Error("Enter valid calendar dates.");
  return date;
}

const DAY_MS = 86_400_000;
export function calendarAge(birthValue: string, referenceValue: string) {
  const birth = parseDate(birthValue), reference = parseDate(referenceValue);
  if (birth > reference) throw new Error("Birth date must be on or before the reference date.");
  const atMonths = (months: number) => {
    const month = birth.getUTCMonth() + months;
    const year = birth.getUTCFullYear();
    const last = dateFromParts(year, month + 1, 0).getUTCDate();
    return dateFromParts(year, month, Math.min(birth.getUTCDate(), last));
  };
  let elapsedMonths = (reference.getUTCFullYear() - birth.getUTCFullYear()) * 12 + reference.getUTCMonth() - birth.getUTCMonth();
  if (atMonths(elapsedMonths) > reference) elapsedMonths--;
  const years = Math.floor(elapsedMonths / 12);
  const birthday = atMonths(years * 12);
  const upcoming = birthday.getTime() === reference.getTime() ? birthday : atMonths((years + 1) * 12);
  return {
    years, months: elapsedMonths % 12, days: (reference.getTime() - atMonths(elapsedMonths).getTime()) / DAY_MS,
    totalDays: (reference.getTime() - birth.getTime()) / DAY_MS,
    birthday: upcoming.toISOString().split("T")[0],
    daysUntilBirthday: (upcoming.getTime() - reference.getTime()) / DAY_MS,
  };
}
