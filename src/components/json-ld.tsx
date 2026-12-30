type Identified = { "@id": string };
type Named = Identified & {
  name: string;
  url: string;
  description: string;
  inLanguage: string;
};
type Entry = { "@type": "ListItem"; position: number; name: string };
type Entity =
  | (Named & { "@type": "WebSite" })
  | (Named & {
      "@type": "WebPage" | "AboutPage" | "CollectionPage";
      isPartOf: Identified;
      breadcrumb?: Identified;
      mainEntity?: Identified;
    })
  | (Named & {
      "@type": "WebApplication";
      applicationCategory: string;
      browserRequirements: string;
      isAccessibleForFree: boolean;
      featureList: string;
    })
  | (Identified & {
      "@type": "ItemList";
      numberOfItems: number;
      itemListElement: (Entry & { url: string })[];
    })
  | (Identified & {
      "@type": "BreadcrumbList";
      itemListElement: (Entry & { item?: string })[];
    });

export function serializeJsonLd(value: unknown) {
  return JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );
}
export function JsonLd({ data }: { data: Entity }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: serializeJsonLd({ "@context": "https://schema.org", ...data }),
      }}
    />
  );
}
