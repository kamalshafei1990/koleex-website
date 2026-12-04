import Link from "next/link";
import { hubArticleList } from "@/lib/hub";
import { contentLang, localize } from "@/i18n/config";
import { textIn } from "@/types/page-doc";
import { articleWords } from "@/components/stories/ArticleView";
import { Container } from "@/components/ui/Container";
import { PageHero } from "@/components/ui/PageHero";
import { Section } from "@/components/ui/Section";

export const dynamic = "force-dynamic";
export default async function StoriesPage({ params, searchParams }: {
  params: Promise<{lang:string}>; searchParams: Promise<{category?:string;page?:string}>;
}) {
  const {lang}=await params, {category,page}=await searchParams;
  const words=articleWords(lang), l=contentLang(lang);
  const current = Math.max(1, Math.floor(Number(page)) || 1);
  const result = await hubArticleList({page:current,category}), articles=result.articles;
  const pageLink=(n:number)=>localize(`/stories?${new URLSearchParams({page:String(n),...(category?{category}:{})})}`,lang);
  return <><PageHero title={words.title} /><Section><Container>
    <nav className="mb-10 flex flex-wrap gap-2" aria-label={words.title}>
      {(["all","news","case-study","insight"] as const).map(value=><Link key={value}
        href={localize(`/stories${value==="all"?"":`?category=${value}`}`,lang)}
        aria-current={(!category&&value==="all")||category===value?"page":undefined}
        className="rounded-full border border-white/20 px-5 py-2 text-sm aria-[current=page]:bg-white aria-[current=page]:text-black">{words[value]}</Link>)}
    </nav>
    {articles.length ? <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{articles.map(article=><Link key={article.slug}
      href={localize(`/stories/${article.slug}`,lang)} className="rounded-2xl border border-white/15 p-7 transition-colors hover:bg-white/5">
      <p className="text-xs text-white/50">{words[article.category]??words.news}</p>
      <h2 className="mt-3 text-xl font-semibold">{textIn(article.title,l)}</h2>
      <p className="mt-3 text-sm leading-relaxed text-white/60">{textIn(article.excerpt,l)}</p>
      {article.publishedAt?<time className="mt-6 block text-xs text-white/40" dateTime={article.publishedAt}>{new Date(article.publishedAt).toLocaleDateString(lang,{timeZone:"UTC"})}</time>:null}
    </Link>)}</div>:<p className="py-16 text-center text-white/60">{words.empty}</p>}
    {result.total>result.pageSize?<nav className="mt-10 flex justify-between gap-5" aria-label={words.title}>
      {current>1?<Link href={pageLink(current-1)} rel="prev">← {lang==="ar"?"السابق":lang==="zh"?"上一页":"Previous"}</Link>:<span/>}
      <span>{current} / {Math.ceil(result.total/result.pageSize)}</span>
      {current*result.pageSize<result.total?<Link href={pageLink(current+1)} rel="next">{lang==="ar"?"التالي":lang==="zh"?"下一页":"Next"} →</Link>:<span/>}
    </nav>:null}
  </Container></Section></>;
}
