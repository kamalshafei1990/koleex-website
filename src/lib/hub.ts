/* ---------------------------------------------------------------------------
   hub — how this site reads the Koleex Hub (its ONLY data source).

   Server-side only: the bridge key (WEBSITE_BRIDGE_KEY, no NEXT_PUBLIC_
   prefix) never reaches a browser, and visitors never call the Hub or its
   database. Every answer is cached under a tag; when something changes in
   the Hub it calls /api/revalidate with the same key, and the tag's pages
   are rebuilt within seconds. A fresh release token prevents stale publication access. Hourly revalidation catches changes made
   around the Hub's own screens.

   Until the key is set, every read comes back empty — the pages show their
   empty states, never invented content. Once it is set, a Hub that does not
   answer (or answers an error) makes the read THROW: the request fails instead of silently returning stale published content
   or caching an empty page (30/09/2026). Only the Hub's own 404 means "gone".
   --------------------------------------------------------------------------- */

import { cache } from "react";
import { createHmac } from "node:crypto";
import type { HubCatalog, HubCompany, HubDivision, HubJob, HubPage, HubPageSummary, HubProduct, HubProductList } from "@/types/hub";
import type { I18nText, PageDoc } from "@/types/page-doc";
import { resolveAssetLinks } from "./asset-links";

export type HubTag = "products" | "taxonomy" | "jobs" | "company" | "catalogs" | "site" | `page:${string}`;

export type HubSiteChromeNav = {
  id: string;
  href: string;
  label: { en: string; zh: string; ar: string };
  visible: boolean;
};

export type HubSiteSettings = {
  comingSoon: boolean;
  publicBaseUrl: string;
  targetHostname?: string;
  designDirection?: string;
  chrome?: {
    nav: HubSiteChromeNav[];
    logoUrl?: string | null;
    footerNote?: { en: string; zh: string; ar: string };
    footerGroups?: Array<{ id: string; label: { en: string; zh: string; ar: string }; links: HubSiteChromeNav[] }>;
    social?: Array<{ id: string; network: string; url: string; visible: boolean }>;
    tagline?: { en: string; zh: string; ar: string };
  };
};

const HUB_URL = (process.env.HUB_URL ?? "https://hub.koleexgroup.com").trim().replace(/\/+$/, "");
const bridgeKey = () => (process.env.WEBSITE_BRIDGE_KEY ?? "").trim();
/** The fallback refresh, in seconds, for changes made around the Hub's screens. */
export const HUB_REVALIDATE = 3600;

export const hubConfigured = (): boolean => !!bridgeKey();

/** One fresh release check per server render. Data stays cached by immutable
 * release key; failed callbacks or a restarted worker cannot serve a withdrawn
 * publication on the next request. Fail closed when the release check fails. */
