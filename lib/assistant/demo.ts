import { looksLikeTimeline, scoreFromTimeline } from "./rules";
import type { Contact, Conversation, Qualification, Settings } from "@/lib/types";
import type { TurnResult } from "./engine";

type Field = keyof Qualification;

const QUESTIONS: Record<string, (s: Settings, q: Qualification) => string> = {
  timeline: (_s, q) =>
    q.intent === "sell" ? "Thanks! When are you hoping to sell?" : "Great! What's your timeline for making a move?",
  areas: (_s, q) =>
    q.intent === "sell" ? "Which area is your home in?" : "Which areas are you most interested in? Barrie, Innisfil, Springwater, Oro-Medonte, or somewhere else?",
  priceRange: (_s, q) =>
    q.intent === "sell" ? "Do you have a price in mind, or would a free market evaluation help?" : "What price range are you thinking about?",
  preApproved: (s) =>
    `Do you have a mortgage pre-approval yet? If not, no problem: ${s.agentName.split(" ")[0]} is also a licensed mortgage broker and can help with that too.`,
  homeToSell: () => "Do you have a home you'd need to sell first?",
  bestContact: () => "What's the best time and way to reach you?",
};

function nextField(q: Qualification): Field | null {
  const order: Field[] = ["timeline", "areas", "priceRange"];
  if (q.intent !== "sell" && !q.needsMortgage) order.push("preApproved");
  if (q.intent === "buy") order.push("homeToSell");
  order.push("bestContact");
  return order.find((f) => !q[f]) ?? null;
}

function parse(field: string, text: string): Partial<Qualification> {
  const t = text.trim();
  const l = t.toLowerCase();
  if (field === "intent") {
    if (/\bboth\b|buy.*sell|sell.*buy/.test(l)) return { intent: "both" };
    if (/\bsell/.test(l)) return { intent: "sell" };
    if (/\bbuy|purchas|looking for/.test(l)) return { intent: "buy" };
    if (/\bjust (looking|browsing)|curious/.test(l)) return { intent: "browsing" };
    return {};
  }
  if (field === "preApproved") {
    if (/\b(yes|yep|yeah|already|approved)\b/.test(l) && !/\bnot\b/.test(l)) return { preApproved: "yes" };
    if (/\b(working on|in progress|applying|soon)\b/.test(l)) return { preApproved: "in progress" };
    return { preApproved: "no" };
  }
  if (field === "homeToSell") return { homeToSell: /\b(yes|yep|yeah|we do|i do)\b/.test(l) ? "yes" : "no" };
  return { [field]: t.slice(0, 200) } as Partial<Qualification>;
}

/** Scripted replies used when no Anthropic API key is set, so the CRM can be tried for free. */
export function demoReply(s: Settings, contact: Contact, conv: Conversation, text: string): TurnResult {
  const asked = conv.lastAsked ?? "intent";
  // An answer that doesn't fit the question (e.g. "also need a mortgage" when asked about timing) isn't saved.
  const fits = asked !== "timeline" || looksLikeTimeline(text);
  const profile = fits ? parse(asked, text) : {};
  const q: Qualification = { ...contact.qualification, ...profile };
  const result: TurnResult = { reply: "", profile, model: "demo", tools: ["update_lead_profile"] };

  if (asked === "intent" && !q.intent) {
    result.reply = "Happy to help! To point you in the right direction, are you thinking about buying a home, selling one, or both?";
    result.lastAsked = "intent";
    return result;
  }
  if (!fits) {
    result.reply = "Got it! And roughly when are you hoping to make a move: in the next few months, later this year, or further out?";
    result.lastAsked = "timeline";
    return result;
  }
  if (q.timeline) {
    const sc = scoreFromTimeline(q.timeline);
    if (sc !== "unknown") result.score = sc;
  }

  const next = nextField(q);
  if (next) {
    result.reply = QUESTIONS[next](s, q);
    result.lastAsked = next;
    return result;
  }

  const first = s.agentName.split(" ")[0];
  result.reply = s.bookingLink
    ? `Perfect, thank you! ${first} would love to chat. You can pick a time that suits you here: ${s.bookingLink}`
    : `Perfect, thank you! I'll pass this to ${first} and he'll reach out at the time you mentioned.`;
  result.lastAsked = "";
  result.handoff = { reason: "Qualified and ready for a call" };
  result.tools.push("handoff_to_leo");
  return result;
}
