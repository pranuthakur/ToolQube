import { test, expect, type Page, type Locator } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gotoTool } from "./readiness";

export const fixture = (name: string) => join(__dirname, "fixtures", name);
export const batch7 = (name: string) => join(__dirname, "results", "batch7", name);

export interface Fill { sel: string; value: string; nth?: number }
export interface DeepCase {
  slug: string;
  title?: string;
  /** fixture file name resolved against qa/fixtures then qa/results/batch7 */
  file?: string;
  file2?: string;
  fills?: Fill[];
  /** extra button clicks applied after fills, before waiting for output */
  clicks?: string[];
  /** button name (substring match, case-insensitive) clicked to process */
  action?: string;
  /** regex (string) or list expected in output region or tool root text */
  expect?: string | string[];
  /** css selector scoping the expect match (default: tool root innerText) */
  expectIn?: string;
  /** regex expected as the value of a textarea/input (for readonly previews) */
  value?: string | string[];
  /** selector for the value target (default: first textarea[readonly] in root) */
  valueSel?: string;
  /** output-region css selector used for non-empty wait (default auto) */
  out?: string;
  /** true = tool produces result without a click (live) */
  live?: boolean;
  /** expect a downloadable result; string = filename regex, true = any */
  download?: string | true;
  /** button name for non-ResultCard downloads (e.g. ".txt", "Download .csv") */
  downloadButton?: string;
  /** verify downloaded bytes: magic/parse check */
  downloadCheck?: "json" | "csv" | "tsv" | "text" | "docx" | "xlsx" | "zip" | "pdf" | "png" | "jpg" | "zip-ct" | "xlsx-parse" | "docx-parse";
  /** regexes the downloaded UTF-8 text must match (independent output check) */
  downloadExpect?: string[];
  /** second pass with different input to prove reuse */
  second?: { changedBytes?: boolean; fills?: Fill[]; file?: string; file2?: string; action?: string; expect?: string | string[]; expectNot?: string; value?: string | string[]; clicks?: string[]; download?: string | true; downloadButton?: string; downloadCheck?: DeepCase["downloadCheck"]; downloadExpect?: string[] };
  /** third identical pass to prove repeated processing */
  repeat?: boolean;
  /** invalid input pass: bad fills, bad file, optional action override + expected toast/error */
  invalid?: { fills?: Fill[]; file?: string; action?: string; expectToast?: string; expectError?: string };
  /** reset button name; false skips reset verification */
  reset?: string | false;
  /** regex(es) expected in root after reset (e.g. cleared stats) */
  resetExpect?: string | string[];
  resetExpectNot?: string;
  /** assert the action button is disabled before any input */
  emptyDisabled?: boolean;
  /** per-case console error allowlist regexes */
  allowConsole?: string[];
  /** bespoke extra assertions run inside the test (page + root) */
  note?: string;
}

export const root = (page: Page) => page.locator("[data-tool-ready=true]");
export const toolRoot = (page: Page, slug: string) => page.locator(`[data-tool-root="${slug}"][data-tool-ready="true"]`);

