import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Suspense } from "react";
import { AppHeader } from "@/components/AppHeader";
import { PageTransition } from "@/components/PageTransition";
import { SiteFooter } from "@/components/SiteFooter";
import { siteUrl } from "@/lib/site";
import "./globals.css";
import "@/styles/brand.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  // Canonical and Open Graph URLs are relative in pages; this makes them absolute (APP_URL).
  metadataBase: new URL(siteUrl()),
  title: { default: "wtggrlg — where to go, get ready, let's go", template: "%s — wtggrlg" },
  description: "Where to go, get ready, let's go — good spots around here, from people who live here.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b10" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={jakarta.variable}>
      <body>
        <AppHeader />
        <main>{children}</main>
        <SiteFooter />
        <Suspense fallback={null}>
          <PageTransition />
        </Suspense>
      </body>
    </html>
  );
}
