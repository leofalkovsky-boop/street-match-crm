import { saveCampaign } from "@/lib/actions";
import { LEAD_KINDS, LEAD_KIND_LABELS, type Campaign } from "@/lib/types";
import { StepsEditor } from "./steps-editor";

export function CampaignForm({ campaign }: { campaign?: Campaign }) {
  return (
    <form action={saveCampaign} className="grid max-w-3xl gap-4">
      {campaign ? <input type="hidden" name="id" value={campaign.id} /> : null}
      <label className="grid gap-1 text-sm font-medium">
        Campaign name
        <input name="name" required className="field" defaultValue={campaign?.name ?? ""} />
      </label>
      <fieldset className="grid gap-2 rounded border border-line p-3">
        <legend className="px-1 text-sm font-semibold">Start automatically for new leads who are…</legend>
        <div className="flex flex-wrap gap-4">
          {LEAD_KINDS.map((k) => (
            <label key={k} className="flex items-center gap-2 text-[15px]">
              <input type="checkbox" name="leadTypes" value={k} defaultChecked={campaign?.leadTypes?.includes(k)} className="h-4 w-4" />
              {LEAD_KIND_LABELS[k]}
            </label>
          ))}
        </div>
        <p className="text-sm text-mut">Based on the lead type (Home Buyer, Home Seller, Rental, Landlord…). If your assistant is chatting with them, the drip starts after its follow-ups end. Only one drip starts per kind.</p>
      </fieldset>
      <p className="text-sm text-mut">Personalize with {"{first}"}, {"{name}"}, {"{address}"}, {"{city}"} and {"{agent}"}. Day 0 is the day someone is enrolled.</p>
      <StepsEditor initial={campaign?.steps ?? []} />
      <button className="btn btn-pri justify-self-start">Save campaign</button>
    </form>
  );
}
