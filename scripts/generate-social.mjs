// Run locally after next build. Ship the resulting public/social directory.
import fs from "node:fs";
import { chromium } from "playwright";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import * as icons from "lucide-react";
import {
  TOOLS,
  liveSections,
  liveTools,
  SECTION_LABELS,
} from "../src/lib/tools.ts";
const accents = {
  pdf: ["FileText", "#cb303a"],
  image: ["Image", "#863dd2"],
  text: ["Type", "#b66900"],
  converter: ["ArrowLeftRight", "#087c76"],
  document: ["Files", "#2664c6"],
  developer: ["CodeXml", "#4848bc"],
  audio: ["AudioLines", "#c92978"],
  video: ["Video", "#753ad3"],
  calculator: ["Calculator", "#138358"],
  utility: ["Wrench", "#475569"],
  color: ["Palette", "#d95243"],
};
const cards = [
  ["home", "Free online tools", "Private by design", "Blocks"],
  [
    "tools",
    "All tools",
    liveTools().length +
      " tools across " +
      liveSections().length +
      " categories",
    "LayoutGrid",
  ],
  ["features", "Features", "Inside the toolkit", "Sparkles"],
  ["about", "About ToolQube", "Our approach to privacy", "ShieldCheck"],
  ...liveSections().map((s) => [
    "categories-" + s,
    SECTION_LABELS[s],
    liveTools().filter((t) => t.section === s).length + " free online tools",
    ...accents[s],
  ]),
  ...TOOLS.map((t) => [
    "tools-" + t.slug,
    t.title,
    t.status === "live" ? SECTION_LABELS[t.section] : "Coming soon",
    ...accents[t.section],
  ]),
];
const css = fs
  .readdirSync(".next/static/chunks")
  .filter((f) => f.endsWith(".css"))
  .map((f) => fs.readFileSync(".next/static/chunks/" + f, "utf8"))
  .join("");
const font = css.match(
  /font-family:Inter;[^}]*media\/([^)]*woff2)\)[^}]*unicode-range:U\+\?\?,/,
)[1];
const data = (file) => fs.readFileSync(file).toString("base64");
const b = await chromium.launch();
try {
  const page = await b.newPage();
  await page.evaluate(
    async ({ font, logo }) => {
      document.fonts.add(
        await new FontFace(
          "Inter",
          "url(data:font/woff2;base64," + font + ")",
          { weight: "100 900" },
        ).load(),
      );
      window.logo = new Image();
      window.logo.src = "data:image/png;base64," + logo;
      await window.logo.decode();
    },
    {
      font: data(".next/static/media/" + font),
      logo: data("public/icon-512.png"),
    },
  );
  fs.mkdirSync("public/social", { recursive: true });
  console.time("cards");
  for (const [key, title, label, icon, color = "#BC5636"] of cards) {
    const svg = renderToStaticMarkup(
      createElement(icons[icon], { size: 132, color, strokeWidth: 1.65 }),
    );
    const result = await page.evaluate(
      async ({ title, label, color, svg }) => {
        const canvas = document.createElement("canvas");
        canvas.width = 1200;
        canvas.height = 630;
        const c = canvas.getContext("2d");
        const box = (x, y, w, h, r, fill) => {
          c.fillStyle = fill;
          c.beginPath();
          c.roundRect(x, y, w, h, r);
          c.fill();
        };
        box(0, 0, 1200, 630, 0, "#fcf9f5");
        for (const r of [412, 334, 260, 188]) {
          c.beginPath();
          c.arc(992, 306, r, 0, 7);
          c.strokeStyle = color + "20";
          c.lineWidth = 2;
          c.stroke();
        }
        c.save();
        c.translate(972, 309);
        c.rotate(0.16);
        box(-126, -126, 252, 252, 56, color);
        c.restore();
        c.shadowColor = "#1a122227";
        c.shadowBlur = 28;
        c.shadowOffsetY = 12;
        box(815, 189, 252, 252, 56, "white");
        c.shadowColor = "transparent";
        const img = new Image();
        img.src = "data:image/svg+xml," + encodeURIComponent(svg);
        await img.decode();
        c.drawImage(img, 875, 249);
        c.drawImage(window.logo, 88, 73, 66, 66);
        c.fillStyle = "#202330";
        c.font = "750 40px Inter";
        c.fillText("ToolQube", 170, 121);
        c.font = "650 26px Inter";
        c.fillStyle = color;
        c.fillText(label, 92, 224);
        let lines, size;
        for (size = 88; size >= 40; size -= 2) {
          c.font = "760 " + size + "px Inter";
          c.letterSpacing = "-1.5px";
          lines = [""];
          for (const word of title.split(" ")) {
            const next = (lines.at(-1) + " " + word).trim();
            if (c.measureText(next).width > 680) lines.push(word);
            else lines[lines.length - 1] = next;
          }
          if (
            lines[0] &&
            lines.length <= 3 &&
            lines.length * size * 1.1 <= 238 &&
            lines.every((l) => c.measureText(l).width <= 680)
          )
            break;
        }
        if (size < 40) throw Error(title);
        c.fillStyle = "#191e29";
        lines.forEach((l, i) =>
          c.fillText(l, 88, 266 + size * (0.83 + i * 1.1)),
        );
        box(92, 538, 48, 6, 3, "#BC5636");
        c.fillStyle = "#454b59";
        c.letterSpacing = "0px";
        c.font = "520 24px Inter";
        c.fillText("Runs in your browser", 158, 550);
        return canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
      },
      { title, label, color, svg },
    );
    fs.writeFileSync(
      "public/social/" + key + ".jpg",
      Buffer.from(result, "base64"),
    );
  }
  console.timeEnd("cards");
} finally {
  await b.close();
}
