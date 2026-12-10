import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { canEmail, listingMap } from "@/lib/email/send";
import { Shell } from "@/components/Shell";
import { EmailEditor } from "./editor";

export default async function EmailDesignPage({ params }: PageProps<"/emails/[id]">) {
  await connection();
  const { id } = await params;
  const store = getStore();
  const design = await store.get("email_designs", id);
  if (!design) notFound();
  const [settings, listings, allListings, contacts] = await Promise.all([store.getSettings(), listingMap(), store.list("listings"), store.list("contacts")]);
  const recipients = contacts
    .filter((c) => c.email)
    .map((c) => ({ id: c.id, name: c.name, email: c.email!, stage: c.stage, ok: canEmail(c), why: c.unsubscribedAt ? "Unsubscribed" : canEmail(c) ? "" : "No email consent on file" }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Shell active="/emails" title={design.name}>
      <EmailEditor
        design={design}
        settings={settings}
        listings={listings}
        listingOptions={allListings.filter((l) => l.status === "active").map((l) => ({ id: l.id, label: l.address }))}
        recipients={recipients}
        live={process.env.LIVE_SENDING === "true" && !!process.env.RESEND_API_KEY}
        aiReady={!!process.env.ANTHROPIC_API_KEY}
      />
    </Shell>
  );
}
