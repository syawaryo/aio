"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
import { Button } from "@mantine/core";

/** サーバーアクション実行中は無効化して進行中表示にするボタン */
export function SubmitButton({ children, pending = "処理中…", disabled, ghost }: { children: ReactNode; pending?: string; disabled?: boolean; ghost?: boolean }) {
  const s = useFormStatus();
  return (
    <Button type="submit" variant={ghost ? "default" : "filled"} disabled={disabled || s.pending} loading={s.pending}>
      {s.pending ? pending : children}
    </Button>
  );
}
