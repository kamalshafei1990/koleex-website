"use client";

import { useEffect, useRef, useState } from "react";

/** Interaction overlay around SERVER-rendered, real website components.
 * Neither page documents nor credentials arrive through postMessage.
 */
export default function PreviewCanvasBridge({ children, parent, slug, exp, lang }: {
  children: React.ReactNode; parent: string; slug: string; exp: number; lang: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [expired, setExpired] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const words = lang === "ar" ? ["معاينة مسودة. التعديلات مش ظاهرة للزوار.", "انتهت المعاينة. جدّدها من Koleex Hub."]
    : lang === "zh" ? ["草稿预览。访客看不到这些更改。", "预览已过期，请在 Koleex Hub 中刷新。"]
      : ["Draft preview. Visitors do not see these changes.", "Preview expired. Refresh it in Koleex Hub."];

  useEffect(() => {
    const embedded = !!parent && window.parent !== window;
    function send(type: string, section?: string) {
      if (embedded) window.parent.postMessage({ type, slug, section }, parent);
    }
    const click = (event: MouseEvent) => {
      if (!embedded) return;
      const target = event.target instanceof Element ? event.target : null;
      const section = target?.closest<HTMLElement>("[data-website-section]")?.dataset.websiteSection;
      if (section) { setSelected(section); send("koleex:preview:select", section); }
      if (target?.closest("a,button,form")) { event.preventDefault(); event.stopPropagation(); }
    };
    const receive = (event: MessageEvent) => {
      if (!embedded || event.origin !== parent || event.source !== window.parent || event.data?.slug !== slug
          || event.data?.type !== "koleex:preview:focus" || typeof event.data.section !== "string") return;
      const section = Array.from(root.current?.querySelectorAll<HTMLElement>("[data-website-section]") ?? [])
        .find(node => node.dataset.websiteSection === event.data.section);
      setSelected(section?.dataset.websiteSection ?? null);
      section?.scrollIntoView({ block: "nearest", behavior: "instant" });
    };
    const timer = window.setTimeout(() => { setExpired(true); send("koleex:preview:expired"); }, Math.max(0, exp * 1000 - Date.now()));
    window.addEventListener("message", receive);
    const node = root.current;
    node?.addEventListener("click", click, true);
    send("koleex:preview:ready");
    return () => { clearTimeout(timer); window.removeEventListener("message", receive); node?.removeEventListener("click", click, true); };
  }, [exp, parent, slug]);

  useEffect(() => {
    for (const node of root.current?.querySelectorAll<HTMLElement>("[data-website-section]") ?? []) {
      node.style.outline = node.dataset.websiteSection === selected ? "2px solid #4f9bff" : "";
      node.style.outlineOffset = "-2px";
    }
  }, [selected]);

  return <div ref={root}>
    {expired ? <p role="alert" className="p-10 text-center">{words[1]}</p> : <>
      {children}
      <p role="status" className="fixed inset-x-0 bottom-0 z-[100] bg-black/90 px-4 py-2 text-center text-xs text-white">{words[0]}</p>
    </>}
  </div>;
}