const currentRelease = cache(async (): Promise<string> => {
  const response = await fetch(`${HUB_URL}/api/website/v1?view=release`, {
    headers: { Authorization: `Bearer ${bridgeKey()}` }, cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Website publication status unavailable.");
  const value = await response.json();
  if (typeof value?.token !== "string" || !/^[a-f0-9]{32}$/.test(value.token)) throw new Error("Invalid publication status.");
  return value.token;
});

/** A Hub answer, or null when the key is not set or the Hub says 404 (not
 *  there, or no longer shown). A Hub that does not answer, or answers 5xx,
 *  is asked once more (a passing hiccup); anything still wrong throws. */
async function hubGet<T>(path: string, tags: HubTag[], opts: { fresh?: boolean } = {}): Promise<T | null> {
  const key = bridgeKey();
  if (!key) return null;
  const where = path.split("?")[0];
  const release = opts.fresh ? null : await currentRelease();
  const resource = `${HUB_URL}/api/website/v1${path}${release ? `${path.includes("?") ? "&" : "?"}release=${release}` : ""}`;
  for (let attempt = 1; ; attempt++) {
    const last = attempt >= 2;
    let res: Response;
    try {
      res = await fetch(resource, {
        headers: { Authorization: `Bearer ${key}` },
        /* A draft (the preview) is read fresh and never kept. */
        ...(opts.fresh ? { cache: "no-store" as const } : { next: { tags: [...tags,"website-content"], revalidate: HUB_REVALIDATE } }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (e) {
      console.error(`[hub] ${where} failed (try ${attempt}): ${e instanceof Error ? e.name : "error"}`);
      if (!last) { await new Promise((r) => setTimeout(r, 400)); continue; }
      throw new Error(`The Hub did not answer (${where}).`);
    }
    if (res.status === 404) return null;
    if (res.ok) return (await res.json()) as T;
    console.error(`[hub] ${where} answered ${res.status} (try ${attempt})`);
    if (res.status >= 500 && !last) { await new Promise((r) => setTimeout(r, 400)); continue; }
    throw new Error(`The Hub answered ${res.status} (${where}).`);
  }
}

/** Send something to the Hub (a visitor's message). Never retried — a
 *  visitor retry reuses the original submission ID. Do not follow redirects:
 *  only the configured Hub endpoint should receive the message or bridge key.
 *  503 while the key is not set, 502 when the Hub does not answer. */
export async function hubPost(path: string, body: unknown): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const key = bridgeKey();
  if (!key) return { status: 503, data: null };
  try {
    const res = await fetch(`${HUB_URL}/api/website/v1${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel().catch(() => {});
      console.error(`[hub] POST ${path} answered ${res.status}`);
      return { status: 502, data: null };
    }
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!res.ok) console.error(`[hub] POST ${path} answered ${res.status}`);
    return { status: res.status, data };
  } catch (e) {
    console.error(`[hub] POST ${path} failed: ${e instanceof Error ? e.name : "error"}`);
    return { status: 502, data: null };
  }
}

/** Where a visitor writes from, as the Hub may know it: a keyed hash of the
 *  address (the bridge key), never the address — enough to slow a flood from
 *  one place, useless to anyone without the key. */
export function hubPlaceHash(address: string): string | null {
  const key = bridgeKey();
  return key && address ? createHmac("sha256", key).update(address).digest("hex") : null;
}

/** Divisions → categories → subcategories, with how many products each shows. */
export async function hubTaxonomy(): Promise<HubDivision[]> {
  const r = await hubGet<{ divisions: HubDivision[] }>("/taxonomy", ["taxonomy"]);
  return Array.isArray(r?.divisions) ? r.divisions : [];
}

export interface ProductQuery { division?: string; category?: string; subcategory?: string; featured?: boolean; q?: string; page?: number; pageSize?: number }

export async function hubProducts(query: ProductQuery = {}): Promise<HubProductList> {
  const sp = new URLSearchParams();
  if (query.division) sp.set("division", query.division);
  if (query.category) sp.set("category", query.category);
  if (query.subcategory) sp.set("subcategory", query.subcategory);
  if (query.featured) sp.set("featured", "1");
  if (query.q) sp.set("q", query.q);
  if (query.page) sp.set("page", String(query.page));
  if (query.pageSize) sp.set("pageSize", String(query.pageSize));
  const qs = sp.toString();
  const r = await hubGet<HubProductList>(`/products${qs ? `?${qs}` : ""}`, ["products"]);
  return r && Array.isArray(r.items) ? r : { items: [], total: 0, page: 1, pageSize: query.pageSize ?? 24 };
}

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export async function hubProduct(slug: string): Promise<HubProduct | null> {
  if (!SLUG_RE.test(slug)) return null;
  const r = await hubGet<{ product: HubProduct }>(`/products/${slug}`, ["products"]);
  return r?.product ?? null;
}

export async function hubPages(): Promise<HubPageSummary[]> {
  const r = await hubGet<{ pages: HubPageSummary[] }>("/pages", ["page:*"]);
  return Array.isArray(r?.pages) ? r.pages : [];
}

/** A page: its published Page Builder document (or the old editor's
 *  sections). Ordinary routes NEVER read a draft, regardless of cookies. */
export async function hubPage(slug: string): Promise<HubPage | null> {
  if (!SLUG_RE.test(slug)) return null;
  return resolveAssetLinks(await hubGet<HubPage>(`/pages/${slug}`, [`page:${slug}`]), HUB_URL, bridgeKey());
}

/** Only the isolated signed preview page calls this after ticket validation. */
export async function hubDraftPage(slug: string, kind: "page" | "post" = "page", previewExpiry?: number): Promise<HubPage | null> {
  if (!SLUG_RE.test(slug)) return null;
  return resolveAssetLinks(await hubGet<HubPage>(`/pages/${slug}?draft=1&kind=${kind}`, [], { fresh: true }), HUB_URL, bridgeKey(), true, Date.now(), previewExpiry);
}

export interface HubArticle { slug: string; title: I18nText; excerpt: I18nText; category: "news" | "case-study" | "insight"; author: string; publishedAt: string | null; version: number; noIndex?: boolean; canonicalPath?: string; doc?: PageDoc }
/** Always fresh: withdrawal and schedules must not depend on a stale cache. */
export async function hubArticles(slug?: string): Promise<HubArticle[]> {
  if (slug && !SLUG_RE.test(slug)) return [];
  const result = await hubGet<{ articles: HubArticle[] }>(`?view=posts${slug ? `&slug=${encodeURIComponent(slug)}` : ""}`, [], { fresh: true });
  return resolveAssetLinks(Array.isArray(result?.articles) ? result.articles : [], HUB_URL, bridgeKey());
}

export async function hubArticleList(options: {page?:number;pageSize?:number;category?:string} = {}): Promise<{articles:HubArticle[];total:number;page:number;pageSize:number}> {
  const params = new URLSearchParams({view:"posts",page:String(options.page??1),pageSize:String(options.pageSize??24)});
  if (options.category) params.set("category",options.category);
  const result = await hubGet<{articles:HubArticle[];total:number;page:number;pageSize:number}>(`?${params}`,[],{fresh:true});
  return resolveAssetLinks(result && Array.isArray(result.articles) ? result : {articles:[],total:0,page:options.page??1,pageSize:options.pageSize??24}, HUB_URL, bridgeKey());
}

/** These products, in this order (a page's hand-picked products). */
export async function hubProductsBySlugs(slugs: string[]): Promise<HubProductList> {
  const picked = slugs.filter((s) => SLUG_RE.test(s)).slice(0, 24);
  if (!picked.length) return { items: [], total: 0, page: 1, pageSize: 0 };
  const r = await hubGet<HubProductList>(`/products?slugs=${picked.join(",")}`, ["products"]);
  return r && Array.isArray(r.items) ? r : { items: [], total: 0, page: 1, pageSize: 0 };
}

export async function hubJobs(): Promise<HubJob[]> {
  const r = await hubGet<{ jobs: HubJob[] }>("/jobs", [], { fresh: true });
  return Array.isArray(r?.jobs) ? r.jobs : [];
}

/** The company's details (address, phones, email) and approved facts — the
 *  same record the Hub prints on its papers. null until the key is set. */
export async function hubCompany(): Promise<HubCompany | null> {
  const r = await hubGet<{ company: HubCompany }>("/company", ["company"]);
  return r?.company ?? null;
}

/** Koleex's own catalogs the site offers (the Website app's; suppliers'
 *  catalogs never reach the bridge). */
export async function hubCatalogs(): Promise<HubCatalog[]> {
  const r = await hubGet<{ catalogs: HubCatalog[] }>("/catalogs", [], { fresh: true });
  return resolveAssetLinks(Array.isArray(r?.catalogs) ? r.catalogs : [], HUB_URL, bridgeKey());
}

/** Public gate + chrome from the Hub Website control center. */
export async function hubSite(): Promise<HubSiteSettings | null> {
  const value = await hubGet<HubSiteSettings>("/site", ["site"]);
  return value ? resolveAssetLinks(value, HUB_URL, bridgeKey()) : null;
}
