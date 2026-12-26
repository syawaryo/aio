import { NextResponse, type NextRequest } from "next/server";
import { getProject } from "@/lib/models";
import { appUrl, completeConnection, googleOAuthAvailable, OAUTH_COOKIE, parsePending } from "@/lib/site/google-oauth";

export const dynamic = "force-dynamic";

/** Google の同意画面からの戻り先 */
export async function GET(req: NextRequest) {
  if (!googleOAuthAvailable("gsc")) return new NextResponse("Google OAuth is not configured", { status: 404 });
  const q = req.nextUrl.searchParams;
  const pending = parsePending(req.cookies.get(OAUTH_COOKIE)?.value, q.get("state"));
  const back = (path: string) => {
    const res = NextResponse.redirect(appUrl(path));
    res.cookies.delete({ name: OAUTH_COOKIE, path: "/api/google" });
    return res;
  };
  if (!pending || !getProject(pending.projectId) || !googleOAuthAvailable(pending.service))
    return new NextResponse("接続の有効期限が切れたか、開始した画面と異なるブラウザーで開かれました。アプリに戻り、もう一度接続してください。", {
      status: 400, headers: { "content-type": "text/plain; charset=utf-8" },
    });
  const code = q.get("code");
  const result = q.get("error") || !code ? "denied" : await completeConnection(pending, code);
  return back(`/projects/${pending.projectId}/traffic?google=${result}#data-import`);
}
