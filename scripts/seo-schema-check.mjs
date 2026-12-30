import fs from "node:fs";
import sharp from "sharp";
import { TOOLS, liveSections, SECTION_LABELS } from "../src/lib/tools.ts";
import { SITE_URL, SITE_NAME } from "../src/lib/site.ts";

const base = process.env.TOOLQUBE_BASE_URL || "http://localhost:3100";
// Category modules have type-only imports. Node 24 reads these trusted TS records directly.
const records = Object.assign(
  {},
  ...(await Promise.all(
    liveSections().map(async (section) => {
      const data = await import("../src/lib/seo/categories/" + section + ".ts");
      return data[section.toUpperCase() + "_SEO"];
    }),
  )),
);
const paths = [
  "/",
  "/tools",
  "/about",
  "/features",
  ...liveSections().map((s) => "/categories/" + s),
  ...TOOLS.map((t) => "/tools/" + t.slug),
];
const decode = (s) =>
  s
    ?.replaceAll("&amp;", "&")
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">");
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function audit(path) {
  const url = SITE_URL + path,
    tool = TOOLS.find((t) => path === "/tools/" + t.slug),
    category = path.startsWith("/categories/") ? path.split("/")[2] : null;
  const section = category || tool?.section,
    live = tool?.status === "live",
    trail = !!section;
  const errors = [];
  const check = (ok, msg) => {
    if (!ok) errors.push(msg);
    return !!ok;
  };
  const response = await fetch(base + path, { redirect: "manual" });
  check(response.status === 200, "HTTP " + response.status);
  const html = await response.text();
  const head = html.split("</head>")[0];
  const tags = {};
  for (const m of head.matchAll(
    /<meta (?:name|property)="([^"]+)" content="([^"]*)"/g,
  )) {
    if (/^(og:|twitter:|description$)/.test(m[1]))
      check(!(m[1] in tags), "duplicate " + m[1]);
    tags[m[1]] = decode(m[2]);
  }
  const canonicals = [
    ...head.matchAll(/<link rel="canonical" href="([^"]+)"/g),
  ];
  const canonical = canonicals[0]?.[1];
  check(
    canonicals.length === 1 && canonical === (path === "/" ? SITE_URL : url),
    "canonical",
  );
  const indexable = !tags.robots?.includes("noindex");
  check(
    indexable === (!tool || live) &&
      (indexable || tags.robots === "noindex, follow"),
    "robots",
  );
  const nodes = [];
  let syntax = true;
  for (const m of html.matchAll(
    /<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs,
  )) {
    try {
      nodes.push(JSON.parse(m[1]));
    } catch {
      syntax = false;
    }
  }
  check(syntax, "JSON syntax");
  const types = nodes.map((n) => n?.["@type"]),
    ids = nodes.map((n) => n?.["@id"]);
  const kind =
    category || path === "/tools"
      ? "CollectionPage"
      : path === "/about"
        ? "AboutPage"
        : "WebPage";
  const expected = [
    kind,
    ...(live ? ["WebApplication"] : []),
    ...(trail ? ["BreadcrumbList"] : []),
    ...(category ? ["ItemList"] : []),
    ...(path === "/" ? ["WebSite"] : []),
  ];
  check(
    same([...types].sort(), expected.sort()) &&
      new Set(ids).size === ids.length,
    "missing or duplicate entities",
  );
  const node = (k) => nodes.find((n) => n?.["@type"] === k) || {};
  const site = SITE_URL + "/#website",
    page = node(kind);
  // Only references to the homepage website may resolve outside this document.
  JSON.stringify(nodes, (key, value) => {
    if (key === "@id")
      check(
        ids.includes(value) || value === site,
        "unresolved reference " + value,
      );
    return value;
  });
  const semantic = check(
    nodes.length &&
      nodes.every(
        (n) =>
          n?.["@context"] === "https://schema.org" &&
          typeof n["@id"] === "string" &&
          (n.itemListElement
            ? Array.isArray(n.itemListElement) &&
              n.itemListElement.every(
                (x, i) =>
                  x["@type"] === "ListItem" && x.position === i + 1 && x.name,
              )
            : n.name &&
              n.description &&
              n.url === url &&
              n.inLanguage === "en"),
      ),
    "schema shape",
  );
  const title = decode(head.match(/<title>(.*?)<\/title>/)?.[1]);
  check(
    page["@id"] === url + "#webpage" &&
      page.isPartOf?.["@id"] === site &&
      page.description === tags.description &&
      page.name ===
        (tool?.title ||
          (category ? decode(html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1]) : title)),
    "page identity",
  );
  if (path === "/")
    check(
      node("WebSite")["@id"] === site && node("WebSite").name === SITE_NAME,
      "website",
    );
  if (!live && !category) check(!page.mainEntity, "unexpected main entity");
  if (live) {
    const a = node("WebApplication");
    check(
      tags.description === records[tool.slug]?.metaDescription &&
        title === records[tool.slug]?.seoTitle + " · " + SITE_NAME,
      "Phase 4 copy",
    );
    check(
      a["@id"] === url + "#application" &&
        page.mainEntity?.["@id"] === a["@id"] &&
        a.name === tool.title &&
        a.description === tags.description &&
        a.featureList === tool.short &&
        a.applicationCategory === SECTION_LABELS[section] &&
        a.isAccessibleForFree === true &&
        a.browserRequirements?.includes("JavaScript"),
      "application",
    );
  }
  check(
    !/pdfnova|toolnova|"(?:aggregateRating|review|ratingCount|downloadCount|offers|operatingSystem|softwareVersion|author|publisher|sameAs|award)"\s*:/i.test(
      JSON.stringify([nodes, tags, canonical]),
    ),
    "legacy brand or unsupported claim",
  );
  let breadcrumb = null;
  if (trail) {
    const labels = [
      "Home",
      "Tools",
      SECTION_LABELS[section],
      ...(tool ? [tool.title] : []),
    ];
    const routes = [
      "/",
      "/tools",
      "/categories/" + section,
      ...(tool ? [path] : []),
    ];
    const nav =
      html.match(/<nav aria-label="Breadcrumb">(.*?)<\/nav>/s)?.[1] || "";
    const crumbs = node("BreadcrumbList");
    breadcrumb = check(
      crumbs["@id"] === url + "#breadcrumb" &&
        page.breadcrumb?.["@id"] === crumbs["@id"] &&
        same(
          [...nav.matchAll(/<span class="truncate">([^<]+)</g)].map((m) =>
            decode(m[1]),
          ),
          labels,
        ) &&
        same(
          [...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1]),
          routes.slice(0, -1),
        ) &&
        same(
          crumbs.itemListElement?.map((x) => [x.position, x.name, x.item]),
          labels.map((l, i) => [i + 1, l, SITE_URL + routes[i]]),
        ),
      "breadcrumb",
    );
  }
  if (category) {
    const list = node("ItemList"),
      tools = TOOLS.filter((t) => t.section === section && t.status === "live");
    const main = html.split("<main")[1]?.split("</main>")[0] || "";
    check(
      list["@id"] === url + "#list" &&
        page.mainEntity?.["@id"] === list["@id"] &&
        list.numberOfItems === tools.length &&
        same(
          list.itemListElement?.map((x) => [x.position, x.name, x.url]),
          tools.map((t, i) => [i + 1, t.title, SITE_URL + "/tools/" + t.slug]),
        ) &&
        same(
          [...main.matchAll(/href="\/tools\/([^"]+)"/g)].map((m) => m[1]),
          tools.map((t) => t.slug),
        ) &&
        same(
          [...main.matchAll(/<h3[^>]*>(.*?)<\/h3>/gs)]
            .slice(0, tools.length)
            .map((m) => decode(m[1])),
          tools.map((t) => t.title),
        ),
      "category listing",
    );
  }
  const image = tags["og:image"],
    file = "/social/" + (path.slice(1).replaceAll("/", "-") || "home") + ".jpg";
  const matches = (prefix, values) =>
    Object.entries(values).every(
      ([key, value]) => value && tags[prefix + ":" + key] === value,
    );
  const openGraph = check(
    matches("og", {
      title,
      description: tags.description,
      url: canonical,
      type: "website",
      locale: "en_US",
      site_name: SITE_NAME,
      image: SITE_URL + file,
      "image:alt": title,
      "image:width": "1200",
      "image:height": "630",
    }),
    "OG",
  );
  const twitter = check(
    matches("twitter", {
      title,
      description: tags.description,
      card: "summary_large_image",
      image: SITE_URL + file,
      "image:alt": title,
    }) &&
      !tags["twitter:creator"] &&
      !tags["twitter:site"],
    "Twitter",
  );
  let dimensions = null,
    bytes = 0;
  try {
    const r = await fetch(base + file, { redirect: "manual" });
    const raw = Buffer.from(await r.arrayBuffer());
    bytes = raw.length;
    const { info } = await sharp(raw)
      .raw()
      .toBuffer({ resolveWithObject: true });
    dimensions = [info.width, info.height];
    check(
      r.status === 200 &&
        r.headers.get("content-type") === "image/jpeg" &&
        same(dimensions, [1200, 630]) &&
        raw.equals(fs.readFileSync("public" + file)),
      "image",
    );
  } catch {
    errors.push("image decode");
  }
  return {
    url,
    pageType: tool
      ? live
        ? "tool"
        : "coming-soon"
      : category
        ? "category"
        : path === "/"
          ? "home"
          : path.slice(1),
    category: section ?? null,
    indexable,
    canonical,
    types,
    ids,
    breadcrumb,
    openGraph,
    twitter,
    image,
    dimensions,
    bytes,
    syntax,
    semantic,
    errors,
    warnings: bytes > 200000 ? ["Large image"] : [],
    eligibilityLimitations: live
      ? [
          "No verified ratings, reviews or Offer. Ineligible for Google software rich results.",
        ]
      : [],
    validation: errors.length ? "fail" : "pass",
  };
}
const pages = [];
for (let i = 0; i < paths.length; i += 6)
  pages.push(...(await Promise.all(paths.slice(i, i + 6).map(audit))));
const failed = pages.filter((p) => p.errors.length);
fs.writeFileSync(
  "docs/seo-schema-coverage.json",
  JSON.stringify(
    {
      scope:
        "Local HTTP checks and selected Schema.org rules, not official Google validation",
      pages,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  pages.length,
  "pages",
  failed.length,
  "failures",
  failed.slice(0, 5).map((p) => [p.url, p.errors]),
);
if (failed.length) process.exitCode = 1;
