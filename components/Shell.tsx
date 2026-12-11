import Link from "next/link";
import type { ReactNode } from "react";

/* Simple line icons (24×24, stroke) in the AgentLocator style. */
const ICON: Record<string, string> = {
  today: "M3 11.5 12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5h4v5",
  leads: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0",
  inbox: "M4 5h16v11H9l-5 4V5Zm4 5h.01M12 10h.01M16 10h.01",
  pipeline: "M4 6h16M4 12h11M4 18h6",
  street: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Zm0-8.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z",
  values: "M3 20h18M6 17V10m6 7V6m6 11v-4",
  campaigns: "M5 4v16M5 5h11l-2 4 2 4H5",
  emails: "M3 6h18v12H3V6Zm0 0 9 7 9-7",
  reports: "M4 20V10m6 10V4m6 16v-7m4 7H2",
  ava: "M12 3v2m0 14v2M5 12H3m18 0h-2M7 7l-1.5-1.5M18.5 18.5 17 17M7 17l-1.5 1.5M18.5 5.5 17 7M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
  spark: "M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z",
  bank: "M3 10 12 4l9 6M5 10v8m4-8v8m6-8v8m4-8v8M3 20h18",
  menu: "M4 7h16M4 12h16M4 17h16",
  calendar: "M4 6h16v14H4V6Zm0 4h16M8 3v4m8-4v4",
  out: "M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10",
};

export function Icon({ name, className = "h-5 w-5" }: { name: keyof typeof ICON | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={ICON[name] ?? ICON.menu} />
    </svg>
  );
}

const TABS = [
  { href: "/", label: "Today", icon: "today" },
  { href: "/contacts", label: "Leads", icon: "leads" },
  { href: "/inbox", label: "Inbox", icon: "inbox" },
  { href: "/pipeline", label: "Pipeline", icon: "pipeline" },
  { href: "/mortgages", label: "Mortgages", icon: "bank" },
  { href: "/opportunities", label: "Opportunities", icon: "spark" },
  { href: "/street-match", label: "Street Match", icon: "street" },
  { href: "/home-values", label: "Home values", icon: "values" },
  { href: "/campaigns", label: "Campaigns", icon: "campaigns" },
  { href: "/emails", label: "Emails", icon: "emails" },
  { href: "/reports", label: "Reports", icon: "reports" },
  { href: "/try", label: "Try Ava", icon: "ava" },
];

/**
 * AgentLocator-style frame: white top bar with the logo and quick icons, a slim icon rail on the left
 * that opens out to show labels, and a light grey work area.
 */
export function Shell({
  active,
  title,
  sub,
  children,
  wide,
  actions,
}: {
  active: string;
  title?: string;
  sub?: ReactNode;
  children: ReactNode;
  wide?: boolean;
  /** Toolbar links shown in the top bar next to the logo (e.g. Apply actions, Add new lead). */
  actions?: ReactNode;
}) {
  const width = wide ? "max-w-none" : "max-w-[1440px]";
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-40 flex h-[56px] items-center bg-navy text-white shadow-[0_1px_0_rgb(201_169_92/0.35)]">
        <Link href="/contacts" aria-label="Leads" className="flex h-[56px] w-[62px] shrink-0 items-center justify-center text-gold hover:bg-white/5">
          <Icon name="menu" className="h-6 w-6" />
        </Link>
        <Link href="/" className="ml-3 flex shrink-0 items-baseline gap-1.5 pr-4">
          <span className="font-serif text-[21px] font-semibold tracking-tight text-white">Street <span className="italic text-gold">Match</span></span>
          <span className="inline text-[11px] uppercase tracking-[0.16em] text-[#aeb7c7] max-sm:hidden">Leo Falkovsky</span>
        </Link>
        <div className="flex min-w-0 flex-1 items-center gap-6 overflow-x-auto pl-4 text-[12px] font-semibold uppercase tracking-[0.1em] text-[#d9dee8] [&_a:hover]:text-gold max-md:hidden">{actions}</div>
        <nav aria-label="Shortcuts" className="ml-auto flex items-center gap-1 pr-3 text-[#d9dee8]">
          <Link href="/inbox" className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/10 hover:text-gold" aria-label="Inbox"><Icon name="inbox" /></Link>
          <Link href="/" className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/10 hover:text-gold" aria-label="Today's tasks"><Icon name="calendar" /></Link>
          <Link href="/emails" className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/10 hover:text-gold" aria-label="Emails"><Icon name="emails" /></Link>
          <form action="/api/logout" method="post">
            <button className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/10 hover:text-gold" aria-label="Sign out" title="Sign out"><Icon name="out" /></button>
          </form>
        </nav>
      </header>

      {/* Phones: the sections scroll sideways under the top bar. */}
      <nav aria-label="CRM sections" className="flex gap-1 overflow-x-auto border-b border-line bg-card px-2 lg:hidden">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} aria-current={active === t.href ? "page" : undefined} className="ptab shrink-0">
            {t.label}
          </Link>
        ))}
      </nav>

      {/* Desktop: icon rail that widens on hover or keyboard focus to show labels. */}
      <aside className="block group fixed bottom-0 left-0 top-[56px] z-30 w-[62px] overflow-hidden bg-navy2 pt-2 transition-[width] duration-150 hover:w-52 hover:shadow-xl focus-within:w-52 focus-within:shadow-xl max-lg:hidden">
        <nav aria-label="CRM sections">
          {TABS.map((t) => (
            <Link key={t.href} href={t.href} aria-current={active === t.href ? "page" : undefined} className="rail-link" title={t.label}>
              <Icon name={t.icon} />
              <span className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">{t.label}</span>
            </Link>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 lg:pl-[62px]">
        {actions ? <div className="flex flex-wrap gap-x-5 gap-y-1 border-b border-line bg-card px-4 py-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-acc md:hidden">{actions}</div> : null}
        {title ? (
          <div className={`mx-auto ${width} px-4 pt-5 sm:px-6`}>
            <h1 className="font-serif text-[30px] font-semibold text-navy dark:text-ink">{title}</h1>
            {sub ? <div className="mt-1 text-[14px] text-mut">{sub}</div> : null}
          </div>
        ) : null}
        <main className={`mx-auto ${width} px-4 py-4 sm:px-6`}>{children}</main>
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
