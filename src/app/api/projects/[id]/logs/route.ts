import { Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import { NextResponse } from "next/server";
import { getProject } from "@/lib/models";
import { importLogs } from "@/lib/site/logs";
import { generateActions } from "@/lib/actions";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pid = Number(id);
  if (!getProject(pid)) return NextResponse.json({ error: "project not found" }, { status: 404 });
  const fd = await req.formData();
  const file = fd.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "ファイルがありません" }, { status: 400 });
  let stream: Readable = Readable.fromWeb(file.stream() as unknown as WebReadableStream);
  if (file.name.endsWith(".gz")) stream = stream.pipe(createGunzip());
  try {
    const result = await importLogs(pid, stream);
    generateActions(pid);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: String((e as Error).message) }, { status: 500 });
  }
}
