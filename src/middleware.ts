/* ---------------------------------------------------------------------------
   middleware — every page lives under a language (/en, /ar, /zh …). A path
   without one is sent to the visitor's language (owner, 30/09/2026:
   automatic): the language they read last (cookie), else their country's
   (Vercel's x-vercel-ip-country), else their browser's, else English.
   ?region=<slug> on a page keeps the region they chose (the region
   selector), and the visitor's real country is kept for the region
   suggestion — never a guessed one.
   --------------------------------------------------------------------------- */

import { NextResponse, type NextRequest } from "next/server";
import { countryToLanguage, regions } from "@/data/regions";
import { DEFAULT_LANG, isLang } from "@/i18n/config";
import { resolvePublicSiteState } from "@/lib/coming-soon";

const YEAR = 60 * 60 * 24 * 365;
const cookieOpts = { path: "/", maxAge: YEAR, sameSite: "lax" as const };

function browserLang(header: string | null): string | null {
  for (const part of (header ?? "").split(",")) {
    const code = part.split(";")[0].trim().toLowerCase().split("-")[0];
    if (isLang(code)) return code;
  }
  return null;
}

function pickLang(req: NextRequest): string {
  const saved = req.cookies.get("koleex_lang")?.value;
  if (isLang(saved)) return saved;
  const country = (req.headers.get("x-vercel-ip-country") ?? "").toUpperCase();
  const byCountry = countryToLanguage[country];
  if (isLang(byCountry)) return byCountry;
  return browserLang(req.headers.get("accept-language")) ?? DEFAULT_LANG;
}

function barePath(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

export async function middleware(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  const trustedHeaders = new Headers(req.headers);
  trustedHeaders.delete("x-koleex-public-path");

  /* Temporary public gate. "/" is rewritten to the teaser (the address bar
     stays "/"). Every other page redirects there. API routes and files are
     outside the matcher, so the Hub can still refresh and accept leads.
     Source of truth: Hub site settings when the bridge is configured.
     The isolated preview route validates its own signed ticket so Hub editors
     can preview one draft while Coming Soon stays on for visitors. */
  // This route validates a page-scoped signed ticket on every server render.
  // A forged/old Next draft cookie never bypasses the public-site gate.
  const isolatedPreview = /^\/[a-z]{2}\/preview\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pathname);
  if (isolatedPreview) {
    const res = NextResponse.next({ request: { headers: trustedHeaders } });
    res.headers.set("Cache-Control", "private, no-store");
    res.headers.set("Referrer-Policy", "no-referrer");
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }
  const site = await resolvePublicSiteState();
  if (site.comingSoon) {
    const path = barePath(pathname);
    /* Keep the teaser route reachable (rewrite target / direct visits).
       Redirecting it to "/" caused loops when the page resolved gate-off. */
    if (/^\/[a-z]{2}\/coming-soon$/.test(path)) {
      const res = NextResponse.next({ request: { headers: trustedHeaders } });
      res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    }
    if (path === "/") {
      const url = req.nextUrl.clone();
      url.pathname = "/en/coming-soon";
      const res = NextResponse.rewrite(url, { request: { headers: trustedHeaders } });
      res.headers.set("X-Robots-Tag", "noindex, nofollow");
      return res;
    }
    const url = req.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url, 307);
  }

  const first = pathname.split("/")[1] ?? "";

  if (!isLang(first)) {
    const url = req.nextUrl.clone();
    url.pathname = `/${pickLang(req)}${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(url, 307);
  }

  // Apply only approved exact public paths after gate and language resolution.
  // POST bodies, preview tickets and API requests never enter this flow.
  if (req.method === "GET" || req.method === "HEAD") {
    const path = pathname.slice(first.length + 1) || "/";
    const rule = site.redirects?.find(r => r.enabled && r.from === path);
    if (rule) {
      const destination = req.nextUrl.clone();
      destination.pathname = `/${first}${rule.to === "/" ? "" : rule.to}`;
      destination.search = "";
      const response = NextResponse.redirect(destination, rule.permanent ? 308 : 307);
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
  }

  const region = searchParams.get("region");
  if (region !== null) {
    const url = req.nextUrl.clone();
    url.searchParams.delete("region");
    const res = NextResponse.redirect(url, 307);
    if (regions.some((r) => r.slug === region)) res.cookies.set("koleex_region", region, cookieOpts);
    res.cookies.set("koleex_lang", first, cookieOpts);
    return res;
  }

  // Replace caller-supplied values; the root metadata uses only this pathname.
  trustedHeaders.set("x-koleex-public-path", pathname);
  const res = NextResponse.next({ request: { headers: trustedHeaders } });
  // Canonicals live in page metadata so approved per-page overrides have one source.
  if (req.cookies.get("koleex_lang")?.value !== first) res.cookies.set("koleex_lang", first, cookieOpts);
  const country = req.headers.get("x-vercel-ip-country");
  if (country && req.cookies.get("koleex_geo")?.value !== country) res.cookies.set("koleex_geo", country, { path: "/", maxAge: 60 * 60 * 24, sameSite: "lax" });
  return res;
}

export const config = {
  /* Pages only: not the API, Next's files, or anything with an extension. */
  matcher: ["/((?!api/|_next/|_vercel/|favicon\\.ico|.*\\.[a-zA-Z0-9]+$).*)"],
};

