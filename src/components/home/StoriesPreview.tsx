import Link from "next/link";
import { hubArticleList } from "@/lib/hub";
import { contentLang, localize } from "@/i18n/config";
import { textIn } from "@/types/page-doc";
import { articleWords } from "@/components/stories/ArticleView";

export async function StoriesPreview({lang="en"}:{lang?:string}) {
  const {articles}=await hubArticleList({pageSize:3});
  if(!articles.length)return null;
  const words=articleWords(lang), l=contentLang(lang);
  return <section className="bg-[#f5f5f7] py-16 text-[#1d1d1f] md:py-20"><div className="mx-auto max-w-[980px] px-6">
    <h2 className="mb-10 text-4xl font-semibold tracking-tight">{words.title}</h2>
    <div className="grid gap-6 sm:grid-cols-3">{articles.map(article=><Link key={article.slug} href={localize(`/stories/${article.slug}`,lang)} className="rounded-2xl bg-white p-7 transition-shadow hover:shadow-lg">
      <p className="text-xs text-[#6e6e73]">{words[article.category]??words.news}</p>
      <h3 className="mt-3 text-xl font-semibold">{textIn(article.title,l)}</h3><p className="mt-3 text-sm text-[#6e6e73]">{textIn(article.excerpt,l)}</p>
    </Link>)}</div>
    <Link className="mt-8 inline-block text-sm underline underline-offset-4" href={localize('/stories',lang)}>{words.all} →</Link>
  </div></section>;
}
