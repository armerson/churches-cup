import { Suspense } from "react";
import { RequestLanguage } from "@/components/request-language";
import { Skeleton } from "@/components/ui";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/app-shell";
import { RegisterServiceWorker } from "./register-service-worker";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Ambassadors Tournaments",
  description:
    "Tournament registration, fixtures, results and news from Ambassadors Football.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Ambassadors",
  },
};

// A static viewport, not generateViewport() — it doesn't depend on the
// request, so the static form is the right one (see Next's
// generateViewport docs). #274296 matches the manifest's theme_color and
// the original app's branding, kept consistent deliberately.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#274296",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <RegisterServiceWorker />
        <Suspense fallback={<main className="page-container"><Skeleton cards={3} /></main>}><RequestLanguage><AppShell>{children}</AppShell></RequestLanguage></Suspense>
      </body>
    </html>
  );
}
