import { NextResponse, type NextRequest } from "next/server";

/** APP_BASIC_AUTH=user:pass を設定すると全画面に Basic 認証をかける（簡易保護。本格運用はSSO等へ） */
export function proxy(req: NextRequest) {
  const cred = process.env.APP_BASIC_AUTH;
  if (!cred) return NextResponse.next();
  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ") && atob(header.slice(6)) === cred) return NextResponse.next();
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="AIO Analyzer"' },
  });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
