import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hubPage } from "@/lib/hub";
import { PageDocView } from "@/components/page-builder/PageDocView";
import { textIn } from "@/types/page-doc";
import { contentLang } from "@/i18n/config";

/** Public pages render only the approved document returned by the bridge. */
export async function pageMetadata(slug:string,fallback:Metadata,lang="en"):Promise<Metadata>{
  const data=await hubPage(slug);
  if(!data?.doc)return {title:"Koleex",robots:{index:false,follow:false}};
  const c=contentLang(lang);
  return {...fallback,title:textIn(data.doc.seo.title,c)||data.page.title||"Koleex",description:textIn(data.doc.seo.description,c)||data.page.description||undefined};
}
export async function DynamicPage({slug,lang="en"}:{slug:string;lang?:string}){
  const data=await hubPage(slug);
  if(!data?.doc)notFound();
  return <PageDocView doc={data.doc} lang={lang}/>;
}
