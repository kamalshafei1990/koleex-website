import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { hubSite, hubTaxonomy, hubPages } from "@/lib/hub";
import { mainNav, productsMenuFrom, type NavItem } from "@/data/navigation";
import { OrganizationJsonLd } from "@/components/seo/JsonLd";

/* ---------------------------------------------------------------------------
   Site chrome for the real pages. The coming-soon route sits beside this
   group, so the teaser does not load the header, the footer, or the Hub
   menu. Route groups do not change URLs. Nav visibility comes from Hub
   site settings when the bridge answers.
   --------------------------------------------------------------------------- */

function navFromHub(chromeNav: Array<{ href: string; visible: boolean }> | undefined): NavItem[] {
  if (!chromeNav?.length) return mainNav;
  const visible = new Set(chromeNav.filter((n) => n.visible).map((n) => n.href.replace(/\/+$/, "") || "/"));
  return mainNav.filter((item) => visible.has(item.href.replace(/\/+$/, "") || "/"));
}

export default async function SiteFrame({ children, lang }: { children: React.ReactNode; lang: string }) {
  const [taxonomy, site, pages] = await Promise.all([hubTaxonomy(), hubSite(), hubPages()]);
  const publishedPaths=pages.map(p=>p.path??(p.slug==="home"?"/":`/${p.slug}`));
  const allowed=new Set(["/products","/stories","/careers","/contact","/catalogs",...publishedPaths]);
  const productsMenu = productsMenuFrom(taxonomy, lang);
  const navItems = navFromHub(site?.chrome?.nav).filter(item=>allowed.has(item.href));
  return (
    <>
      <Header productsMenu={productsMenu} navItems={navItems} />
      <main className="min-h-screen pt-[var(--header-height)]">{children}</main>
      <OrganizationJsonLd />
      <Footer productsMenu={productsMenu} lang={lang} publishedPaths={publishedPaths} />
    </>
  );
}
