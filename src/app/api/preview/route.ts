/* A signed v2 preview opens one isolated page for at most ten minutes.
   No draft cookie is issued. Every render validates the same scoped ticket. */

import { NextResponse } from "next/server";
import { isLang } from "@/i18n/config";
import { verifyPreviewTicket } from "@/lib/preview-ticket";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const ticket = verifyPreviewTicket(sp);
  const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex, nofollow" };
  if (!(process.env.WEBSITE_BRIDGE_KEY ?? "").trim()) return NextResponse.json({ error: "Not configured." }, { status: 503, headers });
  if (!ticket || !isLang(ticket.lang)) {
    return NextResponse.json({ error: "This preview link is invalid or expired. Refresh it in Koleex Hub." }, { status: 401, headers });
  }
  const target = new URL(`/${ticket.lang}/preview/${ticket.slug}`, req.url);
  target.search = sp.toString();
  return NextResponse.redirect(target, { headers });
}
