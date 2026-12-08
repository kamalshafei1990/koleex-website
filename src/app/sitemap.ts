import { includeInSitemap } from "@/lib/seo";
import type { MetadataRoute } from "next";
import { hubPages, hubProducts, hubTaxonomy, hubArticleList } from "@/lib/hub";
import { CONTENT_LANGS } from "@/i18n/config";
import { resolvePublicSiteState } from "@/lib/coming-soon";

/* ---------------------------------------------------------------------------
   sitemap.xml — every page in the three languages with real translations
   (English, Arabic, Chinese), each entry naming its other languages
   (hreflang): the site's own pages, the Hub's divisions, categories and
   types with products, every product (active and visible), and the pages
   published in the Page Builder. Rebuilt hourly and whenever the Hub says
   products or the taxonomy changed.
   --------------------------------------------------------------------------- */

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = await resolvePublicSiteState();
  if (site.comingSoon) return [];
  const base = site.publicBaseUrl;
  const entry = (path: string, priority: number, lastModified?: string | null): MetadataRoute.Sitemap =>
    CONTENT_LANGS.map((lang) => ({
      url: `${base}/${lang}${path}`,
      lastModified: lastModified ? new Date(lastModified) : undefined,
      priority,
      alternates: { languages: Object.fromEntries(CONTENT_LANGS.map((l) => [l, `${base}/${l}${path}`])) },
    }));

  const out: MetadataRoute.Sitemap = [
    ...entry("/products", 0.9),
    ...entry("/careers", 0.5),
    ...entry("/contact", 0.6),
    ...entry("/catalogs", 0.6),
    ...entry("/stories", 0.5),
  ];

  const divisions = await hubTaxonomy();
  for (const d of divisions.filter((x) => x.productCount > 0)) {
    out.push(...entry(`/products/${d.slug}`, 0.8));
    for (const c of d.categories.filter((x) => x.productCount > 0)) {
      out.push(...entry(`/products/${d.slug}/${c.slug}`, 0.7));
      for (const s of c.subcategories.filter((x) => x.productCount > 0)) out.push(...entry(`/products/${d.slug}/${c.slug}/${s.slug}`, 0.6));
    }
  }

  /* Every product, a hundred at a time. */
  for (let page = 1; page <= 50; page++) {
    const list = await hubProducts({ pageSize: 100, page });
    for (const p of list.items) out.push(...entry(`/product/${p.slug}`, 0.7));
    if (list.items.length < 100) break;
  }

  const own = new Set(["careers", "contact", "products", "stories", "catalogs"]);
  for (let page=1;;page++) {
    const list=await hubArticleList({page,pageSize:100});
    for (const article of list.articles.filter(a => includeInSitemap(a,`/stories/${a.slug}`))) out.push(...entry(`/stories/${article.slug}`,0.5,article.publishedAt));
    if (!list.articles.length || page*list.pageSize>=list.total) break;
  }
  for (const p of await hubPages()) {
    if ((p.version ?? 0) > 0 && !own.has(p.slug) && includeInSitemap(p,p.path ?? (p.slug === "home" ? "/" : `/${p.slug}`))) out.push(...entry(p.path==="/"?"":p.path??`/${p.slug}`, p.slug==="home"?1:0.5, p.updatedAt));
  }
  const redirected = new Set((site.redirects ?? []).filter(r => r.enabled).map(r => r.from));
  return out.filter(row => { const path = "/" + new URL(row.url).pathname.split("/").slice(2).join("/"); return !redirected.has(path); });
}
