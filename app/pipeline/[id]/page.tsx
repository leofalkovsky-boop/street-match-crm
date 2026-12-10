import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { short } from "@/lib/dates";
import { Shell } from "@/components/Shell";
import { NewTaskForm, TaskRow } from "@/components/Tasks";
import { DealForm } from "../deal-form";

export default async function DealPage({ params }: PageProps<"/pipeline/[id]">) {
  await connection();
  const { id } = await params;
  const store = getStore();
  const deal = await store.get("deals", id);
  if (!deal) notFound();
  const [contacts, tasks] = await Promise.all([store.list("contacts"), store.list("tasks", { dealId: id })]);
  const client = contacts.find((c) => c.id === deal.contactId);
  const open = tasks.filter((t) => !t.done);
  return (
    <Shell
      active="/pipeline"
      title={`${deal.side}: ${deal.address || "address TBD"}`}
      sub={
        <span>
          {client ? <Link href={`/contacts/${client.id}`} className="text-acc">{client.name}</Link> : "No client"} · {deal.stage} · GCI{" "}
          {short(((deal.price ?? 0) * deal.commissionPct) / 100)}
        </span>
      }
    >
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <DealForm deal={deal} contacts={contacts.sort((a, b) => a.name.localeCompare(b.name))} />
        <aside>
          <h2 className="text-2xl">Deal tasks</h2>
          <ul className="mt-2">{open.map((t) => <TaskRow key={t.id} task={t} contact={client} />)}</ul>
          {!open.length ? <p className="mb-3 text-mut">No open tasks.</p> : null}
          <NewTaskForm contactId={deal.contactId} dealId={deal.id} />
        </aside>
      </div>
    </Shell>
  );
}
