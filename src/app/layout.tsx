import type { Metadata, Viewport } from "next";
import { Playfair_Display, DM_Sans, DM_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { ClientReadinessGate } from "@/components/client-readiness-gate";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { Toaster } from "@/components/toaster";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  display: "swap",
});
const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});
const dmMono = DM_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-dm-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  alternates: { canonical: "/" },
  title: {
    default: "ToolQube — Everything You Need. One Powerful Toolkit.",
    template: "%s · ToolQube",
  },
  description:
    "Hundreds of free tools to convert, edit, compress and organize PDFs, images, text and documents — all in one place, private, in your browser.",
  openGraph: {
    title: "ToolQube — Everything You Need. One Powerful Toolkit.",
    description:
      "Merge, split, compress, convert and organize PDFs — free, private, entirely in your browser.",
    url: "/",
    siteName: SITE_NAME,
    type: "website",
    images: [{ url: "/icon-512.png", width: 512, height: 512 }],
  },
  twitter: {
    card: "summary",
    title: "ToolQube — Everything You Need. One Powerful Toolkit.",
    description:
      "Merge, split, compress, convert and organize PDFs — free, private, entirely in your browser.",
    images: ["/icon-512.png"],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5EBDD" },
    { media: "(prefers-color-scheme: dark)", color: "#1D1B19" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${playfair.variable} ${dmSans.variable} ${dmMono.variable}`}>
      <body className="min-h-screen antialiased">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <ClientReadinessGate>
            <div className="relative z-10 flex min-h-screen flex-col">
              <Navbar />
              <main className="flex-1">{children}</main>
              <Footer />
              <Toaster />
            </div>
          </ClientReadinessGate>
        </ThemeProvider>
      </body>
    </html>
  );
}
