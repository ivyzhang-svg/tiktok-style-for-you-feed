import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { THEME_SCRIPT } from "@/components/ThemeSwitch";
import { EMBED_SESSION_SCRIPT } from "@/lib/embed-session";
import { FRAME_FIT_SCRIPT } from "@/lib/frame-fit";
import { Figtree } from "next/font/google";
import "./globals.css";

// Figtree: a warm, friendly sans that stays easy to read at small sizes.
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"], weight: ["400", "500"] });

// On phones, let the on-screen keyboard shrink the page (Android), so the
// comment sheet sits above it instead of behind it.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  // The browser's own bars match the app, in light and dark.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export const metadata: Metadata = {
  title: "For You feed demo · Stream Feeds",
  description:
    "A TikTok-style For You video feed, ranked by watch time, completions and rewatches, built with Stream Feeds.",
  icons: { icon: "/brand/stream-mark.svg" },
  // The picture shown when the demo link is shared (Slack, X, LinkedIn, iMessage).
  metadataBase: new URL("https://tiktok-style-for-you-feed.vercel.app"),
  openGraph: {
    title: "TikTok-style For You feed · Stream Feeds",
    description:
      "A vertical video feed ranked by watch time, completions and rewatches, built with Stream Feeds.",
    images: [{ url: "/og.jpg", width: 1280, height: 640 }],
  },
  twitter: { card: "summary_large_image", images: ["/og.jpg"] },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${figtree.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full font-sans">
        {/* Applies a saved Light or Dark choice before the page is shown. */}
        <Script id="theme" strategy="beforeInteractive">
          {THEME_SCRIPT}
        </Script>
        {/* Keeps the demo working when it's embedded in another site's page. */}
        <Script id="embed-session" strategy="beforeInteractive">
          {EMBED_SESSION_SCRIPT}
        </Script>
        {/* Keeps the desktop phone frame's shape on short windows. */}
        <Script id="frame-fit" strategy="beforeInteractive">
          {FRAME_FIT_SCRIPT}
        </Script>
        {children}
      </body>
    </html>
  );
}
