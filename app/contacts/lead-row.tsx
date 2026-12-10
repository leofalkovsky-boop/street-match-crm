import Link from "next/link";
import type { Contact } from "@/lib/types";
import { priceRange } from "@/lib/contact-filter";
import { ago, freshness, initials, tint, type LeadStats, type Touch } from "@/lib/lead-stats";
import { PriorityBadge } from "@/components/Shell";

const STAGE_TONE: Record<string, string> = {
  "New lead": "bg-[light-dark(#e6edf7,#1b2a44)] text-[light-dark(#1f4e79,#9cc3ee)]",
  "Active buyer": "bg-[light-dark(#e3f2ea,#12301f)] text-ok",
  "Active seller": "bg-[light-dark(#e3f2ea,#12301f)] text-ok",
  "Past client": "bg-acc2 text-gold-ink",
  Sphere: "bg-soft text-mut",
};

const SCORE: Record<string, [string, string]> = {
  hot: ["Hot", "bg-[light-dark(#fde8dc,#3a1d0e)] text-bad"],
  warm: ["Warm", "bg-[light-dark(#fff3d6,#3a2e0e)] text-gold-ink"],
  nurture: ["Nurture", "bg-[light-dark(#e6edf7,#1b2a44)] text-[light-dark(#1f4e79,#9cc3ee)]"],
};

const FRESH: Record<string, string> = {
  fresh: "text-ok",
  cooling: "text-gold-ink",
  cold: "text-bad",
  never: "text-mut",
};

/** Platform tags get a coloured letter dot, like AgentLocator's source badges. */
const PLATFORM: Record<string, [string, string]> = {
  AgentLocator: ["A", "#1f6fb2"],
  BoldTrail: ["B", "#d4572a"],
  LinkedIn: ["in", "#0a66c2"],
  KITS: ["K", "#2f6b4f"],
  Facebook: ["f", "#1877f2"],
  "Street Match": ["S", "#c9a95c"],
  "Phone contacts": ["P", "#5b3a6b"],
};

const td = "border-b border-line px-3 py-3 align-top";

