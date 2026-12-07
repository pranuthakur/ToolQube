"use client";

import { useEffect, useState } from "react";
import { subscribeToast } from "@/lib/toast";

interface Msg { id: number; text: string }

export function Toaster() {
  const [msgs, setMsgs] = useState<Msg[]>([]);

  useEffect(() => subscribeToast((text) => {
    const id = Date.now() + Math.random();
    setMsgs((m) => [...m, { id, text }]);
    setTimeout(() => setMsgs((m) => m.filter((x) => x.id !== id)), 3600);
  }), []);

  if (!msgs.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-6 left-1/2 z-[100] flex -translate-x-1/2 flex-col items-center gap-2">
      {msgs.map((m) => (
        <div key={m.id} className="toast" role="status">{m.text}</div>
      ))}
    </div>
  );
}
