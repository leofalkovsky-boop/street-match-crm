import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { Shell } from "@/components/Shell";
import { DealForm } from "../deal-form";

export default async function NewDealPage({ searchParams }: PageProps<"/pipeline/new">) {
  await connection();
  const sp = await searchParams;
  const contacts = (await getStore().list("contacts")).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Shell active="/pipeline" title="New deal">
      {contacts.length ? (
        <DealForm contacts={contacts} contactId={typeof sp.contact === "string" ? sp.contact : undefined} />
      ) : (
        <p className="text-mut">Add a contact first; every deal belongs to a client.</p>
      )}
    </Shell>
  );
}
