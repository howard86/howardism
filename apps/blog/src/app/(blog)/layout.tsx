import "@/styles/globals.css";

import type { Metadata, Viewport } from "next";
import { Fraunces, JetBrains_Mono, Newsreader } from "next/font/google";
import type { ChildrenProps } from "react";

import { FragmentHistory } from "@/components/fragment-history";
import GoogleAnalytics from "@/components/google-analytics";
import { InitTweaksScript } from "@/components/tweaks/init-tweaks-script";
import { TweaksProvider } from "@/components/tweaks/tweaks-provider";
import { isPagesExport } from "@/config/deploy-target";
import { env } from "@/config/env";
import {
  BLOG_CSP_DIRECTIVES,
  serializeMetaCsp,
} from "@/config/security-headers";

import {
  AUTHOR_EMAIL,
  AUTHOR_NAME,
  SITE_DEFAULT_TITLE,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE_TEMPLATE,
} from "../constants";
import { OfflineRegistration } from "../offline-registration";
import { buildPageMetadata } from "./shared-metadata";

const fraunces = Fraunces({
  subsets: ["latin"],
  axes: ["opsz"],
  weight: "variable",
  style: "normal",
  variable: "--font-display",
  display: "swap",
});

const frauncesItalic = Fraunces({
  subsets: ["latin"],
  axes: ["opsz"],
  weight: "variable",
  style: "italic",
  variable: "--font-display-italic",
  display: "swap",
  preload: false,
});

// No opsz axis: Newsreader only sets 12.5–18.5px text, near the default
// 16px instance, and the axis more than doubles each file (130KB → 57KB).
const newsreader = Newsreader({
  subsets: ["latin"],
  weight: "variable",
  style: "normal",
  variable: "--font-body",
  display: "swap",
});

const newsreaderItalic = Newsreader({
  subsets: ["latin"],
  weight: "variable",
  style: "italic",
  variable: "--font-body-italic",
  display: "swap",
  preload: false,
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: "variable",
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  ...buildPageMetadata({
    path: "/",
    title: SITE_DEFAULT_TITLE,
    description: SITE_DESCRIPTION,
    emails: AUTHOR_EMAIL,
  }),
  metadataBase: new URL(env.NEXT_PUBLIC_DOMAIN_NAME),
  title: {
    template: SITE_TITLE_TEMPLATE,
    default: SITE_DEFAULT_TITLE,
  },
  generator: "Next.js",
  applicationName: SITE_NAME,
  referrer: "origin-when-cross-origin",
  authors: [{ name: AUTHOR_NAME }],
  creator: AUTHOR_NAME,
  publisher: SITE_NAME,
  robots: {
    index: true,
    follow: true,
    nocache: false,
    googleBot: { "max-image-preview": "large" },
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16", type: "image/x-icon" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f3eb" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1218" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: ChildrenProps) {
  return (
    <html
      className={`bg-muted bg-texture antialiased motion-safe:scroll-smooth ${fraunces.variable} ${frauncesItalic.variable} ${newsreader.variable} ${newsreaderItalic.variable} ${jetbrainsMono.variable}`}
      data-scroll-behavior="smooth"
      lang="en"
      suppressHydrationWarning
    >
      <head>
        {isPagesExport ? (
          <meta
            content={serializeMetaCsp(BLOG_CSP_DIRECTIVES)}
            httpEquiv="Content-Security-Policy"
          />
        ) : null}
        <InitTweaksScript />
      </head>
      <body>
        <FragmentHistory />
        {isPagesExport ? <OfflineRegistration /> : null}
        <TweaksProvider>
          <div className="fixed inset-0 flex justify-center sm:px-8">
            <div className="flex w-full max-w-7xl lg:px-8">
              <div className="bg-background ring-border w-full ring-1" />
            </div>
          </div>
          {children}
          {env.NEXT_PUBLIC_GA_MEASUREMENT_ID ? (
            <GoogleAnalytics
              measurementId={env.NEXT_PUBLIC_GA_MEASUREMENT_ID}
            />
          ) : null}
        </TweaksProvider>
      </body>
    </html>
  );
}
