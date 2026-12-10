import { saveCampaign } from "@/lib/actions";
import type { Campaign } from "@/lib/types";
import { StepsEditor } from "./steps-editor";

export function CampaignForm({ campaign }: { campaign?: Campaign }) {
  return (
    <form action={saveCampaign} className="grid max-w-3xl gap-4">
      {campaign ? <input type="hidden" name="id" value={campaign.id} /> : null}
      <label className="grid gap-1 text-sm font-medium">
        Campaign name
        <input name="name" required className="field" defaultValue={campaign?.name ?? ""} />
      </label>
      <p className="text-sm text-mut">Personalize with {"{first}"}, {"{name}"}, {"{address}"} and {"{agent}"}. Day 0 is the day someone is enrolled.</p>
      <StepsEditor initial={campaign?.steps ?? []} />
      <button className="btn btn-pri justify-self-start">Save campaign</button>
    </form>
  );
}
