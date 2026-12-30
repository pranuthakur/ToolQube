import { pageMetadata, PageSchema } from "@/components/page-seo";
import type { Metadata } from "next";
import { TOOLS, liveSections } from "@/lib/tools";
import HomePage from "@/components/home-page";

const liveCount = TOOLS.filter((t) => t.status === "live").length;
const categoryCount = liveSections().length;

const title = `ToolQube — ${liveCount} Free Online Tools`;
const description = `Access ${liveCount} free online tools for PDFs, images, documents, audio, video, developers and more across ${categoryCount} categories. Process your files privately in your browser.`;
export const metadata: Metadata = pageMetadata("/", title, description);

export default function Page() {
  return <>
    <PageSchema path="/" name={title} description={description} />
    <HomePage />
  </>;
}