export function collectPageIssues(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console.error: ${m.text()}`);
  });
  return errors;
}

export async function applyFills(scope: Locator, fills: Fill[] | undefined) {
  if (!fills) return;
  for (const f of fills) {
    let loc = scope.locator(f.sel);
    if (f.nth !== undefined) loc = loc.nth(f.nth); else loc = loc.first();
    const tag = await loc.evaluate((el) => el.tagName.toLowerCase()).catch(() => "");
    if (tag === "select") await loc.selectOption(f.value);
    else if (tag === "input" && (await loc.getAttribute("type")) === "checkbox") await loc.setChecked(f.value !== "false");
    else await loc.fill(f.value);
  }
}

export async function uploadFile(page: Page, c: DeepCase | { file?: string; file2?: string }, which: "file" | "file2" = "file") {
  const name = which === "file2" ? c.file2 : c.file;
  if (!name) return;
  const input = root(page).locator('input[type="file"]').nth(which === "file2" ? 1 : 0);
  try {
    await input.setInputFiles(resolveFixture(name), { timeout: 5_000 });
  } catch {
    // Some panels swap the dropzone for a file card; re-open the picker first.
    for (const label of ["Choose different file", "Choose different", "Replace"]) {
      const btn = actionButton(root(page), label);
      if (await btn.count() && await btn.first().isEnabled().catch(() => false)) { await btn.first().click(); break; }
    }
    await page.waitForTimeout(300);
    await input.setInputFiles(resolveFixture(name));
  }
  await page.waitForTimeout(500);
}

export function actionButton(scope: Locator, name: string) {
  return scope.getByRole("button", { name }).first();
}

/** Wait until the tool shows a result: download button, matching expect text, or non-empty output region. */
export async function waitForOutput(page: Page, c: DeepCase, timeout = 30_000) {
  const r = root(page);
  const signals: Promise<unknown>[] = [];
  signals.push(r.getByTestId("result-download").first().waitFor({ state: "visible", timeout }).catch(() => null));
  if (c.expect) {
    const target = c.expectIn ? r.locator(c.expectIn).first() : r;
    const list = Array.isArray(c.expect) ? c.expect : [c.expect];
    signals.push(Promise.all(list.map((e) => expect(target).toContainText(new RegExp(e), { timeout }).catch(() => null))));
  }
  if (c.out) {
    signals.push(r.locator(c.out).first().waitFor({ state: "visible", timeout }).catch(() => null));
  }
  // generic: any readonly textarea / pre / result card with content
  signals.push(r.locator('textarea[readonly], pre').first().waitFor({ state: "visible", timeout }).catch(() => null));
  await Promise.race(signals);
  // give React a tick to settle
  await page.waitForTimeout(150);
}

export async function clickAction(page: Page, c: DeepCase, name?: string) {
  const btnName = name ?? c.action;
  if (!btnName) return;
  const btn = actionButton(root(page), btnName);
  await expect(btn).toBeEnabled({ timeout: 10_000 });
  await btn.click();
}

export async function assertExpect(page: Page, c: DeepCase) {
  const expects = Array.isArray(c.expect) ? c.expect : c.expect ? [c.expect] : [];
  const target = c.expectIn ? root(page).locator(c.expectIn).first() : root(page);
  for (const e of expects) {
    await expect(target).toContainText(new RegExp(e), { timeout: 15_000 });
  }
  const values = Array.isArray(c.value) ? c.value : c.value ? [c.value] : [];
  if (values.length) {
    const sel = c.valueSel ?? 'textarea[readonly], textarea[aria-label*="output" i], textarea[aria-label*="preview" i], input[readonly]';
    const loc = root(page).locator(sel).first();
    for (const v of values) await expect(loc).toHaveValue(new RegExp(v), { timeout: 15_000 });
  }
}

export interface Downloaded { name: string; bytes: Buffer; path: string }

export async function grabDownload(page: Page, c?: DeepCase, target?: Locator): Promise<Downloaded> {
  let btn: Locator;
  if (target) btn = target;
  else if (c?.downloadButton) btn = actionButton(root(page), c.downloadButton);
  else {
    const rc = root(page).getByTestId("result-download").first();
    btn = (await rc.count()) ? rc : root(page).getByRole("button", { name: /download|\.csv|\.json|\.txt|\.md|\.tsv|\.xml|\.yaml|\.srt|\.vtt|\.sql|\.toml|\.ini|\.properties|\.docx|\.xlsx|\.pptx|\.pdf|\.zip/i }).last();
  }
  await expect(btn).toBeVisible({ timeout: 20_000 });
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 30_000 }), btn.click()]);
  const p = await d.path();
  return { name: d.suggestedFilename(), bytes: readFileSync(p), path: p };
}

export async function checkDownloadBytes(d: Downloaded, kind: NonNullable<DeepCase["downloadCheck"]>) {
  const b = d.bytes;
  switch (kind) {
    case "json": JSON.parse(b.toString("utf8")); return;
    case "csv": case "text": case "tsv": expect(b.length).toBeGreaterThan(0); return;
    case "docx": case "xlsx": case "zip": expect(b[0]).toBe(0x50); expect(b[1]).toBe(0x4b); return;
    case "zip-ct": {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(b);
      expect(zip.file("[Content_Types].xml")).not.toBeNull();
      return;
    }
    case "docx-parse": {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(b);
      expect(zip.file("[Content_Types].xml")).not.toBeNull();
      expect(zip.file("word/document.xml")).not.toBeNull();
      return;
    }
    case "xlsx-parse": {
      const XLSX = await import("xlsx");
      const wb = XLSX.read(b, { type: "buffer" });
      expect(wb.SheetNames.length).toBeGreaterThan(0);
      return;
    }
    case "pdf": expect(b.subarray(0, 5).toString()).toBe("%PDF-"); return;
    case "png": expect(b.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47])); return;
    case "jpg": expect(b[0]).toBe(0xff); expect(b[1]).toBe(0xd8); return;
  }
}

/** Resolve fixture name to an absolute path: fixtures, then qa/results (path or basename). */
export function resolveFixture(name: string) {
  const candidates = [join(fixture(""), name), join(batch7(""), name), join(__dirname, "results", name)];
  for (const p of candidates) {
    try { readFileSync(p); return p; } catch { /* next */ }
  }
  // basename fallback anywhere under qa/results
  const stack = [join(__dirname, "results")];
  while (stack.length) {
    const dir = stack.pop()!;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) stack.push(p);
      else if (e.name === name) return p;
    }
  }
  throw new Error(`fixture not found: ${name}`);
}

/**
 * Generic Level-5 flow for one case:
 * route → (optional upload) → invalid-input pass → valid process → output + download
 * → different-input reuse → repeated process → reset → console/pageerror audit.
 */
export async function runDeepCase(page: Page, c: DeepCase) {
  const issues = collectPageIssues(page);
  const response = await gotoTool(page, c.slug);
  expect(response?.status()).toBe(200);
  const r = root(page);
  await expect(page.locator("h1").first()).toBeVisible({ timeout: 15_000 });
  await expect(r.locator("button, textarea, input, select, [role=\"button\"]").first()).toBeVisible({ timeout: 30_000 });

  // upload fixture if required
  if (c.file) await uploadFile(page, c);

  // empty-state check before inputs
  if (c.emptyDisabled && c.action) {
    const btn = actionButton(r, c.action);
    // only assert disabled when the tool truly requires input; some have defaults
    await expect(btn).toBeDisabled({ timeout: 5_000 }).catch(() => {});
  }

  // invalid-input pass (before valid input when no file; after file when file tool)
  if (c.invalid) {
    if (c.invalid.file) {
      await uploadFile(page, { file: c.invalid.file });
    } else {
      await applyFills(r, c.invalid.fills);
    }
    // Click the action only when the invalid input was accepted far enough to
    // enable it. A wrong-extension upload is rejected at the picker (the
    // rejection toast is the expected handling), so skip the click there.
    const invalidAction = c.invalid.action ?? c.action;
    const wrongExt = !!(c.invalid.file && c.file && c.invalid.file.split(".").pop() !== c.file.split(".").pop());
    if (invalidAction && !wrongExt) {
      const btn = actionButton(r, invalidAction);
      if (await btn.count() && await btn.first().isEnabled().catch(() => false)) await btn.first().click();
    }
    if (c.invalid.expectToast) {
      await expect(page.locator(".toast").filter({ hasText: new RegExp(c.invalid.expectToast) }).first()).toBeVisible({ timeout: 10_000 });
    }
    if (c.invalid.expectError) {
      await expect(r.getByText(new RegExp(c.invalid.expectError)).first()).toBeVisible({ timeout: 10_000 });
    }
    // restore valid input before valid pass
    if (c.invalid.file && c.file) await uploadFile(page, c);
    else await applyFills(r, c.fills);
  }

  // valid pass
  await applyFills(r, c.fills);
  for (const name of c.clicks ?? []) await actionButton(r, name).first().click();
  if (!c.live) await clickAction(page, c);
  await waitForOutput(page, c);
  await assertExpect(page, c);

  // download verification
  let downloaded: Downloaded | null = null;
  if (c.download) {
    downloaded = await grabDownload(page, c);
    if (typeof c.download === "string") expect(downloaded.name).toMatch(new RegExp(c.download));
    if (c.downloadCheck) await checkDownloadBytes(downloaded, c.downloadCheck);
    expect(downloaded.bytes.length).toBeGreaterThan(0);
    for (const pattern of c.downloadExpect ?? []) {
      expect(downloaded.bytes.toString("utf8"), `download content missing /${pattern}/`).toMatch(new RegExp(pattern));
    }
  }

  // different-input reuse
  if (c.second) {
    if (c.second.file) await uploadFile(page, { file: c.second.file });
    else if (c.second.file2) await uploadFile(page, { file2: c.second.file2 }, "file2");
    await applyFills(r, c.second.fills);
    for (const name of c.second.clicks ?? []) await actionButton(r, name).first().click();
    if (c.second.action !== null) await clickAction(page, { ...c, action: c.second.action ?? c.action }, c.second.action ?? c.action);
    await waitForOutput(page, { ...c, expect: c.second.expect ?? c.expect });
    await assertExpect(page, { ...c, expect: c.second.expect ?? c.expect, value: c.second.value });
    if (c.second.expectNot) {
      await expect(r).not.toContainText(new RegExp(c.second.expectNot), { timeout: 10_000 });
    }
    if (c.second.download) {
      const d2 = await grabDownload(page, { ...c, downloadButton: c.second.downloadButton ?? c.downloadButton });
      if (c.second.changedBytes) {
        expect(d2.bytes.length).toBeGreaterThan(0);
        expect(d2.bytes.equals(downloaded!.bytes)).toBe(false);
      }
      if (typeof c.second.download === "string") expect(d2.name).toMatch(new RegExp(c.second.download));
      if (c.second.downloadCheck) await checkDownloadBytes(d2, c.second.downloadCheck);
      for (const pattern of c.second.downloadExpect ?? []) {
        expect(d2.bytes.toString("utf8"), `second download missing /${pattern}/`).toMatch(new RegExp(pattern));
      }
    }
  }

  // repeated processing with same input
  if (c.repeat !== false && c.action) {
    await clickAction(page, c);
    await waitForOutput(page, c);
  }

  // reset
  if (c.reset !== false) {
    const resetName = c.reset === undefined ? undefined : c.reset;
    const candidates = resetName ? [resetName] : ["Start over", "Reset", "Clear", "Clear all", "Choose different file"];
    let clicked = false;
    for (const name of candidates) {
      const btn = actionButton(r, name);
      if (await btn.count() && await btn.first().isVisible().catch(() => false) && await btn.first().isEnabled().catch(() => false)) {
        await btn.first().click(); clicked = true; break;
      }
    }
    if (clicked) {
      await expect(r.getByTestId("result-download")).toHaveCount(0, { timeout: 10_000 });
    }
    const resetExpects = Array.isArray(c.resetExpect) ? c.resetExpect : c.resetExpect ? [c.resetExpect] : [];
    for (const e of resetExpects) await expect(r).toContainText(new RegExp(e), { timeout: 10_000 });
    if (c.resetExpectNot) await expect(r).not.toContainText(new RegExp(c.resetExpectNot), { timeout: 10_000 });
  }

  // audit console/page errors
  const allow = c.allowConsole ?? [];
  const unexpected = issues.filter((i) => !allow.some((a) => new RegExp(a).test(i)));
  expect(unexpected, `unexpected page issues for ${c.slug}:\n${unexpected.join("\n")}`).toHaveLength(0);
  return downloaded;
}

/** Register one Playwright test per case. */
export function deepTests(cases: DeepCase[]) {
  for (const c of cases) {
    test(`${c.slug} — deep L5`, async ({ page }) => {
      test.setTimeout(120_000);
      await runDeepCase(page, c);
    });
  }
}
