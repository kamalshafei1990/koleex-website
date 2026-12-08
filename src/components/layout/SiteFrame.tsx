import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { hubSite, hubTaxonomy, hubPages } from "@/lib/hub";
import { mainNav, productsMenuFrom } from "@/data/navigation";
import { visibleChromeNavigation } from "@/lib/site-chrome";
import { OrganizationJsonLd } from "@/components/seo/JsonLd";

/* ---------------------------------------------------------------------------
   Site chrome for the real pages. The coming-soon route sits beside this
   group, so the teaser does not load the header, the footer, or the Hub
   menu. Route groups do not change URLs. Nav visibility comes from Hub
   site settings when the bridge answers.
   --------------------------------------------------------------------------- */

export default async function SiteFrame({ children, lang }: { children: React.ReactNode; lang: string }) {
  const [taxonomy, site, pages] = await Promise.all([hubTaxonomy(), hubSite(), hubPages()]);
  const publishedPaths=pages.map(p=>p.path??(p.slug==="home"?"/":`/${p.slug}`));
  const productsMenu = productsMenuFrom(taxonomy, lang);
  const menuPaths = [...publishedPaths, ...productsMenu.flatMap(d => [`/products/${d.slug}`, ...d.categories.map(c => `/products/${d.slug}/${c.slug}`)])];
  const navItems = visibleChromeNavigation(site?.chrome?.nav, mainNav, lang, menuPaths, site?.publicBaseUrl);
  return (
    <>
      <Header productsMenu={productsMenu} navItems={navItems} logoUrl={site?.chrome?.logoUrl} />
      <main className="min-h-screen pt-[var(--header-height)]">{children}</main>
      <OrganizationJsonLd publicBaseUrl={site?.publicBaseUrl} />
      <Footer productsMenu={productsMenu} lang={lang} publishedPaths={menuPaths} chrome={site?.chrome} publicBaseUrl={site?.publicBaseUrl} />
    </>
  );
}
