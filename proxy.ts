import { NextResponse, type NextRequest } from "next/server";

/**
 * Keeps the CRM private. Public: the lead form endpoint, website chat, Twilio webhook,
 * the scheduler (which checks its own secret), the chat widget script, and the login page.
 * Everything else needs the session cookie set by /api/login.
 */
const PUBLIC = [/^\/u\/[^/]+$/, /^\/v\/[^/]+$/, /^\/api\/unsubscribe\/[^/]+$/, /^\/api\/leads$/, /^\/api\/facebook\/leads$/, /^\/api\/chat$/, /^\/api\/sms\/inbound$/, /^\/api\/cron$/, /^\/api\/login$/, /^\/login$/, /^\/widget\.js$/];

async function sessionToken(password: string) {
  const data = new TextEncoder().encode(`crm-session:${password}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // new.leofalkovsky.com: Leo's public holding site (named in the TRREB/PropTx agreements). Always public.
  const host = (req.headers.get("host") ?? "").toLowerCase();
  if (host.startsWith("new.leofalkovsky.com")) {
    if (pathname === "/site" || pathname.startsWith("/_next/") || pathname === "/favicon.ico") return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = "/site";
    url.search = "";
    return NextResponse.rewrite(url);
  }

  if (PUBLIC.some((re) => re.test(pathname))) return NextResponse.next();

  const password = process.env.CRM_PASSWORD;
  if (!password) {
    if (process.env.NODE_ENV === "production") return new NextResponse("Set CRM_PASSWORD to use the CRM.", { status: 503 });
    return NextResponse.next(); // local development
  }
  if (req.cookies.get("crm_session")?.value === (await sessionToken(password))) return NextResponse.next();

  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico).*)"],
};

export { sessionToken };
