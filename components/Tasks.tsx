import Link from "next/link";
import { deleteTask, saveTask, toggleTask } from "@/lib/actions";
import { fmtDay, todayToronto } from "@/lib/dates";
import { SafeForm } from "./SafeForm";
import { TASK_KINDS, type Contact, type Task } from "@/lib/types";

const gcal = (t: Task, c?: Contact) => {
  const d = (t.due ?? todayToronto()).replace(/-/g, "");
  let dates: string;
  if (t.time) {
    const [h, m] = t.time.split(":").map(Number);
    const end = `${String(Math.min(23, h + 1)).padStart(2, "0")}${String(m).padStart(2, "0")}`;
    dates = `${d}T${t.time.replace(":", "")}00/${d}T${end}00`;
  } else {
    const next = new Date(`${t.due ?? todayToronto()}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    dates = `${d}/${next.toISOString().slice(0, 10).replace(/-/g, "")}`;
  }
  const details = [t.notes, c?.phone, c?.address].filter(Boolean).join("\n");
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(t.title + (c ? ` – ${c.name}` : ""))}&dates=${dates}&ctz=America/Toronto&details=${encodeURIComponent(details)}`;
};

export function TaskRow({ task, contact, showContact = true }: { task: Task; contact?: Contact; showContact?: boolean }) {
  const today = todayToronto();
  const late = !task.done && task.due && task.due < today;
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-t border-line py-3">
      <form action={toggleTask}>
        <input type="hidden" name="id" value={task.id} />
        <button
          className={`group/done mt-0.5 grid size-8 place-items-center rounded-full border-2 transition-colors ${task.done ? "border-ok bg-ok text-white" : "border-[#b9ad8f] text-transparent hover:border-ok hover:bg-ok/10 hover:text-ok"}`}
          aria-label={task.done ? `Mark "${task.title}" not done` : `Mark "${task.title}" done`}
          title={task.done ? "Mark not done" : "Mark done"}
        >
          ✓
        </button>
      </form>
      <div>
        <div className="text-xs font-semibold text-acc">{task.kind}{task.campaignId ? " · campaign step" : ""}</div>
        <div className={`font-semibold ${task.done ? "text-mut line-through" : ""}`}>{task.title}</div>
        <div className="text-sm text-mut">
          {showContact && contact ? (
            <>
              <Link href={`/contacts/${contact.id}`} className="text-acc">{contact.name}</Link> ·{" "}
            </>
          ) : null}
          <span className={late ? "text-bad" : ""}>
            {task.due ? (task.due === today ? "Today" : fmtDay(task.due)) : "No date"}
            {task.time ? ` ${task.time}` : ""}
            {late ? " · overdue" : ""}
          </span>
        </div>
        {task.notes ? <p className="mt-1 whitespace-pre-wrap text-sm">{task.notes}</p> : null}
        {task.body && !task.done ? (
          <details className="mt-1 text-sm">
            <summary className="cursor-pointer text-mut">Show the message</summary>
            <p className="mt-1 whitespace-pre-wrap rounded-lg bg-soft p-2">{task.body}</p>
          </details>
        ) : null}
      </div>
      {!task.done ? (
        <div className="col-start-2 flex flex-wrap gap-1.5">
          {contact?.phone && (task.kind === "Call" || task.kind === "Follow-up") ? (
            <a className="btn !min-h-9 text-sm" href={`tel:${contact.phone}`}>Call {contact.name.split(" ")[0]}</a>
          ) : null}
          {contact?.phone && task.kind === "Text" && !contact.unsubscribedAt ? (
            <a className={`btn !min-h-9 text-sm ${task.body ? "btn-pri" : ""}`} href={`sms:${contact.phone.replace(/[^\d+]/g, "")}${task.body ? `?&body=${encodeURIComponent(task.body)}` : ""}`}>
              {task.body ? "Open text" : "Text"}
            </a>
          ) : null}
          {contact?.email && task.kind === "Email" && !contact.unsubscribedAt ? (
            <a
              className={`btn !min-h-9 text-sm ${task.body ? "btn-pri" : ""}`}
              href={`mailto:${contact.email}${task.body ? `?subject=${encodeURIComponent(task.subject ?? "")}&body=${encodeURIComponent(task.body)}` : ""}`}
            >
              {task.body ? "Open email" : "Email"}
            </a>
          ) : null}
          <a className="btn !min-h-9 text-sm" href={gcal(task, contact)} target="_blank" rel="noopener">Add to Google Calendar</a>
          <details className="group/del relative">
            <summary className="btn !min-h-9 list-none text-sm text-mut [&::-webkit-details-marker]:hidden">Delete</summary>
            <form action={deleteTask} className="mt-1 flex items-center gap-2 text-sm">
              <input type="hidden" name="id" value={task.id} />
              <span className="text-mut">Delete this task?</span>
              <button className="btn !min-h-9 border-bad text-sm text-bad">Yes, delete</button>
            </form>
          </details>
        </div>
      ) : null}
    </li>
  );
}

export function NewTaskForm({ contacts, contactId, dealId }: { contacts?: Contact[]; contactId?: string; dealId?: string }) {
  return (
    <details className="rounded border border-line p-3">
      <summary className="cursor-pointer font-semibold">+ Add a task</summary>
      <SafeForm action={saveTask} className="mt-3 grid gap-3" okText="Task added">
        <label className="grid gap-1 text-sm font-medium">
          What needs doing
          <input name="title" required className="field" placeholder="e.g. Call about the Sample Way showing" />
        </label>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="grid gap-1 text-sm font-medium">
            Type
            <select name="kind" className="field" defaultValue="Follow-up">
              {TASK_KINDS.map((k) => <option key={k}>{k}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Due
            <input name="due" type="date" className="field" defaultValue={todayToronto()} />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Time (optional)
            <input name="time" type="time" className="field" />
          </label>
        </div>
        {contactId ? (
          <input type="hidden" name="contactId" value={contactId} />
        ) : contacts ? (
          <label className="grid gap-1 text-sm font-medium">
            Contact (optional)
            <select name="contactId" className="field" defaultValue="">
              <option value="">No contact</option>
              {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        ) : null}
        {dealId ? <input type="hidden" name="dealId" value={dealId} /> : null}
        <label className="grid gap-1 text-sm font-medium">
          Notes (optional)
          <textarea name="notes" className="field min-h-16" />
        </label>
        <button className="btn btn-pri justify-self-start">Add task</button>
      </SafeForm>
    </details>
  );
}
