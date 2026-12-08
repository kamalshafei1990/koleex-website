import type { HubSiteChromeNav } from "./hub";
import type { NavItem } from "@/data/navigation";
import { isLang } from "@/i18n/config";

export function chromeText(value: { en?: string; zh?: string; ar?: string } | undefined, lang: string): string {
  if (!value) return "";
  return ((lang === "ar" || lang === "zh" ? value[lang] : value.en) || value.en || "").trim();
}

/** Reject legacy unsafe values as well as validating newly saved Hub links. */
export function safeChromeHref(value: string): boolean {
  if (!value || value.length > 2048 || /[\u0000-\u0020\u007f\\]/.test(value)) return false;
  if (value.startsWith("/")) {
    if (value.startsWith("//")) return false;
    try {
      const path = value.split(/[?#]/)[0];
      const decoded = decodeURIComponent(path);
      return !/%(?:2f|5c)/i.test(path) && !/[\u0000-\u0020\u007f\\]/.test(decoded) && !decoded.split("/").some(part => part === "." || part === "..");
    } catch { return false; }
  }
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
}

/** Preserve author order and deliberate empty menus; do not expose withdrawn pages. */
export function visibleChromeNavigation(rows: HubSiteChromeNav[] | undefined, fallback: NavItem[], lang: string, publishedPaths: string[], publicBaseUrl?: string): NavItem[] {
  const allowed = new Set(["/products", "/stories", "/careers", "/contact", "/catalogs", ...publishedPaths]);
  const normalize = (href: string): string | null => {
    if (!safeChromeHref(href)) return null;
    if (!href.startsWith("/")) {
      try {
        const link = new URL(href);
        if (!publicBaseUrl || link.origin !== new URL(publicBaseUrl).origin) return href;
        href = link.pathname + link.search + link.hash;
      } catch { return null; }
    }
    let path = href.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
    const parts = path.split("/");
    if (isLang(parts[1])) path = "/" + parts.slice(2).join("/");
    return allowed.has(path) ? href : null;
  };
  const candidates: NavItem[] = rows === undefined ? fallback : rows.filter(row => row.visible).map(row => ({ id: row.id, label: chromeText(row.label, lang), href: row.href, localized: true }));
  return candidates.flatMap(item => { const href = normalize(item.href); return href && item.label ? [{ ...item, href }] : []; });
}
