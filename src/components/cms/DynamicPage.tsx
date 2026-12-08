import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hubPage } from "@/lib/hub";
import { PageDocView } from "@/components/page-builder/PageDocView";
import { documentMetadata } from "@/lib/seo";
import { resolvePublicSiteState } from "@/lib/coming-soon";

/** Public pages render only the approved document returned by the bridge. */
export async function pageMetadata(slug:string,fallback:Metadata,lang="en"):Promise<Metadata>{
  const data=await hubPage(slug);
  if(!data?.doc)return {title:"Koleex",robots:{index:false,follow:false}};
  const site = await resolvePublicSiteState();
  return {...fallback,...documentMetadata(data.doc,data.page.path ?? (slug === "home" ? "/" : `/${slug}`),lang,site.publicBaseUrl,data.page.title || "Koleex",data.page.description || undefined)};
}
export async function DynamicPage({slug,lang="en"}:{slug:string;lang?:string}){
  const data=await hubPage(slug);
  if(!data?.doc)notFound();
  return <PageDocView doc={data.doc} lang={lang}/>;
}
