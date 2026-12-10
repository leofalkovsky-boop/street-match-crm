import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { saveEmailSettings } from "@/lib/actions";
import { Shell } from "@/components/Shell";

export default async function EmailSettingsPage() {
  await connection();
  const s = await getStore().getSettings();
  const f = (name: string, label: string, value?: string, type = "text", hint?: string) => (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <input name={name} type={type} defaultValue={value ?? ""} className={type === "color" ? "h-11 w-20 rounded-lg border border-line" : "field"} />
      {hint ? <span className="font-normal text-mut">{hint}</span> : null}
    </label>
  );
  return (
    <Shell active="/emails" title="Email brand and footer">
      <form action={saveEmailSettings} className="grid max-w-2xl gap-4">
        <div className="flex gap-6">
          {f("brandColor", "Main colour", s.brandColor, "color")}
          {f("accentColor", "Accent colour (buttons)", s.accentColor, "color")}
        </div>
        {f("logoUrl", "Logo image link (optional)", s.logoUrl, "url", "An https:// link to your logo. Without one, your name is shown in the header.")}
        {f("headshotUrl", "Headshot image link (optional)", s.headshotUrl, "url", "An https:// link to a square photo of you.")}
        {f("agentTitle", "Title under your name", s.agentTitle)}
        {f("agentPhone", "Phone in the footer", s.agentPhone, "tel")}
        {f("mailingAddress", "Mailing address (required by CASL)", s.mailingAddress, "text", "Your brokerage or office address, e.g. 299 Lakeshore Dr, Barrie, ON L4N 7Y9.")}
        <button className="btn btn-pri justify-self-start">Save</button>
      </form>
    </Shell>
  );
}