function Icon({ d, className = "" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`inline-block h-[15px] w-[15px] shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
const PHONE = "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2";
const MAIL = "M3 6h18v12H3zM3 7l9 6 9-6";
const CHAT = "M4 5h16v11H8l-4 4z";
const FLAG = "M5 21V4h11l-2 4 2 4H5";
const CHECK = "M5 12l5 5L20 7";

function TouchLine({ icon, label, t, now }: { icon: string; label: string; t: Touch; now: Date }) {
  return (
    <div className="flex items-center gap-1.5 whitespace-nowrap" title={`${t.count} ${label}${t.last ? `, last ${ago(t.last, now)} ago` : ""}`}>
      <Icon d={icon} className="text-mut" />
      <span className="tabular-nums text-mut">({t.count})</span>
      <span className={t.last ? FRESH[freshness(t.last, now)] : "text-mut"}>{t.last ? ago(t.last, now) : "N/A"}</span>
    </div>
  );
}

export function LeadRow({ c, s, now }: { c: Contact; s?: LeadStats; now: Date }) {
  const last = s?.lastContact ?? c.lastContactedAt;
  const band = freshness(last, now);
  const score = SCORE[c.score];
  const platforms = (c.tags ?? []).filter((t) => PLATFORM[t]);
  const otherTags = (c.tags ?? []).filter((t) => !PLATFORM[t]);
  const phone = c.phone?.replace(/[^\d+]/g, "");
  const intent = c.qualification?.intent;
  const buy = intent === "buy" || intent === "both" ? c.timeline ?? c.qualification?.timeline ?? "Yes" : null;
  const sell = intent === "sell" || intent === "both" || c.houseToSell === "yes" ? c.sellerInfo?.timeline ?? c.timeline ?? "Yes" : null;
  const lastActive = s?.lastActive;

  return (
    <tr className="group bg-card transition-colors hover:bg-[light-dark(#fbf8f1,#13203a)]">
      <td className={`${td} w-10`}>
        <input type="checkbox" name="ids" value={c.id} form="bulk" className="mt-2 h-4 w-4 accent-[var(--navy)]" aria-label={`Select ${c.name}`} />
      </td>

      <td className={`${td} min-w-[17rem]`}>
        <div className="flex gap-3">
          <Link href={`/contacts/${c.id}`} aria-hidden="true" tabIndex={-1} className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[13px] font-semibold text-white ring-2 ring-gold/40" style={{ background: tint(c.name) }}>
            {initials(c.name)}
          </Link>
          <div className="min-w-0">
            <div className="flex items-center">
              <Link className="truncate text-[15px] font-semibold text-ink hover:text-acc hover:underline" href={`/contacts/${c.id}`}>{c.name || "(no name)"}</Link>
              <PriorityBadge p={c.priority} />
              {c.sample ? <span className="pill ml-2">Sample</span> : null}
            </div>
            {c.phone ? (
              <a href={`tel:${phone}`} className="mt-0.5 flex items-center gap-1.5 text-[13px] text-mut hover:text-acc"><Icon d={PHONE} />{c.phone}</a>
            ) : null}
            {c.email ? (
              <a href={`mailto:${c.email}`} className="flex max-w-[15rem] items-center gap-1.5 truncate text-[13px] text-mut hover:text-acc"><Icon d={MAIL} /><span className="truncate">{c.email}</span></a>
            ) : null}
            {platforms.length || otherTags.length ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                {platforms.map((t) => (
                  <Link key={t} href={`/contacts?tag=${encodeURIComponent(t)}`} title={t} className="grid h-5 min-w-5 place-items-center rounded-full px-1 text-[10px] font-bold text-white" style={{ background: PLATFORM[t][1] }}>
                    {PLATFORM[t][0]}
                  </Link>
                ))}
                {otherTags.slice(0, 2).map((t) => (
                  <Link key={t} href={`/contacts?tag=${encodeURIComponent(t)}`} className="max-w-[9rem] truncate rounded-full bg-acc2 px-2 py-0.5 text-[11px] text-acc">{t}</Link>
                ))}
                {otherTags.length > 2 ? <span className="text-[11px] text-mut" title={otherTags.slice(2).join(", ")}>+{otherTags.length - 2}</span> : null}
              </div>
            ) : null}
          </div>
        </div>
      </td>

      <td className={td}>
        <span className={`inline-block rounded-full px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap ${STAGE_TONE[c.stage] ?? "bg-soft"}`}>{c.stage}</span>
        <div className="mt-1.5 text-[13px] text-mut">{c.leadType ?? "Type not set"}</div>
        {score ? <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${score[1]}`}>{score[0]}</span> : null}
      </td>

      <td className={`${td} text-[13px]`}>
        <div className="font-semibold whitespace-nowrap text-ink">{new Date(c.createdAt).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Toronto" })}</div>
        <div className="text-mut whitespace-nowrap">{ago(c.createdAt, now)} ago</div>
        <div className="mt-1 max-w-[12rem] truncate text-mut" title={c.sourcePage ?? c.source}>{c.source}</div>
      </td>

      <td className={`${td} text-[13px]`}>
        {priceRange(c) ? <div className="font-semibold whitespace-nowrap text-ink">{priceRange(c)}</div> : <div className="text-mut">No price set</div>}
        <div className="text-mut">{c.city ?? c.qualification?.areas ?? ""}</div>
      </td>

      <td className={`${td} text-[13px] whitespace-nowrap`}>
        <div><span className="text-mut">Buy:</span> <span className={buy ? "font-semibold" : "text-mut"}>{buy ?? "N/A"}</span></div>
        <div><span className="text-mut">Sell:</span> <span className={sell ? "font-semibold" : "text-mut"}>{sell ?? "N/A"}</span></div>
      </td>

      <td className={`${td} text-[13px]`}>
        <div className={`text-center text-lg font-semibold leading-tight ${FRESH[band]}`}>{last ? ago(last, now) : "Never"}</div>
        <div className="mt-1 space-y-0.5">
          <TouchLine icon={PHONE} label="calls" t={s?.calls ?? { count: 0 }} now={now} />
          <TouchLine icon={MAIL} label="emails" t={s?.emails ?? { count: 0 }} now={now} />
          <TouchLine icon={CHAT} label="texts" t={s?.texts ?? { count: 0 }} now={now} />
        </div>
        {lastActive ? <div className="mt-1 text-[12px] text-ok" title="Last reply from them">Replied {ago(lastActive, now)} ago</div> : null}
      </td>

      <td className={`${td} text-[13px] whitespace-nowrap`}>
        <div className={`flex items-center gap-1.5 ${s?.overdueTasks ? "font-semibold text-bad" : s?.openTasks ? "text-gold-ink" : "text-mut"}`} title={`${s?.openTasks ?? 0} open${s?.overdueTasks ? `, ${s.overdueTasks} overdue` : ""}`}>
          <Icon d={FLAG} />{s?.openTasks ?? 0}
        </div>
        <div className="flex items-center gap-1.5 text-ok" title="Done"><Icon d={CHECK} />{s?.doneTasks ?? 0}</div>
      </td>

      <td className={`${td} whitespace-nowrap`}>
        <div className="flex gap-1 opacity-70 transition-opacity group-hover:opacity-100">
          {phone ? <a href={`tel:${phone}`} className="grid h-8 w-8 place-items-center rounded-full border border-line hover:border-gold hover:bg-acc2" aria-label={`Call ${c.name}`}><Icon d={PHONE} /></a> : null}
          {phone ? <a href={`sms:${phone}`} className="grid h-8 w-8 place-items-center rounded-full border border-line hover:border-gold hover:bg-acc2" aria-label={`Text ${c.name}`}><Icon d={CHAT} /></a> : null}
          {c.email ? <a href={`mailto:${c.email}`} className="grid h-8 w-8 place-items-center rounded-full border border-line hover:border-gold hover:bg-acc2" aria-label={`Email ${c.name}`}><Icon d={MAIL} /></a> : null}
        </div>
      </td>
    </tr>
  );
}
