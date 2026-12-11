import Link from "next/link";
import type { Contact } from "@/lib/types";
import { money } from "@/lib/contact-filter";
import { ago, freshness, type LeadStats, type Touch } from "@/lib/lead-stats";
import { PriorityBadge } from "@/components/Shell";
import { StageSelect } from "./stage-select";
import { mapsUrl } from "@/lib/maps";

/** Coloured letter circles for where a lead came from, like AgentLocator's tag badges. */
const PLATFORM: Record<string, [string, string]> = {
  AgentLocator: ["A", "var(--acc)"],
  BoldTrail: ["B", "#e2603a"],
  LinkedIn: ["in", "#0a66c2"],
  KITS: ["K", "#2e9d5b"],
  Facebook: ["F", "#1877f2"],
  "Street Match": ["S", "#3aa0e0"],
  "Phone contacts": ["P", "#8b5cc4"],
};
const TAG_COLORS = ["#e4407b", "#2e9d5b", "#f0a030", "#8b5cc4", "#3aa0e0", "#d9534f"];
const tagColor = (t: string) => TAG_COLORS[[...t].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 0) % TAG_COLORS.length];

/** AgentLocator colours "how long ago": green recent, amber older, grey never. */
const FRESH: Record<string, string> = {
  fresh: "text-[#2e9d5b]",
  cooling: "text-[#e0a020]",
  cold: "text-[#d9534f]",
  never: "text-[#9aa3ad]",
};

const td = "border-b border-[var(--line)] px-3 py-3 align-middle dark:border-line";
const BLUE = "text-[var(--acc)]";

