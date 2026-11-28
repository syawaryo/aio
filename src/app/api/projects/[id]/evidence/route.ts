import { createEvidenceTask, EvidenceError, getEvidence, parseEvidenceFilters, type CreateEvidenceTaskInput } from "@/lib/evidence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
function failure(error: unknown) {
  if (error instanceof EvidenceError) return Response.json({ error: error.message }, { status: error.status });
  console.error("Evidence API failed", error);
  return Response.json({ error: "根拠データの処理に失敗しました。" }, { status: 500 });
}
export async function GET(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const query = new URL(request.url).searchParams;
    const input: Record<string, unknown> = Object.fromEntries(query);
    input.runId = query.get("run");
    return Response.json(getEvidence(Number(id), parseEvidenceFilters(input)));
  } catch (error) { return failure(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    let body: unknown;
    try { body = await request.json(); } catch { throw new EvidenceError("JSONが不正です。"); }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new EvidenceError("JSONオブジェクトを指定してください。");
    const actionId = createEvidenceTask(Number(id), body as CreateEvidenceTaskInput);
    return Response.json({ id: actionId, actionId }, { status: 201 });
  } catch (error) { return failure(error); }
}
