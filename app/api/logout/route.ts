import { NextResponse } from "next/server";

/** Signs out: clears the session cookie and returns to the sign-in page. */
export async function POST(req: Request) {
  const res = NextResponse.redirect(new URL("/login", req.url), 303);
  res.cookies.set("crm_session", "", { httpOnly: true, path: "/", maxAge: 0 });
  return res;
}
