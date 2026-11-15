"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function LogUpload({ projectId }: { projectId: number }) {
  const [msg, setMsg] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setBusy(true);
        setMsg("");
        try {
          const res = await fetch(`/api/projects/${projectId}/logs`, { method: "POST", body: fd });
          const j = await res.json();
          if (!res.ok) throw new Error(j.error ?? "失敗しました");
          setMsg(`${j.lines.toLocaleString()}行を解析: AIクローラー ${j.botHits.toLocaleString()}件 / AI経由アクセス ${j.aiReferrals.toLocaleString()}件`);
          router.refresh();
        } catch (err) {
          setMsg(String((err as Error).message));
        } finally {
          setBusy(false);
        }
      }}
    >
      <input type="file" name="file" required className="input" />
      <button className="btn" disabled={busy}>{busy ? "解析中…" : "ログを解析"}</button>
      {msg && <p className="muted text-xs">{msg}</p>}
    </form>
  );
}
