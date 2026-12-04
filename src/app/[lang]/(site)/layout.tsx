import SiteFrame from "@/components/layout/SiteFrame";
import { isLang } from "@/i18n/config";

export default async function SiteLayout({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return <SiteFrame lang={isLang(lang) ? lang : "en"}>{children}</SiteFrame>;
}
