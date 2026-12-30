import type { Metadata } from "next";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { SECTION_LABELS, type Tool } from "@/lib/tools";
import { JsonLd } from "./json-ld";

export function pageMetadata(
  path: string,
  title: string,
  description: string,
  index = true,
): Metadata {
  const url = SITE_URL + path;
  const image = {
    url:
      SITE_URL +
      "/social/" +
      (path.slice(1).replaceAll("/", "-") || "home") +
      ".jpg",
    width: 1200,
    height: 630,
    alt: title,
  };
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    ...(!index ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title,
      description,
      url,
      siteName: SITE_NAME,
      type: "website",
      locale: "en_US",
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

type Props = {
  path: string;
  name: string;
  description: string;
  tool?: Tool;
  tools?: Tool[];
};
export function PageSchema({ path, name, description, tool, tools }: Props) {
  const url = SITE_URL + path;
  const website = { "@id": SITE_URL + "/#website" };
  const common = { url, name, description, inLanguage: "en" };
  const app = tool?.status === "live";
  const mainEntity = tools
    ? { "@id": url + "#list" }
    : app
      ? { "@id": url + "#application" }
      : undefined;
  return (
    <>
      {path === "/" && (
        <JsonLd
          data={{ ...common, ...website, "@type": "WebSite", name: SITE_NAME }}
        />
      )}
      <JsonLd
        data={{
          ...common,
          "@type":
            tools || path === "/tools"
              ? "CollectionPage"
              : path === "/about"
                ? "AboutPage"
                : "WebPage",
          "@id": url + "#webpage",
          isPartOf: website,
          mainEntity,
          breadcrumb:
            tool || tools ? { "@id": url + "#breadcrumb" } : undefined,
        }}
      />
      {tool && app && (
        <JsonLd
          data={{
            ...common,
            "@type": "WebApplication",
            "@id": url + "#application",
            applicationCategory: SECTION_LABELS[tool.section],
            isAccessibleForFree: true,
            browserRequirements:
              "Requires JavaScript and a modern browser. Feature support varies by browser.",
            featureList: tool.short,
          }}
        />
      )}
      {tools && (
        <JsonLd
          data={{
            "@type": "ItemList",
            "@id": url + "#list",
            numberOfItems: tools.length,
            itemListElement: tools.map((t, i) => ({
              "@type": "ListItem",
              position: i + 1,
              name: t.title,
              url: SITE_URL + "/tools/" + t.slug,
            })),
          }}
        />
      )}
    </>
  );
}
