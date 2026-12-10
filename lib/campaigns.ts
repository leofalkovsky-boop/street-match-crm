import type { CampaignStep, Contact } from "@/lib/types";

export function fillTemplate(text: string, c: Pick<Contact, "name" | "address">, agent: string) {
  const first = (c.name || "").split(" ")[0] || "there";
  return text.replace(/\{(first|name|address|agent)\}/g, (_, k: string) =>
    ({ first, name: c.name || "there", address: c.address || "your home", agent })[k] ?? "",
  );
}

/** Ready-made campaigns Leo can add and edit. */
export const STARTERS: { name: string; steps: CampaignStep[] }[] = [
  {
    name: "New lead: first 2 weeks",
    steps: [
      { day: 0, channel: "call", subject: "Welcome call", body: "Introduce yourself; ask about timeline, budget, areas and mortgage pre-approval." },
      { day: 1, channel: "email", subject: "Great to connect, {first}", body: "Hi {first},\n\nThanks for reaching out! I'd love to hear more about what you're looking for and help however I can. Is there a good time for a quick call this week?\n\n{agent}" },
      { day: 3, channel: "text", subject: "", body: "Hi {first}, it's {agent}. I pulled together a few homes I think you'd like. Want me to send them over?" },
      { day: 7, channel: "call", subject: "Follow-up call", body: "Check in; offer showings or a mortgage pre-approval chat." },
      { day: 14, channel: "email", subject: "Your home search, {first}", body: "Hi {first},\n\nJust checking in to see how your plans are shaping up. Happy to set up a few showings or run the numbers on a mortgage whenever suits you.\n\n{agent}" },
    ],
  },
  {
    name: "Past client: stay in touch (1 year)",
    steps: [
      { day: 0, channel: "email", subject: "Thinking of you, {first}", body: "Hi {first},\n\nJust a quick hello! I hope you're loving the home. If anything comes up, from contractors to market questions, I'm always happy to help.\n\n{agent}" },
      { day: 90, channel: "text", subject: "", body: "Hi {first}, it's {agent}. Hope all is well at home! Let me know if you'd ever like a value update." },
      { day: 180, channel: "email", subject: "What's your home worth today, {first}?", body: "Hi {first},\n\nPrices around {address} have been moving. Would you like a free, no-obligation update on what your home could sell for today?\n\n{agent}" },
      { day: 270, channel: "call", subject: "Check-in call", body: "Catch up; ask about mortgage renewal timing and referrals." },
      { day: 365, channel: "email", subject: "Happy home anniversary, {first}!", body: "Hi {first},\n\nHard to believe it's been another year in your home! If you'd ever like an update on its value, or have questions about your mortgage renewal, I'm here.\n\n{agent}" },
    ],
  },
  {
    name: "Mortgage renewal: 6 months out",
    steps: [
      { day: 0, channel: "email", subject: "Your mortgage renewal is coming up, {first}", body: "Hi {first},\n\nYour mortgage comes up for renewal in about six months. Lenders' renewal offers are rarely their best rate, so it pays to compare. As a licensed mortgage broker, I can shop it across lenders for you at no cost. Want me to take a look?\n\n{agent}" },
      { day: 30, channel: "call", subject: "Renewal call", body: "Review current rate, balance, goals (pay down faster, consolidate, renovate)." },
      { day: 90, channel: "text", subject: "", body: "Hi {first}, {agent} here. Your renewal is about 3 months away. Want me to start comparing lenders for you?" },
    ],
  },
];
