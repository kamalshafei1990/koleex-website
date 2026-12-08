import { resolvePublicSiteState } from "@/lib/coming-soon";
import { hubPages, hubArticleList } from "@/lib/hub";
import { CONTENT_LANGS } from "@/i18n/config";
import { includeInSitemap, validCanonicalPath } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** Opt-in discovery only. No internal fields, draft fetches or crawling/training promises. */
export async function GET() {
  const site = await resolvePublicSiteState();
  const headers = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (site.comingSoon || site.aiDiscovery !== true) return new Response("Not found\n", { status: 404, headers });
  const [pages, stories] = await Promise.all([hubPages(), hubArticleList({ page: 1, pageSize: 50 })]);
  const redirected = new Set((site.redirects ?? []).filter(r => r.enabled).map(r => r.from));
  const paths = new Set<string>(["/products", "/stories", "/contact"]);
  // Page labels are derived from safe paths, never internal CMS names or drafts.
  for (const page of pages) {
    const path = page.path ?? (page.slug === "home" ? "/" : `/${page.slug}`);
    if (!validCanonicalPath(path)) continue;
    if ((page.version ?? 0) > 0 && includeInSitemap(page, path)) paths.add(path);
    else paths.delete(path);
  }
  for (const story of stories.articles) {
    const path = `/stories/${story.slug}`;
    if (story.version > 0 && validCanonicalPath(path) && includeInSitemap(story, path)) paths.add(path);
  }
  const selected = [...paths].filter(path => !redirected.has(path)).slice(0, 150);
  const lines = ["# Koleex International Group", "", "> Public website content guide.", "", `Base URL: ${site.publicBaseUrl}/`, "", "Links lead to published HTML pages. This is a limited discovery guide, not a complete archive. Use the sitemap for the full public index.", ""];
  for (const lang of CONTENT_LANGS) {
    lines.push(`## ${lang}`, "", ...selected.map(path => `- [${path === "/" ? "Home" : path.slice(1)}](${site.publicBaseUrl}/${lang}${path === "/" ? "" : path})`), "");
  }
  lines.push("## Index", "", `- [Sitemap](${site.publicBaseUrl}/sitemap.xml)`, "");
  return new Response(lines.join("\n"), { headers });
}
