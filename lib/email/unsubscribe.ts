import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/http";

// Falls back to a key derived from the database key, so links keep working if the CRM password changes.
const secret = () =>
  process.env.UNSUBSCRIBE_SECRET ||
  (process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY).update("unsubscribe-links").digest("hex")
    : process.env.CRON_SECRET || process.env.CRM_PASSWORD || "dev-unsubscribe-secret");

/** A link token that identifies a contact without exposing their id unsigned. */
export function unsubscribeToken(contactId: string) {
  const sig = createHmac("sha256", secret()).update(`unsub:${contactId}`).digest("base64url").slice(0, 22);
  return `${Buffer.from(contactId).toString("base64url")}.${sig}`;
}

export function contactFromToken(token: string): string | null {
  const [idPart, sig] = token.split(".");
  if (!idPart || !sig) return null;
  let id: string;
  try {
    id = Buffer.from(idPart, "base64url").toString();
  } catch {
    return null;
  }
  return safeEqual(unsubscribeToken(id).split(".")[1], sig) ? id : null;
}

export function unsubscribeUrl(contactId: string) {
  return `${process.env.APP_URL ?? "http://localhost:3000"}/u/${unsubscribeToken(contactId)}`;
}
