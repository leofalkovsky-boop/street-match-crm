/**
 * Hard rules checked in code, so they hold even if the AI model gets something wrong.
 */

const OPT_OUT = /^\s*(stop|stopall|unsubscribe|cancel|end|quit|arr[eê]t|arreter|arrêter|d[ée]sabonner|remove me|opt ?out)\s*[.!]*\s*$/i;
const OPT_OUT_PHRASE = /\b(stop (texting|messaging|emailing|contacting) me|don'?t (text|message|email|contact) me|take me off|remove me from)\b/i;

export function isOptOut(text: string) {
  return OPT_OUT.test(text) || OPT_OUT_PHRASE.test(text);
}

export const HANDOFF_TRIGGERS: { reason: string; re: RegExp }[] = [
  { reason: "Wants a showing", re: /\b(showings?|viewings?|walk ?through|book a (tour|viewing)|(see|view|tour|visit|look at) (it|them|((the|this|that|a few|some|a couple of|these|those|your) )?([\w'-]+ ){0,3}(house|home|place|condo|townhouse|property|properties|listing|listings|homes|houses|condos|townhouses)))\b/i },
  { reason: "Wants a valuation or to list", re: /\b(what('?s| is) my (home|house|place|condo) worth|valuation|apprais|list (my|our) (home|house)|sell(ing)? (my|our) (home|house|place|condo)\b.*\b(soon|now|asap|this (spring|summer|fall|winter|month|year)))/i },
  { reason: "Wants to make an offer", re: /\b(make an offer|put in an offer|submit an offer|bid on)\b/i },
  { reason: "Mortgage or financing question", re: /\b(rates?|interest rate|qualify|down ?payment|refinanc|heloc|amortiz|cmhc|lender|how much can (i|we) (borrow|afford))\b/i },
  { reason: "Asked for Leo or a call", re: /\b(call me|phone me|give me a call|(talk|speak|chat) (to|with) (someone|a person|an agent|a human|leo)|real person)\b/i },
  { reason: "Legal, tax or dispute", re: /\b(lawyer|legal|sue|lawsuit|tax|land transfer|dispute|complain|complaint|reco)\b/i },
  { reason: "Upset or frustrated", re: /\b(angry|upset|ridiculous|terrible|scam|annoyed|frustrat|wtf|stop wasting)\b/i },
  { reason: "Another agent or lender", re: /\b(i'?m (a|an) (realtor|agent|broker|lender)|co-?op|cooperating (agent|brokerage))\b/i },
];

/**
 * Topics Leo should know about but that don't need the conversation stopped.
 * Ava answers warmly, tells Leo, and keeps qualifying.
 */
export const NOTIFY_TRIGGERS: { reason: string; re: RegExp }[] = [
  { reason: "Needs a mortgage", re: /\b(mortgage|pre-?approv|financing|finance)\b/i },
];

export function notifyReason(text: string): string | null {
  return NOTIFY_TRIGGERS.find((t) => t.re.test(text))?.reason ?? null;
}

/** Does this answer sound like a timeline? */
export function looksLikeTimeline(text: string) {
  return /\b(\d+|one|two|three|four|five|six|few|couple|next|this|later|soon|now|asap|immediately|week|weeks|month|months|year|years|spring|summer|fall|autumn|winter|january|february|march|april|may|june|july|august|september|october|november|december|not sure|no rush|browsing|just looking|whenever|flexible|20\d\d)\b/i.test(text);
}

/** First matching reason the lead's message needs Leo, or null. */
export function handoffReason(text: string): string | null {
  return HANDOFF_TRIGGERS.find((t) => t.re.test(text))?.reason ?? null;
}

/**
 * Words the assistant must never use about a neighbourhood (steering, Ontario Human Rights Code).
 * If the AI's own draft contains one, the draft is blocked and Leo takes over.
 */
const STEERING = /\b(safe neighbou?rhood|unsafe|crime|good (area|neighbou?rhood) for (families|kids)|ethnic|immigrants?|religio|church|mosque|synagogue|temple|demographic|diverse|diversity|kind of people|type of people|wealthy area|poor area|sketchy|ghetto|rough area)\b/i;
const PROMISES = /\b(guarantee|guaranteed|you('?ll| will) (get|be) approved|worth \$|your (home|house) is worth|i('?d| would) offer|offer \$|rate (is|of) \d)/i;

export function draftProblem(draft: string): string | null {
  if (STEERING.test(draft)) return "Draft mentioned neighbourhood demographics or safety";
  if (PROMISES.test(draft)) return "Draft gave a value, offer or approval opinion";
  return null;
}

export const SMS_MAX = 320;

/** Trim an SMS to the limit at a sentence or word boundary. */
export function fitSms(text: string) {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= SMS_MAX) return t;
  const cut = t.slice(0, SMS_MAX - 1);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return end > 120 ? cut.slice(0, end + 1) : cut.slice(0, cut.lastIndexOf(" ")) + "…";
}

/** Hour (0-23) in Toronto for a date. */
export function torontoHour(d: Date, tz = "America/Toronto") {
  return Number(new Intl.DateTimeFormat("en-CA", { hour: "numeric", hourCycle: "h23", timeZone: tz }).format(d));
}

/** Texts only go out 9:00–19:59 Toronto time. Returns null if now is fine, else when to send. */
export function quietHoursDelay(now: Date, tz = "America/Toronto"): Date | null {
  const h = torontoHour(now, tz);
  if (h >= 9 && h < 20) return null;
  // Step forward in 15-minute increments until 9:00 local (handles DST without date maths).
  const t = new Date(now);
  t.setSeconds(0, 0);
  t.setMinutes(Math.ceil(t.getMinutes() / 15) * 15);
  while (torontoHour(t, tz) !== 9) t.setTime(t.getTime() + 15 * 60_000);
  return t;
}

export type Score = "hot" | "warm" | "nurture" | "unknown";

/** Score from a free-text timeline answer. */
export function scoreFromTimeline(timeline?: string): Score {
  if (!timeline) return "unknown";
  const t = timeline.toLowerCase();
  if (/\b(now|asap|immediately|this month|next month|weeks?|1|2|3) ?(months?)?\b|\bspring\b|\bsoon\b/.test(t) && !/\b(year|years|12|18|24)\b/.test(t)) return "hot";
  if (/\b([4-9]|1[01]) ?months?\b|\bsummer\b|\bfall\b|\bautumn\b|\bthis year\b/.test(t)) return "warm";
  if (/\b(year|years|18|24|2028|2029)\b|just (looking|browsing)|not sure|no rush/.test(t)) return "nurture";
  return "unknown";
}
