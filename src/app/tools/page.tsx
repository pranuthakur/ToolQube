import { pageMetadata, PageSchema } from "@/components/page-seo";
import ToolsPage from "@/components/tools-directory";
import type { Metadata } from "next";
import { TOOLS, liveSections } from "@/lib/tools";

const liveCount = TOOLS.filter((t) => t.status === "live").length;
const categoryCount = liveSections().length;

const title = `All ${liveCount} Free Online Tools · ToolQube`;
const description = `Explore ${liveCount} free tools across ${categoryCount} categories, including PDF, image, text, audio, video, developer and calculator tools — private, in-browser processing.`;
export const metadata: Metadata = pageMetadata("/tools", title, description);

export default function Directory() {
  return <>
    <PageSchema path="/tools" name={title} description={description} />
    <ToolsPage />
  </>;
}
