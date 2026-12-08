import { validCanonicalPath } from "./seo";

export type WebsiteRedirect = { id: string; from: string; to: string; permanent: boolean; enabled: boolean };
export const MAX_WEBSITE_REDIRECTS = 100;
/** Exact, locale-free public paths only. No chains, loops or external destinations. */
export function parseWebsiteRedirects(raw: unknown): WebsiteRedirect[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_WEBSITE_REDIRECTS) return null;
  const result: WebsiteRedirect[] = [];
  const ids = new Set<string>(), paths = new Set<string>();
  for (const value of raw) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const r = value as Record<string, unknown>;
    if (typeof r.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(r.id) || ids.has(r.id)
      || !validCanonicalPath(r.from) || r.from === "/" || !validCanonicalPath(r.to)
      || r.from === r.to || paths.has(r.from) || typeof r.enabled !== "boolean" || typeof r.permanent !== "boolean") return null;
    ids.add(r.id); paths.add(r.from);
    result.push({ id: r.id, from: r.from, to: r.to, enabled: r.enabled, permanent: r.permanent });
  }
  // Disabled rules also participate: enabling one cannot introduce a latent loop.
  return result.some(r => paths.has(r.to)) ? null : result;
}
