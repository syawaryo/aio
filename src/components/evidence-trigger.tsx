"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@mantine/core";
import { EvidenceDrawer, type EvidenceSelection } from "./evidence-drawer";

export function EvidenceTrigger({ projectId, selection, children }: { projectId: number; selection: EvidenceSelection; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <><Button variant="subtle" size="compact-sm" onClick={() => setOpen(true)} aria-label="回答と引用元の根拠を見る">{children}</Button><EvidenceDrawer projectId={projectId} selection={open ? selection : null} onClose={() => setOpen(false)} /></>;
}
