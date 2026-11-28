/* ---------------------------------------------------------------------------
   POST /api/visit — a person on the Coming Soon teaser. The browser talks
   only to this site. This server tells the Hub, with the bridge key, a keyed
   hash of the place — never the address, and never the browser's name.
   Every answer is 204. A missing key, a Hub that does not answer, a robot,
   or a bad request changes nothing on the page.
   --------------------------------------------------------------------------- */

import { randomBytes } from "node:crypto";
import { cookies, draftMode } from "next/headers";
import { NextResponse } from "next/server";
import { hubPlaceHash, hubPost } from "@/lib/hub";

export const dynamic = "force-dynamic";

const BODY_MAX = 2 * 1024;
const COOKIE = "kx_vs";
const COOKIE_MAX_AGE = 21600;
const SESSION_RE = /^[a-f0-9]{32}$/;
const HUB_PREVIEW_HOST = "hub.koleexgroup.com";

/* The listed crawlers, plus the same kind of scripted client. Phone brands
   that merely contain the letters "bot" (Cubot) are not in this list. */
const SCRIPTED_UA =
  /googlebot|bingbot|baiduspider|yandex|bytespider|curl|wget|python-requests|headlesschrome|headless|phantomjs|puppeteer|playwright|selenium|scrapy|go-http-client|slurp|duckduckbot|facebookexternalhit|twitterbot|linkedinbot|semrush|ahrefs|petalbot|applebot|gptbot|amazonbot|spider|crawler/i;

type VisitKind = "start" | "heartbeat" | "end";

/** Only this site's own pages send here. Same check as POST /api/leads. */
function sameSite(req: Request): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function isScriptedUa(ua: string | null): boolean {
  if (!ua) return false;
  return SCRIPTED_UA.test(ua);
}

function visitKind(value: unknown): VisitKind | null {
  if (value === "start" || value === "heartbeat" || value === "end") return value;
  return null;
}

function visitPath(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value.length < 1 || value.length > 200) return null;
  if (!value.startsWith("/") || value.includes("//") || value.includes("\\")) return null;
  if (value.includes("?") || value.includes("#") || /[\s\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}

function countryCode(req: Request): string | null {
  const raw = (req.headers.get("x-vercel-ip-country") ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(raw) ? raw : null;
}

function readSession(value: string | undefined): string | null {
  const session = (value ?? "").trim().toLowerCase();
  return SESSION_RE.test(session) ? session : null;
}

function mintSession(): string {
  return randomBytes(16).toString("hex");
}

/** Hub's signed preview, or the Website app's live-preview iframe. */
async function isOwnerPreview(req: Request): Promise<boolean> {
  try {
    if ((await draftMode()).isEnabled === true) return true;
  } catch {
    /* Unreadable draft state: do not tell the Hub. */
    return true;
  }
  if (req.headers.get("sec-fetch-dest") !== "iframe") return false;
  const referer = req.headers.get("referer");
  if (!referer) return false;
  try {
    return new URL(referer).hostname === HUB_PREVIEW_HOST;
  } catch {
    return false;
  }
}

function noContent(session?: string): NextResponse {
  const res = new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
  if (session) {
    res.cookies.set(COOKIE, session, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: COOKIE_MAX_AGE,
    });
  }
  return res;
}

export async function POST(req: Request) {
  try {
    if (!sameSite(req)) return noContent();
    if (isScriptedUa(req.headers.get("user-agent"))) return noContent();
    if (await isOwnerPreview(req)) return noContent();

    const raw = await req.text();
    if (raw.length > BODY_MAX) return noContent();

    let body: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return noContent();
      body = parsed as Record<string, unknown>;
    } catch {
      return noContent();
    }

    const kind = visitKind(body.kind);
    const path = visitPath(body.path);
    if (!kind || !path) return noContent();

    const existing = readSession((await cookies()).get(COOKIE)?.value);
    const session = existing ?? mintSession();
    if (!SESSION_RE.test(session)) return noContent();

    const address =
      (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ||
      req.headers.get("x-real-ip") ||
      "";

    await hubPost("/visits", {
      kind,
      path,
      session,
      placeHash: hubPlaceHash(address),
      country: countryCode(req),
    });

    return noContent(existing ? undefined : session);
  } catch {
    return noContent();
  }
}
