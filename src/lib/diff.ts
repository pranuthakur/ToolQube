/**
 * Token-level text diff (LCS) for the Text Diff Checker.
 *
 * Tokens depend on mode:
 *  - word: runs of non-space plus trailing whitespace, or whitespace runs
 *  - line: one token per line (newline retained)
 *  - char: one token per Unicode code point
 *
 * Comparison keys honor ignoreCase / ignoreWhitespace so cosmetic differences
 * don't register as changes. The LCS matrix is capped to keep memory sane.
 */

export type DiffMode = "word" | "line" | "char";

export interface DiffToken {
  text: string;
  key: string;
}

export type DiffOpType = "eq" | "add" | "del";

export interface DiffItem {
  type: DiffOpType;
  text: string;
}

export interface DiffResult {
  items: DiffItem[];
  added: number;   // added tokens containing non-whitespace
  removed: number; // removed tokens containing non-whitespace
  unchanged: number;
}

const MAX_CELLS = 9_000_000; // ~36 MB Uint32 matrix ceiling

function normKey(text: string, ignoreCase: boolean, ignoreWs: boolean): string {
  let k = ignoreCase ? text.toLowerCase() : text;
  if (ignoreWs) {
    if (/^\s+$/.test(k)) return " "; // all whitespace runs compare equal
    k = k.replace(/\s+/g, " ").trim();
  }
  return k;
}

export function tokenize(text: string, mode: DiffMode, ignoreCase: boolean, ignoreWs: boolean): DiffToken[] {
  const key = (t: string) => normKey(t, ignoreCase, ignoreWs);
  if (mode === "word") {
    // words and whitespace runs are separate tokens so trailing spaces
    // don't make "jumps" differ from "jumps "
    const parts = text.match(/\s+|\S+/g) ?? [];
    return parts.map((t) => ({ text: t, key: key(t) }));
  }
  if (mode === "line") {
    const lines = text.split("\n");
    return lines.map((l, i) => ({
      text: i < lines.length - 1 ? l + "\n" : l,
      key: key(l),
    }));
  }
  return [...text].map((c) => ({ text: c, key: key(c) }));
}

/**
 * LCS diff over token keys. Returns ops in reading order:
 * equal tokens, deletions (present only in A), insertions (only in B).
 */
export function diffTokens(a: DiffToken[], b: DiffToken[]): DiffItem[] {
  const n = a.length, m = b.length;
  if ((n + 1) * (m + 1) > MAX_CELLS) {
    throw new Error("Texts are too large for this comparison mode — try Line mode.");
  }
  const W = m + 1;
  const dp = new Uint32Array((n + 1) * (m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * W + j] = a[i].key === b[j].key
        ? dp[(i + 1) * W + j + 1] + 1
        : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
    }
  }
  const items: DiffItem[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i].key === b[j].key) {
      items.push({ type: "eq", text: a[i].text });
      i++; j++;
    } else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) {
      items.push({ type: "del", text: a[i].text });
      i++;
    } else {
      items.push({ type: "add", text: b[j].text });
      j++;
    }
  }
  while (i < n) items.push({ type: "del", text: a[i++].text });
  while (j < m) items.push({ type: "add", text: b[j++].text });
  return items;
}

export function compareTexts(
  a: string,
  b: string,
  mode: DiffMode,
  ignoreCase: boolean,
  ignoreWs: boolean
): DiffResult {
  const ta = tokenize(a, mode, ignoreCase, ignoreWs);
  const tb = tokenize(b, mode, ignoreCase, ignoreWs);
  const items = diffTokens(ta, tb);
  const hasWord = (t: string) => /\S/.test(t);
  let added = 0, removed = 0, unchanged = 0;
  for (const it of items) {
    if (it.type === "add" && hasWord(it.text)) added++;
    else if (it.type === "del" && hasWord(it.text)) removed++;
    else if (it.type === "eq" && hasWord(it.text)) unchanged++;
  }
  return { items, added, removed, unchanged };
}

/** Plain-text representation of a diff for copying. */
export function diffToText(items: DiffItem[]): string {
  // group consecutive same-type items into readable blocks
  const lines: string[] = [];
  let cur = "";
  let curType: DiffOpType | null = null;
  const flush = () => {
    if (curType && cur) {
      const prefix = curType === "add" ? "+ " : curType === "del" ? "- " : "  ";
      lines.push(prefix + cur.replace(/\n$/, ""));
    }
    cur = "";
  };
  for (const it of items) {
    if (it.type !== curType) { flush(); curType = it.type; }
    cur += it.text;
  }
  flush();
  return lines.join("\n");
}
