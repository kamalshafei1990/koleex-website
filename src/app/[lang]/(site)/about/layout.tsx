import {hubPages} from "@/lib/hub";
import {AboutNav} from "@/components/about/AboutNav";
export default async function AboutLayout({children,params}:{children:React.ReactNode;params:Promise<{lang:string}>}){
  const {lang}=await params;
  const pages=(await hubPages()).filter(p=>p.path==="/about"||p.path?.startsWith("/about/")).map(p=>({path:p.path!,title:p.title||p.name}));
  return <><AboutNav pages={pages} lang={lang}/>{children}</>;
}
