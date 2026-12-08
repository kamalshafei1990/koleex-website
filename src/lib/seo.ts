import type { Metadata } from "next";
import type { PageDoc } from "@/types/page-doc";
import { textIn } from "@/types/page-doc";
import { CONTENT_LANGS, contentLang, isLang } from "@/i18n/config";

/** Deliberately excludes external destinations, locale prefixes and private routes. */
export function validCanonicalPath(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 200) return false;
  if (value === "/") return true;
  const first = value.split("/")[1];
  return /^\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*$/.test(value)
    && !isLang(first) && !["api", "preview", "coming-soon", "search", "choose-region"].includes(first);
}
export function canonicalAlternates(path: string, lang: string, base: string, override?: string): Metadata["alternates"] {
  const own = validCanonicalPath(path) ? path : "/";
  const destination = validCanonicalPath(override) ? override : own;
  const suffix = destination === "/" ? "" : destination;
  const canonical = `${base}/${contentLang(lang)}${suffix}`;
  // A duplicate page should not advertise conflicting hreflang alternatives.
  return { canonical, ...(destination === own ? { languages: { ...Object.fromEntries(CONTENT_LANGS.map(l => [l,`${base}/${l}${suffix}`])), "x-default": `${base}/en${suffix}` } } : {}) };
}
/** Only the middleware-populated, query-free path is used for generic routes. */
export function requestAlternates(path: string | null, base: string): Metadata["alternates"] | undefined {
  if (!path) return undefined;
  const parts = path.split("/"), lang = parts[1];
  if (!isLang(lang)) return undefined;
  const rest = "/" + parts.slice(2).join("/");
  if (!validCanonicalPath(rest)) return undefined;
  return canonicalAlternates(rest, lang, base);
}
export function documentMetadata(doc: PageDoc, path: string, lang: string, base: string, titleFallback = "Koleex", descriptionFallback?: string): Metadata {
  const locale = contentLang(lang);
  const title = textIn(doc.seo.title, locale) || titleFallback;
  const description = textIn(doc.seo.description, locale) || descriptionFallback;
  const image = doc.seo.image;
  const images = image?.url ? [{ url: image.url, alt: textIn(image.alt,locale) }] : undefined;
  return { title, description, robots: { index: doc.seo.noIndex !== true, follow: true },
    alternates: canonicalAlternates(path,lang,base,doc.seo.canonicalPath),
    openGraph: { title, description, images }, twitter: { card: images ? "summary_large_image" : "summary", title, description, images } };
}
/** Noindex is a search preference, not withdrawal. Navigation remains available. */
export function includeInSitemap(row: { noIndex?: boolean; canonicalPath?: string }, path: string): boolean {
  return row.noIndex !== true && (!validCanonicalPath(row.canonicalPath) || row.canonicalPath === path);
}
