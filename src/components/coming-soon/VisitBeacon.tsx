"use client";

import { useEffect } from "react";

/** While the tab is visible. The Hub treats a quiet session as gone after a few minutes. */
export const VISIT_HEARTBEAT_MS = 45_000;

type VisitKind = "start" | "heartbeat" | "end";

/* Coming Soon only. The browser talks to this origin; the server talks to
   the Hub. A failed call is ignored — the teaser does not wait on it. */
function post(kind: VisitKind) {
  let body: string;
  try {
    body = JSON.stringify({ kind, path: window.location.pathname });
  } catch {
    return;
  }
  if (kind === "end" && typeof navigator.sendBeacon === "function") {
    try {
      const queued = navigator.sendBeacon("/api/visit", new Blob([body], { type: "application/json" }));
      if (queued) return;
    } catch {
      /* fetch below */
    }
  }
  try {
    void fetch("/api/visit", {
      method: "POST",
      credentials: "include",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body,
    }).catch(() => {});
  } catch {
    /* the teaser never depends on this call */
  }
}

export function VisitBeacon() {
  useEffect(() => {
    let timer: number | undefined;
    let present = false;

    const visible = () => document.visibilityState === "visible";

    const arm = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = undefined;
      if (!visible()) return;
      timer = window.setInterval(() => {
        if (visible()) post("heartbeat");
      }, VISIT_HEARTBEAT_MS);
    };

    const end = () => {
      if (timer !== undefined) window.clearInterval(timer);
      timer = undefined;
      if (!present) return;
      present = false;
      post("end");
    };

    post("start");
    present = true;
    arm();

    const onVisibility = () => {
      if (visible()) {
        post("heartbeat");
        present = true;
        arm();
        return;
      }
      end();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", end);
    return () => {
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", end);
    };
  }, []);

  return null;
}
