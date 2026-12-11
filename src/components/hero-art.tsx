"use client";

import type { ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Files, Minimize2, FileImage, FileSpreadsheet } from "lucide-react";
import { LogoMark } from "@/components/logo";

const CHIPS = [
  {
    icon: Files,
    label: "Merge PDF",
    className: "left-[3%] top-[9%] -rotate-6",
    tile: "bg-[rgba(var(--primary-rgb),0.12)] text-[var(--primary)]",
    dur: 5.2,
  },
  {
    icon: Minimize2,
    label: "Compress PDF",
    className: "right-[2%] top-[5%] rotate-[5deg]",
    tile: "bg-[rgba(var(--accent-rgb),0.16)] text-[var(--accent)]",
    dur: 6.1,
  },
  {
    icon: FileImage,
    label: "PDF → JPG",
    className: "bottom-[15%] right-[5%] rotate-[4deg]",
    tile: "bg-[rgba(var(--secondary-rgb),0.2)] text-[#a5763d] dark:text-[var(--secondary)]",
    dur: 5.6,
  },
  {
    icon: FileSpreadsheet,
    label: "PDF → Excel",
    className: "bottom-[8%] left-[2%] -rotate-[5deg]",
    tile: "bg-[rgba(var(--accent-rgb),0.16)] text-[var(--accent)]",
    dur: 6.6,
  },
];

function Float({ children, dur, delay = 0, reduce }: { children: ReactNode; dur: number; delay?: number; reduce: boolean | null }) {
  return (
    <motion.div
      animate={reduce ? {} : { y: [0, -9, 0] }}
      transition={{ duration: dur, delay, repeat: Infinity, ease: "easeInOut" }}
    >
      {children}
    </motion.div>
  );
}

export function HeroArt() {
  const reduce = useReducedMotion();

  return (
    <div className="relative mx-auto h-[330px] w-full max-w-[540px] sm:h-[400px] lg:h-[500px]" aria-hidden="true">
      {/* dotted texture + soft brand glows */}
      <div className="absolute inset-0 bg-[radial-gradient(rgba(var(--ink-rgb),0.07)_1px,transparent_1.5px)] bg-[size:22px_22px] [mask-image:radial-gradient(closest-side,black,transparent)]" />
      <div className="absolute left-[8%] top-[6%] h-56 w-56 rounded-full bg-[rgba(var(--accent-rgb),0.16)] blur-3xl" />
      <div className="absolute bottom-[4%] right-[4%] h-60 w-60 rounded-full bg-[rgba(var(--primary-rgb),0.12)] blur-3xl" />
      <div className="absolute left-1/2 top-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[rgba(var(--secondary-rgb),0.14)] blur-3xl" />

      {/* dashed connectors */}
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
        <g fill="none" stroke="var(--line)" strokeWidth="0.6" strokeDasharray="2.5 5" vectorEffect="non-scaling-stroke">
          <path d="M50 50 Q 30 32 17 19" />
          <path d="M50 50 Q 72 30 84 15" />
          <path d="M50 50 Q 76 66 82 76" />
          <path d="M50 50 Q 28 68 15 80" />
        </g>
      </svg>

      {/* central brand mark */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <Float dur={7} reduce={reduce}>
          <div className="relative">
            <div className="absolute -inset-5 rounded-[2rem] bg-[rgba(var(--primary-rgb),0.15)] blur-xl" />
            <div className="relative grid h-32 w-32 place-items-center rounded-[1.75rem] border border-[var(--line)] bg-[var(--elevated)] shadow-2xl shadow-[rgba(var(--ink-rgb),0.18)] sm:h-40 sm:w-40 md:h-44 md:w-44">
              <LogoMark className="h-16 w-16 sm:h-20 sm:w-20 md:h-24 md:w-24" />
            </div>
          </div>
        </Float>
      </div>

      {/* floating tool chips */}
      {CHIPS.map((c, i) => (
        <div key={c.label} className={`absolute ${c.className}`}>
          <Float dur={c.dur} delay={i * 0.5} reduce={reduce}>
            <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--line)] bg-[var(--elevated)] px-4 py-3 shadow-lg shadow-[rgba(var(--ink-rgb),0.12)]">
              <span className={`grid h-9 w-9 place-items-center rounded-xl ${c.tile}`}>
                <c.icon size={17} />
              </span>
              <span className="whitespace-nowrap text-sm font-semibold">{c.label}</span>
            </div>
          </Float>
        </div>
      ))}
    </div>
  );
}
