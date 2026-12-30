"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Marks when React has hydrated so QA/tests can wait for interactivity.
 *  Does NOT block rendering or interaction — static content, links and
 *  headings work before hydration; interactive tools gate themselves via
 *  ToolReadyRoot / data-upload-ready. */
export function ClientReadinessGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <div className="contents" data-app-ready={ready ? "true" : "false"}>
      {children}
    </div>
  );
}
