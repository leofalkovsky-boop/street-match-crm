import { NextResponse } from "next/server";
import { sessionToken } from "@/proxy";
import { clientIp, rateLimited, safeEqual } from "@/lib/http";

export async function POST(req: Request) {
  if (rateLimited(`login:${clientIp(req)}`, 8, 15 * 60_000)) {
    return NextResponse.redirect(new URL("/login?error=locked", req.url), 303);
  }
  const password = process.env.CRM_PASSWORD;
  const form = await req.formData();
  const given = String(form.get("password") ?? "");
  if (!password || !safeEqual(given, password)) {
    return NextResponse.redirect(new URL("/login?error=1", req.url), 303);
  }
  const res = NextResponse.redirect(new URL("/", req.url), 303);
  res.cookies.set("crm_session", await sessionToken(password), {
    httpOnly: true,
    secure: new URL(req.url).protocol === "https:",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
