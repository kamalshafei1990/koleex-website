import { KoleexLogo } from "@/components/ui/KoleexLogo";

/** Use the live asset resolver, without an image-optimizer cache retaining withdrawn bytes. */
export default function SiteLogo({ url, height = 18, className }: { url?: string | null; height?: number; className?: string }) {
  if (!url) return <KoleexLogo color="white" height={height} className={className} />;
  // eslint-disable-next-line @next/next/no-img-element -- Access is rechecked by the Hub asset proxy.
  return <img src={url} alt="Koleex" height={height} className={className} style={{ height, width: "auto", maxWidth: 180, objectFit: "contain" }} />;
}
