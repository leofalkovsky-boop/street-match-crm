import type { Contact, Listing } from "@/lib/types";

/**
 * Free home evaluation requests: a homeowner clicks the link in a Street Match alert or value update,
 * says how soon they might move, and Leo gets a call task with everything he needs for the conversation.
 * Stored as a task + timeline note (no new database columns).
 */

export const EVAL_TASK_PREFIX = "Prepare home evaluation";

export const EVAL_TIMINGS = [
  { key: "curious", label: "Just curious" },
  { key: "year", label: "Maybe in the next year or two" },
  { key: "soon", label: "Thinking of selling soon" },
  { key: "move", label: "Thinking of buying and selling (moving up or down)" },
] as const;
export type EvalTiming = (typeof EVAL_TIMINGS)[number]["key"];

export const timingLabel = (k?: string) => EVAL_TIMINGS.find((t) => t.key === k)?.label ?? "Didn't say";

/** Hot first: sellers and movers before the curious. */
export const isHot = (k?: string) => k === "soon" || k === "move";

const money = (n?: number) => (n ? "$" + Math.round(n).toLocaleString("en-CA") : "");

export function evalTaskTitle(c: Pick<Contact, "name" | "address">) {
  return `${EVAL_TASK_PREFIX}: ${c.address || c.name}`;
}

/** What Leo sees on the task: their answer, what triggered it, and their mortgage if he has it. */
export function evalTaskNotes(c: Contact, timing: string, note: string, listing?: Listing | null) {
  const m = c.mortgage;
  const lines = [
    `Requested a free home evaluation for ${c.address || "their home"}.`,
    `Timing: ${timingLabel(timing)}${isHot(timing) ? " (hot: call today)" : ""}.`,
    note ? `Their note: "${note}"` : "",
    listing
      ? `Clicked from the alert about ${listing.address}${listing.soldPrice ? `, sold for ${money(listing.soldPrice)}` : listing.price ? `, listed at ${money(listing.price)}` : ""}.`
      : "",
    m?.balance || m?.maturityDate || m?.lender
      ? `Mortgage: ${[m.lender, m.product, m.rate ? `${m.rate}%` : "", m.balance ? `balance ${money(m.balance)}` : "", m.maturityDate ? `renews ${m.maturityDate}` : ""].filter(Boolean).join(", ")}.`
      : "",
    "Prepare the evaluation (recent sales nearby) and call to walk them through it. It's an estimate, not an appraisal.",
  ];
  return lines.filter(Boolean).join("\n");
}

/** Confirmation email to the homeowner (a direct reply to their request). */
export function evalConfirmation(c: Pick<Contact, "name" | "address">, agent: string, agentTitle: string, brokerage: string, agentPhone?: string) {
  const first = c.name.split(/[\s&]/)[0] || "there";
  return {
    subject: "Your free home evaluation is on its way",
    body: [
      `Hi ${first},`,
      "",
      `Thanks for asking. I'll prepare your home evaluation${c.address ? ` for ${c.address}` : ""} using recent sales near you, and I'll be in touch within 48 hours to walk you through it.`,
      "",
      "If there's anything I should know about the home (renovations, an addition, a finished basement), just reply to this email. It helps me get the number right.",
      "",
      agent,
      agentTitle,
      brokerage,
      agentPhone ?? "",
    ]
      .join("\n")
      .trim(),
  };
}
