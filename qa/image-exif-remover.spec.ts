import { test, expect } from "@playwright/test";
import * as fs from "node:fs";
import * as path from "node:path";
import { assertNoMobileOverflow, inspectImage, openTool, raster, saveResult, uploadImage } from "./batch11.helpers";

const F = (name: string) => path.join(__dirname, "fixtures", name);
const OUT = path.join(__dirname, "results");
fs.mkdirSync(OUT, { recursive: true });

const be16 = (n: number) => Buffer.from([(n >> 8) & 255, n & 255]);

function segment(marker: number, payload: Buffer) {
  const len = payload.length + 2;
  return Buffer.concat([Buffer.from([0xff, marker]), be16(len), payload]);
}

test.beforeAll(() => {
  // Build a JPEG that carries APP1 EXIF and COM metadata by injecting segments after SOI.
  const base = fs.readFileSync(F("photo.jpg"));
  if (base[0] !== 0xff || base[1] !== 0xd8) throw new Error("photo.jpg is not a JPEG");
  const exif = segment(0xe1, Buffer.concat([Buffer.from("Exif\0\0", "latin1"), Buffer.alloc(48, 0x41)]));
  const comment = segment(0xfe, Buffer.from("QA-SECRET-COMMENT", "latin1"));
  fs.writeFileSync(path.join(OUT, "exif-fixture.jpg"), Buffer.concat([base.subarray(0, 2), exif, comment, base.subarray(2)]));
});

test("Image EXIF Remover lists, strips and verifies metadata chunks", async ({ page }) => {
  await openTool(page, "image-exif-remover");
  await page.locator('input[type="file"]').first().setInputFiles({
    name: "exif-fixture.jpg",
    mimeType: "image/jpeg",
    buffer: fs.readFileSync(path.join(OUT, "exif-fixture.jpg")),
  });
  await expect(page.getByText("APP1 EXIF", { exact: false }).first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("JPEG comment")).toBeVisible();

  const file = await saveResult(page, "Remove supported metadata");
  const cleaned = fs.readFileSync(file);
  expect(cleaned.subarray(0, 2).equals(Buffer.from([0xff, 0xd8]))).toBe(true);
  expect(cleaned.includes("Exif")).toBe(false);
  expect(cleaned.includes("QA-SECRET-COMMENT")).toBe(false);
  const decoded = await inspectImage(page, file, "image/jpeg", [[0, 0]]);
  expect(decoded.dimensions[0]).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Choose another image" }).click();
  await uploadImage(page, await raster(page, 2, 2, [[9, 9, 9, 255]]));
  await expect(page.getByText(/No supported EXIF/i)).toBeVisible({ timeout: 15000 });
  await assertNoMobileOverflow(page);
});
