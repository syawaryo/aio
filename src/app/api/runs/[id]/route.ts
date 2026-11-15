import { NextResponse } from "next/server";
import { getRun } from "@/lib/models";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const run = getRun(Number(id));
  if (!run) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json({ status: run.status, done: run.done, total: run.total, failed: run.failed });
}
