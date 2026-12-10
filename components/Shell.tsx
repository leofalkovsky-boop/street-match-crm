import Link from "next/link";
import type { ReactNode } from "react";

const TABS = [
  { href: "/", label: "Today" },
  { href: "/inbox", label: "Inbox" },
  { href: "/contacts", label: "Contacts" },
  { href: "/pipeline", label: "Pipeline" },
  { href: "/street-match", label: "Street Match" },
  { href: "/home-values", label: "Home values" },
  { href: "/campaigns", label: "Campaigns" },
  { href: "/emails", label: "Emails" },
  { href: "/reports", label: "Reports" },
  { href: "/try", label: "Try Ava" },
];

export function Shell({ active, title, sub, children, wide }: { active: string; title: string; sub?: ReactNode; children: ReactNode; wide?: boolean }) {
  const width = wide ? "max-w-none" : "max-w-[1280px]";
  return (
    <div className="min-h-screen lg:flex">
      <aside className="side bg-navy text-[#e9e4d6] lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col">
        <div className="flex items-center justify-between gap-3 px-4 pt-4 lg:block lg:px-5 lg:pt-7">
          <Link href="/" className="block">
            <span className="block font-serif text-[22px] font-semibold leading-tight text-white">Street Match</span>
            <span className="block text-[11px] uppercase tracking-[0.14em] text-gold">Leo Falkovsky · CRM</span>
          </Link>
          <form action="/api/logout" method="post" className="lg:hidden">
            <button className="min-h-11 px-2 text-sm text-[#c9cfda] underline underline-offset-2">Sign out</button>
          </form>
        </div>
        <nav aria-label="CRM sections" className="flex gap-1 overflow-x-auto px-3 py-3 lg:mt-5 lg:flex-col lg:overflow-visible lg:py-0">
          {TABS.map((t) => (
            <Link key={t.href} href={t.href} aria-current={active === t.href ? "page" : undefined} className="side-link shrink-0">
              {t.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto hidden border-t border-white/10 px-5 py-4 text-[13px] text-[#b9c0cc] lg:block">
          <p>RE/MAX Hallmark Chay Realty, Brokerage</p>
          <form action="/api/logout" method="post" className="mt-2">
            <button className="min-h-11 text-[#e9e4d6] underline underline-offset-2 hover:text-gold">Sign out</button>
          </form>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <header className={`mx-auto ${width} px-4 pt-6 sm:px-8 lg:pt-8`}>
          <h1 className="text-3xl sm:text-[40px]">{title}</h1>
          {sub ? <div className="mt-1.5 text-mut">{sub}</div> : null}
        </header>
        <main className={`mx-auto ${width} px-4 py-6 sm:px-8`}>{children}</main>
      </div>
    </div>
  );
}

export function ScorePill({ score }: { score: string }) {
  const tone =
    score === "hot" ? "!bg-[light-dark(#fde8dc,#3a1d0e)] !text-bad" : score === "warm" ? "" : "!bg-soft !text-mut";
  return <span className={`pill ${tone}`}>{score === "unknown" ? "New" : score[0].toUpperCase() + score.slice(1)}</span>;
}

export function AiPill({ status }: { status: string }) {
  const label = { active: "AI active", paused: "You're handling", handed_off: "Needs you", off: "AI off" }[status] ?? status;
  const tone = status === "handed_off" ? "!bg-bad !text-white" : status === "active" ? "" : "!bg-soft !text-mut";
  return <span className={`pill ${tone}`}>{label}</span>;
}

export const channelName = (c: string) => ({ sms: "Text", email: "Email", chat: "Website chat" })[c] ?? c;

export function when(iso?: string) {
  if (!iso) return "";
  const timeZone = "America/Toronto";
  const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone });
  const d = new Date(iso);
  const sameDay = day(d) === day(new Date());
  return d.toLocaleString(
    "en-CA",
    sameDay ? { hour: "numeric", minute: "2-digit", timeZone } : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone },
  );
}

/** 1st / 2nd / 3rd priority marker. */
export function PriorityBadge({ p }: { p?: number }) {
  if (!p) return null;
  return (
    <span className="ml-1.5 inline-grid h-5 w-5 place-items-center rounded-full bg-ink text-[11px] font-bold text-bg" title={`Priority ${p}`}>
      {p}
    </span>
  );
}
