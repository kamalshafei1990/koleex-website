import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { hubArticles } from "@/lib/hub";
import { documentMetadata } from "@/lib/seo";
import { resolvePublicSiteState } from "@/lib/coming-soon";
import ArticleView from "@/components/stories/ArticleView";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ lang: string; slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params;
  const article = (await hubArticles(slug))[0];
  if (!article?.doc) return { robots: { index: false } };
  return documentMetadata(article.doc, `/stories/${slug}`, lang, (await resolvePublicSiteState()).publicBaseUrl);
}
export default async function StoryPage({ params }: Props) {
  const { lang, slug } = await params;
  const article = (await hubArticles(slug))[0];
  if (!article?.doc) notFound();
  return <ArticleView article={article} lang={lang} />;
}
