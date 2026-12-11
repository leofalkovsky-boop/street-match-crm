import { Shell } from "@/components/Shell";
import { CampaignImporter } from "./importer";

export default function Page() {
  return (
    <Shell active="/campaigns" title="Copy campaigns from AgentLocator">
      <CampaignImporter />
    </Shell>
  );
}
