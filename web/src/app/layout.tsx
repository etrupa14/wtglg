import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { AppHeader } from "@/components/AppHeader";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: { default: "wtggrlg — where to go, get ready, let's go", template: "%s · wtggrlg" },
  description: "Places in the Philippines, picked and approved by people who've been. Browse, save to a plan, and navigate.",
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
        <footer className="sample-note">wtggrlg — where to go, get ready, let&apos;s go.</footer>
      </body>
    </html>
  );
}
