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

export function Shell({ active, title, sub, children }: { active: string; title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="border-b border-line">
        <div className="mx-auto max-w-[1240px] px-4 pt-6 sm:px-8">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-mut">Street Match CRM</p>
            <form action="/api/logout" method="post">
              <button className="text-sm text-mut underline underline-offset-2 hover:text-ink">Sign out</button>
            </form>
          </div>
          <h1 className="mt-1 text-3xl sm:text-4xl">{title}</h1>
          {sub ? <div className="mt-1 text-mut">{sub}</div> : null}
          <nav aria-label="CRM sections" className="mt-4 flex gap-1.5 overflow-x-auto pb-3">
            {TABS.map((t) => (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active === t.href ? "page" : undefined}
                className={`btn shrink-0 text-[15px] ${active === t.href ? "!border-ink !bg-ink !text-bg" : ""}`}
              >
                {t.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] px-4 py-6 sm:px-8">{children}</main>
    </>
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
