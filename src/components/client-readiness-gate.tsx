"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Keep server-rendered controls inert until React has attached its handlers. */
export function ClientReadinessGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <div className="contents" data-app-ready={ready ? "true" : "false"} aria-busy={!ready} inert={!ready}>
      {children}
    </div>
  );
}
