"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {localize} from "@/i18n/config";
export function AboutNav({pages,lang}:{pages:Array<{path:string;title:string}>;lang:string}){
  const path=usePathname();
  if(!pages.length)return null;
  return <nav aria-label={lang==="ar"?"عن المجموعة":lang==="zh"?"关于集团":"About the group"} className="border-b border-white/10 overflow-x-auto flex gap-4 px-6 py-3">
    {pages.map(p=><Link key={p.path} href={localize(p.path,lang)} aria-current={path===localize(p.path,lang)?"page":undefined} className="shrink-0 text-sm text-white/60 aria-[current=page]:text-white">{p.title}</Link>)}
  </nav>;
}
