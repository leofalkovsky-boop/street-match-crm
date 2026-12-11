import { Shell } from "@/components/Shell";
import { HistoryImport } from "./importer";

export default function ImportHistoryPage() {
  return (
    <Shell active="/contacts" title="Import AgentLocator history" sub="Notes, texts, emails, website visits and the homes each lead viewed, with their original dates.">
      <HistoryImport />
    </Shell>
  );
}
