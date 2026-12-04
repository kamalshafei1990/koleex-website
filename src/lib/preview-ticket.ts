import { createHmac, timingSafeEqual } from "node:crypto";

export interface PreviewTicket { slug: string; lang: string; parent: string; exp: number; kind: "page" | "post" }

/** Every draft request validates its own page, language, parent and expiry.
 * No browser cookie grants access to unrelated drafts or bypasses Coming Soon.
 */
export function verifyPreviewTicket(params: URLSearchParams, now = Date.now()): PreviewTicket | null {
  const key = (process.env.WEBSITE_BRIDGE_KEY ?? "").trim();
  const slug = params.get("slug") ?? "", lang = params.get("lang") ?? "en";
  const parent = params.get("parent") ?? "", sig = params.get("sig") ?? "";
  const exp = Number(params.get("exp"));
  const kind = params.get("kind") ?? "page";
  const seconds = Math.floor(now / 1000);
  if (!key || (kind !== "page" && kind !== "post") || params.get("v") !== "2" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 120
      || !/^[a-z]{2}$/.test(lang) || !Number.isInteger(exp) || exp <= seconds || exp > seconds + 660
      || !/^[a-f0-9]{64}$/.test(sig)) return null;
  if (parent) {
    try {
      const url = new URL(parent);
      if (url.origin !== parent || url.username || url.password ||
          (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) return null;
    } catch { return null; }
  }
  const scope = kind === "post" ? `post/${slug}` : slug;
  const expected = createHmac("sha256", key).update(`preview-v2:${scope}:${exp}:${lang}:${parent}`).digest();
  return timingSafeEqual(Buffer.from(sig, "hex"), expected) ? { slug, lang, parent, exp, kind } : null;
}
