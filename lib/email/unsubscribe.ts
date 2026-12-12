import { createHmac } from "node:crypto";
import { safeEqual } from "@/lib/http";

// Falls back to a key derived from the database key, so links keep working if the CRM password changes.
const secret = () =>
  process.env.UNSUBSCRIBE_SECRET ||
  (process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY).update("unsubscribe-links").digest("hex")
    : process.env.CRON_SECRET || process.env.CRM_PASSWORD || "dev-unsubscribe-secret");

/** A signed link token for one purpose ("unsub", "eval"…); a token for one purpose never works for another. */
function signedToken(purpose: string, contactId: string) {
  const sig = createHmac("sha256", secret()).update(`${purpose}:${contactId}`).digest("base64url").slice(0, 22);
  return `${Buffer.from(contactId).toString("base64url")}.${sig}`;
}

function idFromToken(purpose: string, token: string): string | null {
  const [idPart, sig] = token.split(".");
  if (!idPart || !sig) return null;
  let id: string;
  try {
    id = Buffer.from(idPart, "base64url").toString();
  } catch {
    return null;
  }
  return safeEqual(signedToken(purpose, id).split(".")[1], sig) ? id : null;
}

/** A link token that identifies a contact without exposing their id unsigned. */
export const unsubscribeToken = (contactId: string) => signedToken("unsub", contactId);
export const contactFromToken = (token: string) => idFromToken("unsub", token);

/** "Get my free home evaluation" links in alert and value-update emails. */
export const evaluationToken = (contactId: string) => signedToken("eval", contactId);
export const contactFromEvaluationToken = (token: string) => idFromToken("eval", token);
export function evaluationUrl(contactId: string, listingId?: string) {
  return `${process.env.APP_URL ?? "http://localhost:3000"}/v/${evaluationToken(contactId)}${listingId ? `?l=${encodeURIComponent(listingId)}` : ""}`;
}

export function unsubscribeUrl(contactId: string) {
  return `${process.env.APP_URL ?? "http://localhost:3000"}/u/${unsubscribeToken(contactId)}`;
}
