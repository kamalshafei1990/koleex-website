import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { hubArticles } from "@/lib/hub";
import { contentLang } from "@/i18n/config";
import { textIn } from "@/types/page-doc";
import ArticleView from "@/components/stories/ArticleView";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ lang: string; slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang, slug } = await params;
  const article = (await hubArticles(slug))[0];
  return article ? { title: textIn(article.title,contentLang(lang)), description: textIn(article.excerpt,contentLang(lang)) } : { robots:{index:false} };
}
export default async function StoryPage({ params }: Props) {
  const { lang, slug } = await params;
  const article = (await hubArticles(slug))[0];
  if (!article?.doc) notFound();
  return <ArticleView article={article} lang={lang} />;
}
