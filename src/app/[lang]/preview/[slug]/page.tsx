import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { verifyPreviewTicket } from "@/lib/preview-ticket";
import { hubDraftPage } from "@/lib/hub";
import { isLang } from "@/i18n/config";
import SiteFrame from "@/components/layout/SiteFrame";
import { PageDocView } from "@/components/page-builder/PageDocView";
import PreviewCanvasBridge from "@/components/page-builder/PreviewCanvasBridge";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Draft preview", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function PreviewPage({ params, searchParams }: {
  params: Promise<{ lang: string; slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { lang, slug } = await params;
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) if (typeof value === "string") query.set(key, value);
  const ticket = verifyPreviewTicket(query);
  if (!ticket || ticket.slug !== slug || ticket.lang !== lang || !isLang(lang)) notFound();
  // No bridge/draft read occurs before verification. Uncached and page-scoped.
  const data = await hubDraftPage(slug);
  if (!data?.doc) notFound();
  return <PreviewCanvasBridge parent={ticket.parent} slug={slug} exp={ticket.exp} lang={lang}>
    <SiteFrame lang={lang}><PageDocView doc={data.doc} lang={lang} /></SiteFrame>
  </PreviewCanvasBridge>;
}
