"use client";

import { useEffect, useRef, useState } from "react";
import { FlightScroll } from "@/lib/flight-scroll";
import type { Engine } from "@/lib/scene/engine";
import { readGraphics, subscribeGraphics, type Graphics } from "@/lib/graphics";

type Status = "loading" | "live" | "still";

/** Fixed backdrop. The 3D code is fetched only after the page text has painted. */
export default function FlightCanvas() {
  const [graphics, setGraphics] = useState<Graphics | null>(null);

  useEffect(() => {
    // The stored preference only exists in the browser, so read it after hydration.
    const apply = () => setGraphics(readGraphics());
    apply();
    return subscribeGraphics(apply);
  }, []);

  return (
    <div className="backdrop" aria-hidden="true">
      {graphics && <Scene key={graphics} graphics={graphics} />}
    </div>
  );
}

function Scene({ graphics }: { graphics: Graphics }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<Status>(graphics === "off" ? "still" : "loading");

  useEffect(() => {
    const el = canvas.current;
    if (graphics === "off" || !el) return;
    let engine: Engine | null = null;
    let cancelled = false;
    const scroll = new FlightScroll();

    const boot = async () => {
      const { Engine, detectQuality } = await import("@/lib/scene/engine");
      if (cancelled) return;
      const gl = el.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance", stencil: false, depth: false });
      const detected = gl && detectQuality(gl);
      if (!gl || (graphics === "auto" && !detected)) return setStatus("still");
      engine = new Engine({
        canvas: el,
        gl,
        quality: graphics === "auto" ? detected! : graphics,
        reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
        getFlight: scroll.read,
        onReady: () => setStatus("live"),
        onPlay: () => { document.documentElement.dataset.played = ""; },
      });
      if (process.env.NODE_ENV !== "production" || location.hash === "#debug") Object.assign(window, { flight: engine });
      await engine.start();
    };
    const run = () => boot().catch((error) => {
      console.warn("3D scene unavailable, showing the still image instead", error);
      if (!cancelled) setStatus("still");
    });
    const lost = (event: Event) => { event.preventDefault(); if (!cancelled) setStatus("still"); };
    el.addEventListener("webglcontextlost", lost);
    // Pointing at (or tapping) a skill group lights its band in the planet's rings.
    let band = -1;
    const onOver = (event: PointerEvent) => {
      const group = (event.target as Element | null)?.closest?.<HTMLElement>("[data-band]");
      const next = group ? Number(group.dataset.band) : -1;
      if (next !== band) engine?.highlightBand((band = next));
    };
    document.addEventListener("pointerover", onOver, { passive: true });
    // One beat after first paint, so the text wins the race for bandwidth and CPU.
    const timer = setTimeout(run, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener("pointerover", onOver);
      el.removeEventListener("webglcontextlost", lost);
      engine?.dispose();
      scroll.dispose();
    };
  }, [graphics]);

  // Lets the page show hints only when there is a scene to play with.
  useEffect(() => {
    document.documentElement.dataset.scene = status;
  }, [status]);

  return (
    <>
      {status === "still" && <div className="backdrop-still" />}
      <canvas ref={canvas} data-status={status} />
    </>
  );
}
