import { test, expect } from "@playwright/test";
import path from "path";
import fs from "fs";

const PDF6 = path.join(__dirname, "fixtures", "split6.pdf");
const OUT = path.join(__dirname, "fixtures", "step1-out");

function jpegInfo(buf: Buffer) {
  // returns {width,height} from SOF marker, or null
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      const h = buf.readUInt16BE(i + 5);
      const w = buf.readUInt16BE(i + 7);
      return { width: w, height: h };
    }
    const len = buf.readUInt16BE(i + 2);
    i += 2 + len;
  }
  return null;
}

test.describe("Step1 — PDF to JPG buffer safety", () => {
  test("repeated conversions at all presets; valid JPG + ZIP downloads", async ({ page }) => {
    fs.mkdirSync(OUT, { recursive: true });
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto("/tools/pdf-to-jpg");
    await page.locator(".dropzone input[type=file]").first().setInputFiles(PDF6);
    await page.waitForTimeout(500);

    // The first page of split6.pdf is 200 pt square. Page count alone
    // cannot distinguish a fresh conversion from the previous gallery.
    const presets: [string, number][] = [["Standard", 200], ["High", 300], ["Ultra", 400]];
    for (const [label, size] of presets) {
      await page.getByRole("button", { name: label, exact: true }).click();
      await page.getByRole("button", { name: "Convert to JPG" }).click();
      await expect(page.getByText("6 images rendered")).toBeVisible({ timeout: 60000 });
      // individual JPG download
      const [dl] = await Promise.all([
        page.waitForEvent("download"),
        page.locator(".card a").first().click(),
      ]);
      const p = path.join(OUT, dl.suggestedFilename());
      await dl.saveAs(p);
      const buf = fs.readFileSync(p);
      expect(buf[0]).toBe(0xff);
      expect(buf[1]).toBe(0xd8);
      expect(buf[2]).toBe(0xff);
      const info = jpegInfo(buf);
      expect(info).not.toBeNull();
      expect(info).toEqual({ width: size, height: size });
      console.log(`${label}: ${dl.suggestedFilename()} ${buf.length}B ${info!.width}x${info!.height}`);
    }

    // ZIP download
    const [zipDl] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("result-download").click(),
    ]);
    const zp = path.join(OUT, zipDl.suggestedFilename());
    await zipDl.saveAs(zp);
    const zb = fs.readFileSync(zp);
    expect(zb[0]).toBe(0x50); // PK
    expect(zb[1]).toBe(0x4b);
    console.log(`zip: ${zipDl.suggestedFilename()} ${zb.length}B`);
    expect(errs).toEqual([]);
  });
});
