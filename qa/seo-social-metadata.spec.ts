import { test, expect } from "@playwright/test";
import sharp from "sharp";
import { SITE_URL } from "../src/lib/site";
import { liveTools } from "../src/lib/tools";
const longest = liveTools().sort((a, b) => b.title.length - a.title.length)[0];
for (const bot of ["Googlebot", "Twitterbot", "facebookexternalhit/1.1"]) {
  test(
    bot + " receives raw branded metadata and decodable cards",
    async ({ request }) => {
      for (const path of [
        "/",
        "/tools",
        "/about",
        "/features",
        "/categories/pdf",
        "/tools/merge-pdf",
        "/tools/" + longest.slug,
      ]) {
        const headers = { "User-Agent": bot };
        const head = (
          await (await request.get(path, { headers })).text()
        ).split("</head>")[0];
        const tags = Object.fromEntries(
          [
            ...head.matchAll(
              /<meta (?:name|property)="([^"]+)" content="([^"]+)"/g,
            ),
          ].map((m) => [m[1], m[2]]),
        );
        const file =
          "/social/" + (path.slice(1).replace("/", "-") || "home") + ".jpg";
        expect(tags["og:url"]).toBe(
          head.match(/rel="canonical" href="([^"]+)"/)?.[1],
        );
        expect(tags["twitter:card"]).toBe("summary_large_image");
        for (const key of ["title", "description", "image", "image:alt"]) {
          expect(tags["og:" + key]).toBeTruthy();
          expect(tags["twitter:" + key]).toBe(tags["og:" + key]);
        }
        expect(tags["og:image"]).toBe(SITE_URL + file);
        const r = await request.get(file, { headers, maxRedirects: 0 });
        expect(r.status()).toBe(200);
        expect(r.headers()["content-type"]).toBe("image/jpeg");
        const { info, data } = await sharp(await r.body())
          .raw()
          .toBuffer({ resolveWithObject: true });
        expect([info.width, info.height]).toEqual([1200, 630]);
        if (path.endsWith(longest.slug)) {
          // The title must leave a clear gutter between the text and icon.
          for (let y = 250; y < 510; y++)
            for (let x = 780; x < 800; x++)
              if (data[(y * 1200 + x) * 3] < 110)
                throw Error("Title crossed gutter");
        }
      }
    },
  );
}
