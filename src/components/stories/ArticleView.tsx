import { PageDocView } from "@/components/page-builder/PageDocView";
import { Container } from "@/components/ui/Container";
import { contentLang } from "@/i18n/config";
import { textIn } from "@/types/page-doc";
import type { HubArticle } from "@/lib/hub";

export const articleWords = (lang: string) => lang === "ar" ? { title: "الأخبار والرؤى", empty: "مفيش مقالات منشورة حاليًا.", all: "الكل", news: "أخبار", "case-study": "دراسة حالة", insight: "رؤية" }
  : lang === "zh" ? { title: "新闻与洞察", empty: "目前暂无已发布的文章。", all: "全部", news: "新闻", "case-study": "案例研究", insight: "行业洞察" }
    : { title: "Stories & News", empty: "No articles published yet.", all: "All", news: "News", "case-study": "Case study", insight: "Insight" };

export default function ArticleView({ article, lang }: { article: HubArticle; lang: string }) {
  const l = contentLang(lang), words = articleWords(lang);
  return <article>
    <header className="bg-[#0a0a0a] py-20 md:py-28"><Container><div className="mx-auto max-w-3xl">
      <p className="mb-5 text-sm text-white/60">{words[article.category] ?? words.news}</p>
      <h1 className="text-display text-white">{textIn(article.title,l)}</h1>
      {textIn(article.excerpt,l) ? <p className="mt-6 text-subtitle !text-white/60">{textIn(article.excerpt,l)}</p> : null}
      <p className="mt-6 text-sm text-white/50">{article.author || "Koleex International Group"}
        {article.publishedAt ? <> · <time dateTime={article.publishedAt}>{new Date(article.publishedAt).toLocaleDateString(lang,{year:"numeric",month:"long",day:"numeric",timeZone:"UTC"})}</time></> : null}
      </p>
    </div></Container></header>
    {article.doc ? <PageDocView doc={article.doc} lang={lang} /> : null}
  </article>;
}
