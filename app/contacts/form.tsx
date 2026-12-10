import { saveContact } from "@/lib/actions";
import type { Contact } from "@/lib/types";

const STAGES = ["New lead", "Active buyer", "Active seller", "Past client", "Sphere"];
const SOURCES = ["Added by Leo", "Referral", "Past client", "Open house", "Phone", "Website lead", "Facebook", "Google Ads", "Sign call", "Other"];

export function ContactForm({ contact }: { contact?: Contact }) {
  const c = contact;
  const field = (name: string, label: string, value?: string, type = "text", extra: Record<string, string> = {}) => (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <input name={name} type={type} defaultValue={value ?? ""} className="field" {...extra} />
    </label>
  );
  return (
    <form action={saveContact} className="grid gap-3">
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      {field("name", "Full name", c?.name, "text", { required: "true", autoComplete: "off" })}
      <div className="grid gap-3 sm:grid-cols-2">
        {field("phone", "Mobile phone", c?.phone, "tel")}
        {field("email", "Email", c?.email, "email")}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("homePhone", "Home phone", c?.homePhone, "tel")}
        {field("workPhone", "Work phone", c?.workPhone, "tel")}
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {field("address", "Home address", c?.address, "text", { placeholder: "12 Sample Cres, Barrie" })}
        {field("postal", "Postal code", c?.postal)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">
          Stage
          <select name="stage" className="field" defaultValue={c?.stage ?? "Sphere"}>
            {STAGES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Source
          <select name="source" className="field" defaultValue={c?.source && SOURCES.includes(c.source) ? c.source : c?.source ? c.source : "Added by Leo"}>
            {[...new Set([...(c?.source ? [c.source] : []), ...SOURCES])].map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("tags", "Tags (comma separated)", c?.tags?.join(", "), "text", { placeholder: "Investor, Barrie, BoldTrail" })}
        <label className="grid gap-1 text-sm font-medium">
          Priority
          <select name="priority" className="field" defaultValue={c?.priority ? String(c.priority) : ""}>
            <option value="">None</option>
            <option value="1">1st priority</option>
            <option value="2">2nd priority</option>
            <option value="3">3rd priority</option>
          </select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">
          Lead type
          <input name="leadType" list="lead-types" defaultValue={c?.leadType ?? ""} className="field" />
          <datalist id="lead-types">
            {["Home Buyer", "Home Seller", "Buyer & Seller", "Rental", "Investor", "Mortgage"].map((t) => <option key={t} value={t} />)}
          </datalist>
        </label>
        {field("city", "City or area", c?.city)}
        {field("refSource", "Referred by", c?.refSource)}
        {field("timeline", "Timeline", c?.timeline, "text", { placeholder: "Spring 2027" })}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">
          Owns or rents
          <select name="ownsOrRents" className="field" defaultValue={c?.ownsOrRents ?? ""}>
            <option value="">Unknown</option>
            <option value="owns">Owns</option>
            <option value="rents">Rents</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          House to sell
          <select name="houseToSell" className="field" defaultValue={c?.houseToSell ?? ""}>
            <option value="">Unknown</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {field("priceMin", "Price from", c?.priceMin != null ? String(c.priceMin) : "", "text", { inputMode: "numeric", placeholder: "600000" })}
        {field("priceMax", "Price to", c?.priceMax != null ? String(c.priceMax) : "", "text", { inputMode: "numeric", placeholder: "850000" })}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {field("company", "Company (optional)", c?.company)}
        {field("birthday", "Birthday", c?.birthday, "date")}
        {field("weddingAnniversary", "Wedding anniversary", c?.weddingAnniversary, "date")}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">
          May I email them? (CASL)
          <select name="consentEmail" className="field" defaultValue={c?.consentEmail ?? "none"}>
            <option value="none">No consent on file</option>
            <option value="express">Yes, they agreed (express)</option>
            <option value="implied">Implied: client or inquiry in the last 2 years</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          May I text them?
          <select name="consentSms" className="field" defaultValue={c?.consentSms ?? "none"}>
            <option value="none">No consent on file</option>
            <option value="express">Yes, they agreed (express)</option>
            <option value="implied">Implied: client or inquiry in the last 2 years</option>
          </select>
        </label>
      </div>
      <label className="grid gap-1 text-sm font-medium">
        Notes
        <textarea name="notes" defaultValue={c?.notes ?? ""} className="field min-h-20" />
      </label>
      <p className="text-sm text-mut">The home address is used for Street Match. Ava never messages contacts you add here. Consent controls who you can include in designed emails and campaigns.</p>
      <button className="btn btn-pri justify-self-start">{c ? "Save changes" : "Add contact"}</button>
    </form>
  );
}
