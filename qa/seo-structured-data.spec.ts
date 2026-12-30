import { test, expect } from "@playwright/test";
import { TOOLS, liveSections, SECTION_LABELS } from "../src/lib/tools";
import { SITE_URL } from "../src/lib/site";
import { serializeJsonLd } from "../src/components/json-ld";
function entities(html: string) {
  const nodes = [
    ...html.matchAll(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
    ),
  ].map((m) => JSON.parse(m[1]));
  expect(new Set(nodes.map((n) => n["@id"])).size).toBe(nodes.length);
  return Object.fromEntries(nodes.map((n) => [n["@type"], n]));
}
test("trusted strings cannot close the JSON script", () => {
  const value = { s: '</script><script>" & Ω \u2028 \u2029'.repeat(300) };
  expect(serializeJsonLd(value)).not.toMatch(/[<>&\u2028\u2029]/);
  expect(JSON.parse(serializeJsonLd(value))).toEqual(value);
});
test("static pages and category lists", async ({ request }) => {
  for (const path of [
    "/",
    "/tools",
    "/features",
    "/about",
    ...liveSections().map((s) => "/categories/" + s),
  ]) {
    const data = entities(await (await request.get(path)).text());
    const section = path.split("/")[2];
    const page =
      data[
        section || path === "/tools"
          ? "CollectionPage"
          : path === "/about"
            ? "AboutPage"
            : "WebPage"
      ];
    expect(page.isPartOf["@id"]).toBe(SITE_URL + "/#website");
    if (path === "/") expect(data.WebSite.name).toBe("ToolQube");
    if (section) {
      const tools = TOOLS.filter(
        (t) => t.status === "live" && t.section === section,
      );
      expect(data.ItemList.numberOfItems).toBe(tools.length);
      expect(data.ItemList.itemListElement).toEqual(
        tools.map((t, i) => ({
          "@type": "ListItem",
          name: t.title,
          url: SITE_URL + "/tools/" + t.slug,
          position: i + 1,
        })),
      );
    }
  }
});
test("every registered tool has canonical breadcrumbs and only live tools have applications", async ({
  request,
}) => {
  for (const t of TOOLS) {
    const url = SITE_URL + "/tools/" + t.slug;
    const r = await request.get("/tools/" + t.slug);
    expect(r.status()).toBe(200);
    const html = await r.text(),
      data = entities(html);
    expect(
      data.BreadcrumbList.itemListElement.map((x: { item: string }) => x.item),
    ).toEqual([
      SITE_URL + "/",
      SITE_URL + "/tools",
      SITE_URL + "/categories/" + t.section,
      url,
    ]);
    if (t.status === "live") {
      expect(data.WebApplication).toMatchObject({
        name: t.title,
        url,
        isAccessibleForFree: true,
        applicationCategory: SECTION_LABELS[t.section],
      });
      expect(data.WebPage.mainEntity["@id"]).toBe(url + "#application");
    } else {
      expect(data.WebApplication).toBeUndefined();
      expect(html).toContain("noindex, follow");
    }
    await r.dispose();
  }
});
test("case variants cannot poison valid static paths", async ({ request }) => {
  for (const slug of [
    "MERGE-PDF",
    "merge-pdf",
    "MERGE-PDF",
    "unknown-not-a-tool",
    "merge-pdf",
  ]) {
    const r = await request.get("/tools/" + slug, { maxRedirects: 0 });
    const valid = slug === "merge-pdf";
    expect(r.status()).toBe(valid ? 200 : 404);
    if (!valid) expect(entities(await r.text()).WebApplication).toBeUndefined();
  }
});
