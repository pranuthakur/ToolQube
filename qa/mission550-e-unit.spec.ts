import { expect, test } from "@playwright/test";
import JSZip from "jszip";
import { writeLocalZip } from "../src/lib/zip-550";
import { businessDays, calendarEvent, foldIcs, resolveWallTime, zonedTime } from "../src/lib/calendar-550";
import { passphrase } from "../src/lib/passphrase-550";
import { fileSignature, planRename } from "../src/lib/files-550";
import { accessiblePairs, filterStyle, flexStyles, gridStyles, gridTracks, styleRule } from "../src/lib/color-550";
import { contrastRatio, parseColor } from "../src/lib/color-450";
import words from "../src/lib/wordlists/bip39-english.json";

test("zone conversion resolves daylight-saving folds and rejects a spring gap", () => {
  const wall = "2026-11-01T01:30";
  const early = resolveWallTime(wall, "America/New_York", "Earlier occurrence");
  const late = resolveWallTime(wall, "America/New_York", "Later occurrence");
  expect(early.ambiguous).toBe(true);
  expect(late.instant - early.instant).toBe(3600000);
  expect(zonedTime("UTC", early.instant)).toMatchObject({ date: "2026-11-01", time: "05:30:00" });
  expect(() => resolveWallTime("2026-03-08T02:30", "America/New_York", "Earlier occurrence")).toThrow(/does not exist/);
});
test("business days include both endpoints in count mode and skip holidays in both directions", () => {
  const input = { start: "2026-12-24", end: "2026-12-28", weekend: "Sat, Sun", holidays: "2026-12-25", mode: "Count dates", days: "" };
  expect(businessDays(input)).toMatchObject({ business: 2, nonBusiness: 3, finalDate: "2026-12-28" });
  expect(businessDays({ ...input, mode: "Add or subtract business days", days: "1" }).finalDate).toBe("2026-12-28");
  expect(businessDays({ ...input, start: "2026-12-28", mode: "Add or subtract business days", days: "-1" }).finalDate).toBe("2026-12-24");
  expect(() => businessDays({ ...input, start: "2026-02-30" })).toThrow();
});
test("ICS escapes injected lines and folds by UTF-8 octets", () => {
  const values = { title: "Project, kickoff; café", description: "first\nATTENDEE:unsafe", location: "A\\B",
    start: "2026-12-24T15:00", end: "2026-12-24T16:00", zone: "UTC", choice: "Earlier occurrence", reminder: "10" };
  const calendar = calendarEvent(values, Date.UTC(2026, 11, 1));
  expect(calendar).toContain("DTSTART:20261224T150000Z\r\n");
  expect(calendar).toContain("SUMMARY:Project\\, kickoff\\; café");
  expect(calendar).toContain("DESCRIPTION:first\\nATTENDEE:unsafe");
  expect(calendar).not.toContain("\r\nATTENDEE");
  expect(calendar).toContain("TRIGGER:-PT10M");
  const repeated = "SUMMARY:" + "😺".repeat(70);
  const folded = foldIcs(repeated);
  expect(folded.replaceAll("\r\n ", "")).toBe(repeated);
  expect(folded.split("\r\n").every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
});
test("passphrase uses the bundled unique wordlist and its configured format", () => {
  expect(words).toHaveLength(2048);
  expect(new Set(words).size).toBe(2048);
  const got = passphrase(6, "-", true, true);
  const parts = got.value.split("-");
  expect(parts).toHaveLength(7);
  expect(parts.at(-1)).toMatch(/^\d\d$/);
  expect(parts.slice(0, -1).every((word) => /^[A-Z]/.test(word) && words.includes(word.toLowerCase()))).toBe(true);
  expect(got.entropy).toBeCloseTo(72.643856, 5);
  expect(() => passphrase(2, "-", false, false)).toThrow();
});
test("file signatures distinguish header type, mismatch and unknown input", () => {
  const png = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
  expect(fileSignature(png, "image.jpg", 1024)).toMatchObject({ detected: "PNG image", comparison: "possible mismatch" });
  expect(fileSignature(png, "image.png", 1024).comparison).toBe("compatible extension");
  expect(fileSignature(Uint8Array.of(1, 2), "sample.bin", 2).comparison).toBe("unknown");
});
test("bulk rename sanitizes filenames and ZIP writing aborts without returning partial bytes", async () => {
  const options = { prefix: "", suffix: "", search: "", replacement: "", casing: "Lowercase", numbering: false, start: 1 };
  expect(planRename(["Photo.png", "PHOTO.png"], options).every((row) => row.collision)).toBe(true);
  const rows = planRename(["A.txt", "CON.txt"], { ...options, prefix: "../", numbering: true });
  expect(rows.map((row) => row.name)).toEqual([".._01-a.txt", ".._02-con.txt"]);
  expect(rows.every((row) => !/[/\\]/.test(row.name))).toBe(true);
  expect(planRename(["CON.txt"], options)[0].name).toBe("_con.txt");
  const zip = new JSZip();
  zip.file("bounded.bin", new Uint8Array(65536));
  const controller = new AbortController();
  await expect(writeLocalZip(zip, 1_000_000, controller.signal, () => controller.abort())).rejects.toThrow();
  const oversize = new JSZip();
  oversize.file("bounded.bin", new Uint8Array(1000));
  await expect(writeLocalZip(oversize, 200, new AbortController().signal)).rejects.toThrow(/size limit/);
});
test("flex CSS safely composes direction, alignment and unit-aware gaps", () => {
  const declaration = styleRule(".layout", flexStyles({ direction: "column-reverse", justify: "space-between", align: "baseline", wrap: "wrap", gap: "8.5" }));
  expect(declaration).toContain("flex-direction: column-reverse;");
  expect(declaration).toContain("justify-content: space-between;");
  expect(declaration).toContain("gap: 8.5px;");
  expect(() => flexStyles({ direction: "row; color: red", justify: "center", align: "center", wrap: "wrap", gap: "1" })).toThrow();
});
test("grid validates track functions and bounds spans by the explicit grid", () => {
  expect(gridTracks("120px minmax(0, 1fr) auto")).toEqual(["120px", "minmax(0, 1fr)", "auto"]);
  expect(() => gridTracks("minmax(1fr, 2fr)")).toThrow();
  expect(() => gridTracks("url(https://example.invalid)")).toThrow();
  const styles = gridStyles({ rows: "auto auto", columns: "1fr 1fr", spanCols: "2", spanRows: "1", columnGap: "10", rowGap: "5" });
  expect(styles.item).toEqual({ gridColumn: "span 2", gridRow: "span 1" });
});
test("filter function order and units are valid and injectable values are rejected", () => {
  const input = { brightness: "80", contrast: "110", saturate: "125", grayscale: "25", sepia: "10", "hue-rotate": "45", blur: "2" };
  expect(filterStyle(input)).toBe("brightness(80%) contrast(110%) saturate(125%) grayscale(25%) sepia(10%) hue-rotate(45deg) blur(2px)");
  expect(() => filterStyle({ ...input, blur: "2);url(foo)" })).toThrow();
});
test("accessible pair generation verifies contrast after RGB rounding", () => {
  const pairs = accessiblePairs("#bc5636", "Background", 4.5);
  expect(pairs.length).toBeGreaterThan(0);
  for (const pair of pairs) {
    expect(pair.background.hex).toBe("#bc5636");
    const ratio = contrastRatio(parseColor(pair.foreground.hex).rgb, parseColor(pair.background.hex).rgb);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  }
  expect(accessiblePairs("#777777", "Foreground", 7)).toEqual([]);
});
