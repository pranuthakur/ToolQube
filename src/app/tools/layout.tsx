import type { Metadata } from "next";

export const metadata: Metadata = {
  alternates: { canonical: "/tools" },
  openGraph: { url: "/tools" },
};

export default function ToolsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
