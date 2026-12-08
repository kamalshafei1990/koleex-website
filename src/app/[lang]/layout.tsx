import { headers } from "next/headers";
import { requestAlternates } from "@/lib/seo";
import type { Metadata } from "next";
import "../globals.css";
import { dirOf, isLang } from "@/i18n/config";
import { resolvePublicSiteState } from "@/lib/coming-soon";
import { LangProvider } from "@/i18n/LangProvider";

/* ---------------------------------------------------------------------------
   Root layout — every page, in its language (/en, /ar, /zh … — middleware
   sends a path without one to the visitor's). <html> carries the language
   and its direction (Arabic, Urdu, Farsi right to left).

   The header, footer and Hub menu live in (site)/layout so the coming-soon
   route can render without them. The current publication is checked at request time for every language.
   --------------------------------------------------------------------------- */

// Check the current publication on every request, including builds without a
// bridge key. Individual content fetches still opt into the versioned Data Cache.
export const revalidate = 0;

export async function generateMetadata(): Promise<Metadata> {
  const site = await resolvePublicSiteState();
  return {
    metadataBase: new URL(site.publicBaseUrl),
    alternates: requestAlternates((await headers()).get("x-koleex-public-path"), site.publicBaseUrl),
    title: {
      default: "Koleex International Group",
      template: "%s | Koleex International Group",
    },
    description:
      "Koleex International Group is a global manufacturing, international-trade and technology group focused on the garment and textile industry — garment and sewing machinery above all.",
  };
}

export default async function RootLayout({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const p = await params;
  const lang = isLang(p.lang) ? p.lang : "en";
  return (
    <html lang={lang} dir={dirOf(lang)}>
      <body className="font-sans antialiased bg-black text-white">
        <LangProvider lang={lang}>{children}</LangProvider>
      </body>
    </html>
  );
}