function Icon({ d, className = "" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`inline-block h-[15px] w-[15px] shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
export const ICONS = {
  phone: "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  at: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm0 0v1.5a2.5 2.5 0 0 0 5 0V12a9 9 0 1 0-3.5 7.1",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  chat: "M4 5h16v11H8l-4 4z",
  flag: "M5 21V4h11l-2 4 2 4H5",
  check: "M5 12l5 5L20 7",
  home: "M3 11l9-7 9 7M5 10v10h14V10",
  db: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zm0 0v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  search: "M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zm5-2l4 4",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  plus: "M12 5v14M5 12h14",
  pin: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zm0-9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
};

function TouchLine({ icon, label, t, now }: { icon: string; label: string; t: Touch; now: Date }) {
  return (
    <div className="flex items-center gap-1.5 whitespace-nowrap" title={`${t.count} ${label}`}>
      <Icon d={icon} className="text-[var(--mut)]" />
      <span className="tabular-nums text-ink">({t.count})</span>
      <span className={t.last ? FRESH[freshness(t.last, now)] : "text-ink"}>{t.last ? ago(t.last, now) : "N/A"}</span>
    </div>
  );
}

/** "11 days", "1 mth", "3 mos": AgentLocator's activity wording. */
function since(iso: string | undefined, now: Date) {
  if (!iso) return "N/A";
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / 86_400_000);
  if (days < 1) return "Today";
  if (days < 31) return `${days} day${days === 1 ? "" : "s"}`;
  const m = Math.floor(days / 30.4);
  if (m < 12) return m === 1 ? "1 mth" : `${m} mos`;
  const y = Math.floor(days / 365);
  return y === 1 ? "1 yr" : `${y} yrs`;
}

const k = (n?: number) => (n == null ? "N/A" : money(n).replace("$", ""));

export function LeadRow({ c, s, now }: { c: Contact; s?: LeadStats; now: Date }) {
  const last = s?.lastContact ?? c.lastContactedAt;
  const tags = c.tags ?? [];
  const phone = c.phone?.replace(/[^\d+]/g, "");
  const intent = c.qualification?.intent;
  const buy = intent === "buy" || intent === "both" ? c.timeline ?? c.qualification?.timeline ?? "Yes" : null;
  const sell = intent === "sell" || intent === "both" || c.houseToSell === "yes" ? c.sellerInfo?.timeline ?? c.timeline ?? "Yes" : null;
  const reg = new Date(c.createdAt);
  const tz = "America/Toronto";
  const site = c.sourcePage ?? (/\./.test(c.source) ? `https://${c.source.replace(/^https?:\/\//, "")}/` : undefined);

  return (
    <tr className="bg-card even:bg-[var(--soft)] hover:bg-[var(--acc2)] dark:even:bg-[#0e1729] dark:hover:bg-[#13203a]">
      <td className={`${td} w-10 text-center`}>
        <input type="checkbox" name="ids" value={c.id} form="bulk" className="h-4 w-4" aria-label={`Select ${c.name}`} />
      </td>

      <td className={`${td} min-w-[16rem]`}>
        <div className="flex items-center">
          <Link className="text-[15px] text-ink hover:text-[var(--acc)] hover:underline" href={`/contacts/${c.id}`}>{c.name || "(no name)"}</Link>
          <PriorityBadge p={c.priority} />
          {c.sample ? <span className="pill ml-2">Sample</span> : null}
          {c.address ? (
            <a href={mapsUrl({ address: c.address, postal: c.postal })} target="_blank" rel="noopener noreferrer" className="ml-2 text-[var(--mut)] hover:text-[var(--acc)]" title={`${c.address}: open in Google Maps`} aria-label={`Map of ${c.address}`}>
              <Icon d={ICONS.pin} />
            </a>
          ) : null}
        </div>
        <div className="mt-1 space-y-0.5 text-[13px] text-ink">
          {c.phone ? <a href={`tel:${phone}`} className="flex items-center gap-1.5 hover:text-[var(--acc)]"><Icon d={ICONS.phone} className="text-[var(--mut)]" />{c.phone}</a> : null}
          {c.email ? <a href={`mailto:${c.email}`} className="flex max-w-[16rem] items-center gap-1.5 hover:text-[var(--acc)]"><Icon d={ICONS.at} className="text-[#2e9d5b]" /><span className="truncate">{c.email}</span></a> : null}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {tags.map((t) => {
            const p = PLATFORM[t];
            return (
              <Link key={t} href={`/contacts?tag=${encodeURIComponent(t)}`} title={t} className="grid h-[22px] min-w-[22px] place-items-center rounded-full px-1 text-[11px] font-bold text-white" style={{ background: p?.[1] ?? tagColor(t) }}>
                {p?.[0] ?? t.replace(/^[A-Z]{1,2}:\s*/, "")[0]?.toUpperCase()}
              </Link>
            );
          })}
          <Link href={`/contacts/${c.id}#tags`} className={`ml-0.5 ${BLUE}`} aria-label={`Add a tag to ${c.name}`}><Icon d={ICONS.plus} /></Link>
        </div>
      </td>

      <td className={`${td} min-w-[12rem]`}>
        <StageSelect id={c.id} stage={c.stage} name={c.name} />
        <div className="mt-1.5 text-[13px] text-ink">Status: {c.unsubscribedAt ? "Unsubscribed" : "Open"}</div>
        <div className="text-[13px] text-ink">Lead Type: <span className="font-semibold">{c.leadType ?? "Not set"}</span></div>
        {c.mortgage?.maturityDate || c.mortgage?.rate !== undefined || c.mortgage?.primeOffset !== undefined ? (
          <div className="mt-1 text-[12px] text-gold-ink" title="Current mortgage">
            🏦 {[c.mortgage.lender, c.mortgage.rateType === "fixed" && c.mortgage.rate !== undefined ? `${c.mortgage.rate}% fixed` : c.mortgage.primeOffset !== undefined ? `P${c.mortgage.primeOffset >= 0 ? "+" : "−"}${Math.abs(c.mortgage.primeOffset).toFixed(2)}` : c.mortgage.rate !== undefined ? `${c.mortgage.rate}%` : "", c.mortgage.maturityDate ? `matures ${c.mortgage.maturityDate.slice(0, 7)}` : ""].filter(Boolean).join(" · ")}
          </div>
        ) : null}
      </td>

      <td className={`${td} text-center text-[13px]`}>
        <div className="font-semibold whitespace-nowrap text-ink">{reg.toLocaleDateString("en-US", { month: "2-digit", day: "2-digit", year: "numeric", timeZone: tz })}</div>
        <div className="font-semibold whitespace-nowrap text-ink">at {reg.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz })}</div>
        <div className="mt-1 flex max-w-[14rem] items-center justify-center gap-1 text-ink" title={c.sourcePage ?? c.source}>
          <span className="truncate">{site ?? c.source}</span>
          <Link href={`/contacts?source=${encodeURIComponent(c.source)}`} aria-label={`More from ${c.source}`}><Icon d={ICONS.search} className="text-[var(--mut)]" /></Link>
        </div>
        {c.city ? <div className="text-ink">{c.city}</div> : null}
      </td>

      <td className={`${td} text-[13px] whitespace-nowrap`}>
        <div><span className="text-mut">Min:</span> <span className="font-semibold">{k(c.priceMin)}</span></div>
        <div><span className="text-mut">Max:</span> <span className="font-semibold">{k(c.priceMax)}</span></div>
      </td>

      <td className={`${td} text-[13px] whitespace-nowrap`}>
        <div><span className="text-mut">Buy:</span> <span className="font-semibold">{buy ?? "N/A"}</span></div>
        <div><span className="text-mut">Sell:</span> <span className="font-semibold">{sell ?? "N/A"}</span></div>
      </td>

      <td className={`${td} text-center text-[13px]`}>
        <div className={`font-semibold ${s?.lastActive ? BLUE : "text-[#9aa3ad]"}`}>{since(s?.lastActive, now)}</div>
        <div className={`mt-0.5 flex items-center justify-center gap-1 ${BLUE}`} title="Homes viewed (once your website feed is connected)"><Icon d={ICONS.home} className="text-[var(--mut)]" />0</div>
        <div className={`flex items-center justify-center gap-1 ${BLUE}`} title="Saved searches"><Icon d={ICONS.db} className="text-[var(--mut)]" />0</div>
      </td>

      <td className={`${td} text-[13px]`}>
        <div className={`text-center font-semibold ${last ? BLUE : "text-[#9aa3ad]"}`}>{last ? ago(last, now) : "Never"}</div>
        <div className="mt-0.5 space-y-0.5">
          <TouchLine icon={ICONS.phone} label="calls" t={s?.calls ?? { count: 0 }} now={now} />
          <TouchLine icon={ICONS.mail} label="emails" t={s?.emails ?? { count: 0 }} now={now} />
          <TouchLine icon={ICONS.chat} label="texts" t={s?.texts ?? { count: 0 }} now={now} />
        </div>
      </td>

      <td className={`${td} text-[13px] whitespace-nowrap`}>
        <Link href={`/contacts/${c.id}#tasks`} className="block">
          <div className="flex items-center gap-1.5 text-ink" title={`${s?.openTasks ?? 0} open${s?.overdueTasks ? `, ${s.overdueTasks} overdue` : ""}`}>
            <Icon d={ICONS.flag} className={s?.overdueTasks ? "text-[#d9534f]" : "text-[#e2603a]"} />{s?.openTasks ?? 0}
          </div>
          <div className="flex items-center gap-1.5 text-ink" title="Done"><Icon d={ICONS.check} className="text-[#2e9d5b]" />{s?.doneTasks ?? 0}</div>
        </Link>
      </td>
    </tr>
  );
}
