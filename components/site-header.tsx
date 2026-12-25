"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { EMAIL, NAV, STOPS } from "@/lib/content";
import { FlightScroll } from "@/lib/flight-scroll";
import { GRAPHICS, readGraphics, subscribeGraphics, writeGraphics, type Graphics } from "@/lib/graphics";

function useActiveStop() {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const scroll = new FlightScroll();
    let queued = 0;
    const update = () => {
      queued = 0;
      const { t } = scroll.read();
      document.documentElement.style.setProperty("--flight", String(t / (STOPS.length - 1)));
      setActive(Math.round(t));
    };
    const onScroll = () => { queued ||= requestAnimationFrame(update); };
    update();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(queued);
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
      scroll.dispose();
    };
  }, []);
  return active;
}

function GraphicsSetting() {
  const value = useSyncExternalStore(subscribeGraphics, readGraphics, () => "auto" as Graphics);
  return (
    <label className="graphics">
      Graphics
      <select value={value} onChange={(e) => writeGraphics(e.target.value as Graphics)}>
        {GRAPHICS.map((g) => <option key={g.value} value={g.value}>{g.label}</option>)}
      </select>
    </label>
  );
}

export default function SiteHeader() {
  const active = useActiveStop();
  const [open, setOpen] = useState(false);
  const section = active >= 3 && active <= 6 ? "#chefgpt" : `#${STOPS[active].id}`;

  // Left and right arrows fly to the neighbouring stop.
  useEffect(() => {
    const travel = (e: KeyboardEvent) => {
      const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!step || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if ((e.target as Element).closest?.("input, textarea, select")) return;
      const stop = STOPS[active + step];
      if (!stop) return;
      e.preventDefault();
      document.getElementById(stop.id)?.scrollIntoView();
    };
    addEventListener("keydown", travel);
    return () => removeEventListener("keydown", travel);
  }, [active]);

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [open]);

  return (
    <>
      <header className="site-header" data-open={open}>
        <a href="#home" className="wordmark" onClick={() => setOpen(false)}>DT Le Truong</a>
        <button className="menu-button" aria-expanded={open} aria-controls="site-nav" onClick={() => setOpen(!open)}>
          {open ? "Close" : "Menu"}
        </button>
        <nav id="site-nav" aria-label="Main">
          {NAV.map((link) => (
            <a key={link.href} href={link.href} aria-current={section === link.href ? "true" : undefined} onClick={() => setOpen(false)}>
              {link.label}
            </a>
          ))}
          <GraphicsSetting />
          <a className="button button-small" href={`mailto:${EMAIL}`}>Hire me</a>
        </nav>
      </header>

      <nav className="route" aria-label="Flight route">
        <ol>
          {STOPS.map((stop, i) => (
            <li key={stop.id}>
              <a href={`#${stop.id}`} aria-current={i === active ? "location" : undefined} data-passed={i < active || undefined}>
                <span>{stop.label}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
