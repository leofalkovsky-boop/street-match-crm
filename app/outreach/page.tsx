import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { Shell } from "@/components/Shell";
import { reachBy, startOutreach } from "@/lib/outreach";
import { GOALS, type GoalKey } from "@/lib/outreach-goals";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function OutreachPage({ searchParams }: { searchParams: SP }) {
  await connection();
  const sp = await searchParams;
  const ids = (one(sp.ids) ?? "").split(",").filter(Boolean).slice(0, 200);
  const goalKey = (one(sp.goal) ?? "mortgage") as GoalKey;
  const preset = GOALS[goalKey] ?? GOALS.mortgage;
  const store = getStore();
  const [settings, contacts] = await Promise.all([store.getSettings(), store.list("contacts")]);
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const people = await Promise.all(ids.map(async (id) => ({ c: byId.get(id), by: byId.get(id) ? await reachBy(byId.get(id)!, "auto") : null })));
  const reachable = people.filter((p) => p.c && p.by);
  const field = "w-full rounded border border-line bg-card px-3 py-2 text-sm";

  return (
    <Shell active="/inbox" title="Start a conversation" sub={`You write the first message. ${settings.assistantName} can carry on when they reply.`}>
      {!ids.length ? (
        <p className="text-sm">Choose who to message first: open a lead and click <b>Start a conversation</b>, or use <b>Check in with all</b> on the <Link href="/opportunities" className="text-acc underline">Opportunities</Link> page.</p>
      ) : (
        <form action={startOutreach} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <input type="hidden" name="ids" value={reachable.map((p) => p.c!.id).join(",")} />
          <section className="panel grid gap-4 p-4">
            <div className="flex flex-wrap gap-2 text-sm">
              {(Object.keys(GOALS) as GoalKey[]).map((k) => (
                <Link key={k} href={`/outreach?ids=${ids.join(",")}&goal=${k}`} className={`ptab ${k === goalKey ? "" : "opacity-70"}`} aria-current={k === goalKey ? "page" : undefined}>{GOALS[k].label}</Link>
              ))}
            </div>
            <label className="grid gap-1 text-sm font-medium">
              Your message
              <textarea name="message" required defaultValue={preset.message} className={`${field} min-h-32 font-normal`} />
              <span className="text-xs font-normal text-mut">{"{first}"} becomes each person&apos;s first name. Texts end with your name and &ldquo;Reply STOP to opt out&rdquo;; emails end with your name, brokerage and an opt-out line.</span>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Email subject (used when someone can only be reached by email)
              <input name="subject" defaultValue={goalKey === "renewal" ? "Your mortgage renewal" : goalKey === "pastClient" ? "Checking in" : "Checking in on your mortgage"} className={`${field} font-normal`} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Send by
              <select name="channel" defaultValue="auto" className={`${field} font-normal`}>
                <option value="auto">Text if I can, otherwise email</option>
                <option value="sms">Text (email if there&apos;s no mobile number)</option>
                <option value="email">Email (text if there&apos;s no email)</option>
              </select>
            </label>

            <fieldset className="grid gap-2 rounded border border-line p-3">
              <label className="flex items-start gap-2 text-sm font-medium">
                <input type="checkbox" name="ava" defaultChecked className="mt-1" />
                <span>Let {settings.assistantName} handle the replies<span className="block font-normal text-mut">She continues the conversation toward the goal below, saves what she learns to their file, and hands it to you (with an alert) the moment they&apos;re interested or ask for you. She always says she&apos;s your assistant.</span></span>
              </label>
              <input type="hidden" name="goal" value={goalKey} />
              <p className="text-sm"><b>{settings.assistantName}&apos;s goal:</b> {preset.goal}</p>
            </fieldset>

            <button className="btn btn-pri justify-self-start">Send to {reachable.length} {reachable.length === 1 ? "person" : "people"}</button>
            <p className="text-xs text-mut">Until texting and email are connected, messages are saved as &ldquo;test mode, not sent&rdquo; so you can try this safely.</p>
          </section>

          <aside className="panel p-4">
            <h2 className="panel-h">Who gets it · {reachable.length} of {ids.length}</h2>
            <ul className="mt-2 max-h-[60vh] divide-y divide-line overflow-y-auto text-sm">
              {people.map(({ c, by }, i) => (
                <li key={c?.id ?? i} className="flex justify-between gap-2 py-1.5">
                  <span className="truncate">{c?.name ?? "Unknown contact"}</span>
                  <span className={by ? "text-mut" : "text-bad"}>{by === "sms" ? "Text" : by === "email" ? "Email" : c?.unsubscribedAt ? "Opted out" : "No way to reach"}</span>
                </li>
              ))}
            </ul>
          </aside>
        </form>
      )}
    </Shell>
  );
}
