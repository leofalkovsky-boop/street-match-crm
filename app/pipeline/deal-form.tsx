import { deleteDeal, saveDeal } from "@/lib/actions";
import { DEAL_DOCS, DEAL_STAGES, DOC_STATUSES, MORTGAGE_STATUSES, type Contact, type Deal } from "@/lib/types";

export function DealForm({ deal, contacts, contactId }: { deal?: Deal; contacts: Contact[]; contactId?: string }) {
  const d = deal;
  const side = d?.side ?? "Buyer";
  return (
    <>
      <form action={saveDeal} className="grid max-w-3xl gap-4">
        {d ? <input type="hidden" name="id" value={d.id} /> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium">
            Client
            <select name="contactId" required className="field" defaultValue={d?.contactId ?? contactId ?? ""}>
              <option value="" disabled>Choose a contact</option>
              {contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <fieldset className="grid gap-1 text-sm font-medium">
            <legend className="mb-1">Side</legend>
            <div className="flex gap-4">
              {(["Buyer", "Seller"] as const).map((s) => (
                <label key={s} className="flex min-h-11 items-center gap-2 font-normal">
                  <input type="radio" name="side" value={s} defaultChecked={side === s} className="size-5" /> {s}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <label className="grid gap-1 text-sm font-medium">
          Property address
          <input name="address" className="field" defaultValue={d?.address ?? ""} placeholder="Address, or leave blank until there's a property" />
        </label>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="grid gap-1 text-sm font-medium">
            Price ($)
            <input name="price" inputMode="numeric" className="field" defaultValue={d?.price ?? ""} />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Your commission (%)
            <input name="commissionPct" type="number" step="0.05" min="0" max="10" className="field" defaultValue={d?.commissionPct ?? 2.5} />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Stage
            <select name="stage" className="field" defaultValue={d?.stage ?? "Lead"}>
              {[...DEAL_STAGES, "Lost"].map((s) => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Closing date
            <input name="closeDate" type="date" className="field" defaultValue={d?.closeDate ?? ""} />
          </label>
        </div>
        <label className="grid gap-1 text-sm font-medium sm:max-w-xs">
          Mortgage (buyers)
          <select name="mortgage" className="field" defaultValue={d?.mortgage ?? "Not discussed"}>
            {MORTGAGE_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>

        <fieldset className="grid gap-2 rounded-xl border border-line p-4">
          <legend className="px-1 font-semibold">Documents ({side} side)</legend>
          {DEAL_DOCS[side].map((name) => (
            <label key={name} className="grid items-center gap-2 text-[15px] sm:grid-cols-[minmax(0,1fr)_200px]">
              {name}
              <select name={`doc:${name}`} className="field !min-h-10" defaultValue={d?.docs?.[name] ?? "Not started"}>
                {DOC_STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </label>
          ))}
          <p className="text-sm text-mut">
            Typical Ontario paperwork; confirm the exact forms with your brokerage. Switching Buyer/Seller shows the other list after you save.{" "}
            <a href="https://app.docusign.com" target="_blank" rel="noopener" className="text-acc">Open DocuSign</a>
          </p>
        </fieldset>

        <label className="grid gap-1 text-sm font-medium">
          Notes
          <textarea name="notes" className="field min-h-20" defaultValue={d?.notes ?? ""} />
        </label>
        <button className="btn btn-pri justify-self-start">{d ? "Save deal" : "Create deal"}</button>
      </form>
      {d ? (
        <form action={deleteDeal} className="mt-8 max-w-3xl border-t border-line pt-4">
          <input type="hidden" name="id" value={d.id} />
          <details>
            <summary className="cursor-pointer text-sm text-mut">Delete this deal</summary>
            <button className="btn mt-2 text-bad">Delete permanently</button>
          </details>
        </form>
      ) : null}
    </>
  );
}
