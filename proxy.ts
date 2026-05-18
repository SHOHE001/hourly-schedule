import { auth } from "@/auth";
import { NextResponse } from "next/server";

// /day 配下を保護。未ログインなら / にリダイレクト。
export default auth((req) => {
  const isAuthed = !!req.auth;
  const { pathname, origin } = req.nextUrl;
  if (!isAuthed && pathname.startsWith("/day")) {
    return NextResponse.redirect(new URL("/", origin));
  }
});

export const config = {
  matcher: ["/day/:path*"],
};
