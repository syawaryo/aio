"use client";

import { useState, type ReactNode } from "react";
import { Button } from "antd";
import { EvidenceDrawer, type EvidenceSelection } from "./evidence-drawer";

export function EvidenceTrigger({ projectId, selection, children }: { projectId: number; selection: EvidenceSelection; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <><Button type="text" className="metric-link" onClick={() => setOpen(true)}>{children}</Button><EvidenceDrawer projectId={projectId} selection={open ? selection : null} onClose={() => setOpen(false)} /></>;
}
