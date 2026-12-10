import { createHmac } from "node:crypto";
import { after } from "next/server";
import { getStore } from "@/lib/db";
import { createLead, LeadInput } from "@/lib/leads";
import { safeEqual } from "@/lib/http";

/**
 * Facebook / Instagram Lead Ads → CRM contacts.
 * Set up in Meta: an app with the "leadgen" webhook pointing here, subscribed to Leo's Page.
 * Needs FACEBOOK_VERIFY_TOKEN, FACEBOOK_APP_SECRET and FACEBOOK_PAGE_TOKEN. Off until those are set.
 */
export async function GET(req: Request) {
  const u = new URL(req.url).searchParams;
  const token = process.env.FACEBOOK_VERIFY_TOKEN;
  if (token && u.get("hub.mode") === "subscribe" && safeEqual(u.get("hub.verify_token") ?? "", token)) {
    return new Response(u.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

type Change = { field?: string; value?: { leadgen_id?: string; form_id?: string; page_id?: string } };

export async function POST(req: Request) {
  const secret = process.env.FACEBOOK_APP_SECRET;
  const pageToken = process.env.FACEBOOK_PAGE_TOKEN;
  if (!secret || !pageToken) return new Response("Facebook leads are not set up", { status: 503 });
  const raw = await req.text();
  const sig = req.headers.get("x-hub-signature-256") ?? "";
  const expected = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
  if (!safeEqual(sig, expected)) return new Response("Bad signature", { status: 401 });

  let body: { entry?: { changes?: Change[] }[] };
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const ids = (body.entry ?? []).flatMap((e) => (e.changes ?? []).filter((c) => c.field === "leadgen" && c.value?.leadgen_id).map((c) => c.value!.leadgen_id!));
  // Meta wants a fast 200; fetch the lead details after responding.
  after(async () => {
    for (const id of ids) await importFacebookLead(id, pageToken).catch((e) => console.error("[facebook lead]", id, e));
  });
  return new Response("OK");
}

/** Turns Meta's field list into a lead. Field names vary by form, so common ones are matched loosely. */
export function fieldsToLead(fields: { name: string; values?: string[] }[]) {
  const get = (...names: RegExp[]) => fields.find((f) => names.some((n) => n.test(f.name)))?.values?.[0]?.trim() ?? "";
  const first = get(/^first_?name$/i);
  const last = get(/^last_?name$/i);
  const name = get(/^full_?name$/i, /^name$/i) || [first, last].filter(Boolean).join(" ");
  const known = /^(full_?name|name|first_?name|last_?name|email|phone(_number)?|street_address|post(al)?_code|zip(_code)?|city)$/i;
  const extra = fields.filter((f) => !known.test(f.name) && f.values?.length).map((f) => `${f.name.replace(/_/g, " ")}: ${f.values!.join(", ")}`);
  return {
    name: name || "Facebook lead",
    email: get(/^email$/i).toLowerCase(),
    phone: get(/^phone(_number)?$/i),
    address: [get(/^street_address$/i), get(/^city$/i)].filter(Boolean).join(", ") || undefined,
    postal: get(/^post(al)?_code$/i, /^zip(_code)?$/i) || undefined,
    message: extra.join("\n").slice(0, 2000) || undefined,
  };
}

async function importFacebookLead(leadgenId: string, pageToken: string) {
  const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(leadgenId)}?fields=field_data,ad_name,form_id,created_time`, {
    headers: { Authorization: `Bearer ${pageToken}` },
  });
  if (!res.ok) throw new Error(`Graph ${res.status}`);
  const lead = (await res.json()) as { field_data?: { name: string; values?: string[] }[]; ad_name?: string };
  const parsed = LeadInput.safeParse({ ...fieldsToLead(lead.field_data ?? []), source: "Facebook", sourcePage: lead.ad_name ? `Ad: ${lead.ad_name}` : "Facebook Lead Ad", consent: false });
  if (!parsed.success) return;
  const { contact } = await createLead(parsed.data);
  const store = getStore();
  const fresh = await store.get("contacts", contact.id);
  if (fresh && !(fresh.tags ?? []).includes("Facebook")) await store.update("contacts", fresh.id, { tags: [...(fresh.tags ?? []), "Facebook"] });
}
