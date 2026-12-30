"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** The homepage sections are static. Observe their entrances together. */
export function RevealGroup({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || !("IntersectionObserver" in window) || !root.animate) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) return;
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        if (!reduced.matches) {
          target.animate([{ transform: "translateY(24px)" }, { transform: "translateY(0)" }], {
            duration: 550,
            delay: Number(target.getAttribute("data-reveal-delay")),
            easing: "cubic-bezier(.22,1,.36,1)",
          });
        }
      }
    }, { rootMargin: "-60px" });
    root.querySelectorAll("[data-reveal-delay]").forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  return <div ref={ref}>{children}</div>;
}

/** Remain visible even before hydration or without JavaScript. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return <div data-reveal-delay={delay * 1000} className={className}>{children}</div>;
}
