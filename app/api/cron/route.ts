import { runScheduled, sendDigest } from "@/lib/jobs";
import { safeEqual } from "@/lib/http";

/**
 * Scheduled jobs. Vercel Cron calls this with "Authorization: Bearer CRON_SECRET".
 * ?job=digest sends the morning Street Match digest; anything else runs the regular sweep.
 */
export async function GET(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const secret = process.env.CRON_SECRET;
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return new Response("Unauthorized", { status: 401 });
  const job = new URL(req.url).searchParams.get("job");
  if (job === "digest") return Response.json({ digest: await sendDigest() });
  return Response.json(await runScheduled());
}
