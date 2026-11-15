"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

/** サーバーアクション実行中は無効化して進行中表示にするボタン */
export function SubmitButton({ children, pending = "処理中…", disabled, ghost }: { children: ReactNode; pending?: string; disabled?: boolean; ghost?: boolean }) {
  const s = useFormStatus();
  return (
    <button className={ghost ? "btn-ghost" : "btn"} disabled={disabled || s.pending}>
      {s.pending ? pending : children}
    </button>
  );
}
