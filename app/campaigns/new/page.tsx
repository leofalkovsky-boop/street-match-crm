import { Shell } from "@/components/Shell";
import { CampaignForm } from "../form";

export default function NewCampaignPage() {
  return (
    <Shell active="/campaigns" title="New campaign">
      <CampaignForm />
    </Shell>
  );
}
