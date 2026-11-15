"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function RunProgress({ runId }: { runId: number }) {
  const [s, setS] = useState<{ done: number; total: number; failed: number; status: string } | null>(null);
  const router = useRouter();
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/runs/${runId}`, { cache: "no-store" });
        const j = await r.json();
        if (stop) return;
        setS(j);
        if (j.status !== "running" && j.status !== "queued") {
          router.refresh();
          return;
        }
      } catch {
        /* retry */
      }
      if (!stop) setTimeout(tick, 2000);
    };
    tick();
    return () => {
      stop = true;
    };
  }, [runId, router]);
  const ratio = s && s.total ? s.done / s.total : 0;
  return (
    <div>
      <div className="h-2 w-full rounded-full" style={{ background: "var(--surface-2)" }}>
        <div className="h-2 rounded-full transition-all" style={{ width: `${ratio * 100}%`, background: "var(--accent)" }} />
      </div>
      <div className="faint mt-1 text-xs tabular-nums">{s ? `${s.done}/${s.total}${s.failed ? `（失敗 ${s.failed}）` : ""}` : "…"}</div>
    </div>
  );
}
