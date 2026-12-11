import type { CampaignStep, Contact, LeadKind } from "@/lib/types";

export function fillTemplate(text: string, c: Pick<Contact, "name" | "address"> & { city?: string }, agent: string) {
  const first = (c.name || "").split(" ")[0] || "there";
  return text.replace(/\{(first|name|address|agent|city)\}/g, (_, k: string) =>
    ({ first, name: c.name || "there", address: c.address || "your home", agent, city: c.city || "your area" })[k] ?? "",
  );
}

/** Ready-made campaigns Leo can add and edit. */
type Starter = { name: string; about: string; leadTypes?: LeadKind[]; steps: CampaignStep[] };
const E = (day: number, subject: string, body: string): CampaignStep => ({ day, channel: "email", subject, body, auto: true });
const T = (day: number, body: string): CampaignStep => ({ day, channel: "text", subject: "", body, auto: true });
const C = (day: number, subject: string, body: string): CampaignStep => ({ day, channel: "call", subject, body });

export const STARTERS: Starter[] = [
  {
    name: "Buyer lead: first 10 days",
    about: "Fast follow-up for a new buyer: 8 touches in 10 days.",
    leadTypes: ["buyer"],
    steps: [
      E(0, "Your home search, {first}", "Hi {first},\n\nThanks for searching homes with me! I'm {agent}, a local REALTOR® and licensed mortgage broker, so I can help with both the home and the financing.\n\nWhat are the must-haves on your list? Reply here and I'll set up a search that sends you new listings the moment they hit the market.\n\n{agent}"),
      C(0, "Welcome call", "Introduce yourself. Ask: timeline, areas, price range, must-haves, pre-approval, home to sell first?"),
      T(1, "Hi {first}, it's {agent}. Saw you were looking at homes. Want me to send new listings that match what you're after before they hit the big sites?"),
      E(3, "How buying a home works (the short version)", "Hi {first},\n\nHere's the path most of my buyers follow:\n\n1. Get pre-approved, so you know your budget and can move quickly.\n2. Tour homes and compare them.\n3. Make an offer, usually with conditions (financing, inspection).\n4. Firm up, then close with your lawyer.\n\nI'm happy to walk you through any step. When would a quick chat work?\n\n{agent}"),
      C(5, "Check-in call", "Ask what they've seen so far. Offer showings this week."),
      E(7, "Have you been pre-approved yet, {first}?", "Hi {first},\n\nA pre-approval tells you exactly what you can spend and makes your offer stronger. As a mortgage broker I compare lenders for you at no cost, and it usually takes a day or two.\n\nWant me to get that started?\n\n{agent}"),
      T(9, "Hi {first}, {agent} here. Any homes catch your eye this week? I can book showings on short notice."),
      C(10, "Day 10 call", "If no response yet, leave a friendly voicemail and move them to the Buyer education drip."),
    ],
  },
  {
    name: "Buyer education: 16 weeks",
    about: "A helpful email every week or two for buyers who aren't ready yet.",
    steps: [
      E(14, "Picking the right neighbourhood", "Hi {first},\n\nThe right area matters as much as the right house. A few things worth checking: commute at rush hour, schools and parks nearby, future development plans, and what similar homes have sold for recently.\n\nWant a list of recent sales in the areas you're considering?\n\n{agent}"),
      E(21, "The costs beyond the down payment", "Hi {first},\n\nBuyers are often surprised by closing costs: land transfer tax, legal fees, title insurance, a home inspection and moving costs. First-time buyers in Ontario can get land transfer tax rebates that make a real difference.\n\nI'm happy to run the numbers for a home in your price range.\n\n{agent}"),
      E(35, "Why a home inspection is worth it", "Hi {first},\n\nAn inspection looks at the roof, foundation, electrical, plumbing and heating, things you can't judge on a showing. In a calm market we can make the offer conditional on it; in a busy one, some buyers inspect before offering.\n\nAsk me anytime for inspectors I trust.\n\n{agent}"),
      E(49, "How offers work in Ontario", "Hi {first},\n\nAn offer sets the price, deposit, closing date and any conditions (like financing or inspection). The seller can accept, decline or sign it back with changes. Once conditions are met, the deal is firm.\n\nI'll guide you through every line when the time comes.\n\n{agent}"),
      E(63, "Multiple offers: how to compete without overpaying", "Hi {first},\n\nWhen several buyers want the same home, the strongest offers are often the cleanest: a solid deposit, a pre-approval, and a closing date that suits the seller. Price isn't the only lever.\n\nHappy to share what's been winning lately in your area.\n\n{agent}"),
      E(77, "Locking in a mortgage rate", "Hi {first},\n\nA pre-approval can hold a rate for a few months while you shop, which protects you if rates rise. Fixed or variable? It depends on your plans and comfort with change. I can compare options across lenders for you.\n\n{agent}"),
      E(91, "New build or resale?", "Hi {first},\n\nNew builds offer warranties and modern layouts but can come with longer waits and extra closing costs. Resale homes are ready sooner and are often in established neighbourhoods. Each has trade-offs; I can help you weigh them.\n\n{agent}"),
      E(105, "Your moving checklist", "Hi {first},\n\nWhen you're ready: book movers early, set up insurance and utilities, forward your mail, and update your address with CRA and your bank. I share a full checklist with every client.\n\n{agent}"),
      E(112, "Still thinking about buying, {first}?", "Hi {first},\n\nJust checking in. Has anything changed with your plans? If you'd like an updated list of homes or a fresh look at your budget, I'm a quick reply away.\n\n{agent}"),
    ],
  },
  {
    name: "First-time buyer",
    about: "Programs, savings and mortgage basics for first-time buyers.",
    steps: [
      E(0, "Buying your first home, {first}", "Hi {first},\n\nCongratulations on starting your first home search! There are programs that help first-time buyers in Canada, like the First Home Savings Account, the RRSP Home Buyers' Plan and land transfer tax rebates. Together they can be worth thousands.\n\nWant me to see which ones apply to you?\n\n{agent}"),
      C(2, "First-time buyer call", "Explain the process; ask about savings, income, credit; offer a pre-approval."),
      E(5, "How much do you need for a down payment?", "Hi {first},\n\nIn Canada you can buy with less than 20% down, but you'll need mortgage default insurance, which is added to the mortgage. The minimum depends on the price.\n\nI can show you a few scenarios so you know exactly where you stand.\n\n{agent}"),
      E(12, "Your credit score and your mortgage", "Hi {first},\n\nYour credit score affects the rate you're offered. Paying bills on time, keeping card balances low and avoiding new credit before you buy all help.\n\nI can review your situation privately and suggest next steps.\n\n{agent}"),
      T(16, "Hi {first}, {agent} here. Any questions about buying your first place? Happy to help however I can."),
      E(30, "What to look for at a showing", "Hi {first},\n\nLook past the staging: check water pressure, windows, signs of moisture, the age of the roof and furnace, and storage space. And picture daily life there, from parking to the morning commute.\n\n{agent}"),
      E(45, "Ready when you are", "Hi {first},\n\nWhenever you're ready to start looking seriously, I'll set up a search, get your pre-approval going and book showings. Just reply to this email.\n\n{agent}"),
    ],
  },
  {
    name: "Seller lead: first 10 days",
    about: "Fast follow-up for a homeowner thinking of selling.",
    leadTypes: ["seller"],
    steps: [
      E(0, "What your home could sell for, {first}", "Hi {first},\n\nThanks for reaching out about your home. I'm {agent}, a local REALTOR®. I'll prepare a market evaluation based on recent sales nearby, not an online guess.\n\nWhen would be a good time for me to see the home? It takes about 20 minutes.\n\n{agent}"),
      C(0, "Seller welcome call", "Ask: reason for selling, timeline, where they're moving, upgrades, mortgage details. Book the evaluation visit."),
      T(1, "Hi {first}, it's {agent}. I'm putting together recent sales near {address}. Would you like me to drop by to give you an accurate value?"),
      E(3, "What buyers pay more for", "Hi {first},\n\nSmall things move the price: fresh paint in neutral colours, good lighting, a clean and clutter-free space, and great photos. Big renovations rarely pay back before a sale.\n\nI'm happy to walk through your home and tell you what's worth doing (and what isn't).\n\n{agent}"),
      C(5, "Follow-up call", "Offer the market evaluation; answer questions about timing."),
      E(7, "Buying and selling at the same time", "Hi {first},\n\nIf you're also buying, timing matters. We can line up both closings, use a bridge loan if needed, or make your purchase conditional on your sale. As a mortgage broker I can set up the financing too.\n\n{agent}"),
      T(10, "Hi {first}, {agent} here. Still thinking about selling? I can have a free, no-pressure home evaluation ready this week."),
    ],
  },
  {
    name: "Seller education: 4 months",
    about: "Useful seller tips every couple of weeks until they're ready.",
    steps: [
      E(14, "How to price your home to sell", "Hi {first},\n\nPricing right from day one attracts the most buyers. Overpriced homes sit, and buyers start wondering what's wrong. I price from recent sales of similar homes nearby, adjusted for your home's features.\n\n{agent}"),
      E(28, "Getting your home ready to list", "Hi {first},\n\nA simple prep list: declutter, deep clean, fix small things (drips, squeaks, burnt-out bulbs), freshen the front entrance and trim the garden. First impressions start at the curb.\n\n{agent}"),
      E(42, "What happens when you list", "Hi {first},\n\nAfter you sign the listing agreement: photos and video, then the MLS® listing, showings, and offers. I'll review every offer with you and negotiate on your behalf.\n\n{agent}"),
      E(56, "The costs of selling", "Hi {first},\n\nSellers usually pay commission, legal fees, and possibly a mortgage discharge or prepayment penalty. I'll give you a clear estimate of what you'll walk away with before you decide anything.\n\n{agent}"),
      E(70, "Is now a good time to sell?", "Hi {first},\n\nThe best time depends on the local market and on your plans. I can send you a quick update on how homes near {address} are selling right now: prices, days on market and how many are for sale.\n\n{agent}"),
      E(91, "Your mortgage when you sell", "Hi {first},\n\nSelling before your mortgage term ends can mean a penalty, but many mortgages can be ported to your next home. I can check your options as a mortgage broker before you list.\n\n{agent}"),
      E(120, "Thinking of selling this year, {first}?", "Hi {first},\n\nJust checking in. If you'd like an updated value for your home or a plan for selling this year, reply and I'll put one together.\n\n{agent}"),
    ],
  },
  {
    name: "Renter lead: find a rental",
    about: "For people looking to rent, with a path to buying later.",
    leadTypes: ["renter"],
    steps: [
      E(0, "Your rental search, {first}", "Hi {first},\n\nThanks for reaching out about rentals! I'm {agent}, and I help tenants find the right place, at no cost to you in most cases.\n\nWhat's your budget, move-in date and preferred area? I'll start sending matching rentals right away.\n\n{agent}"),
      C(0, "Rental welcome call", "Ask: budget, move-in date, areas, bedrooms, pets, parking, who's moving."),
      T(1, "Hi {first}, it's {agent}. Rentals go fast. Want me to text you new ones as soon as they're listed?"),
      E(3, "How to stand out to landlords", "Hi {first},\n\nHave these ready before you apply: a rental application, a credit report, an employment letter and recent pay stubs, and references. Applications that arrive complete often win.\n\n{agent}"),
      T(7, "Hi {first}, {agent} here. Have you found a place yet? A few new rentals came up that might suit you."),
      E(14, "Your lease: what to check", "Hi {first},\n\nMost Ontario residential tenancies use the Standard Lease form. Check the rent, what's included (utilities, parking), the deposit and the move-in date before signing. I'll review it with you.\n\n{agent}"),
      E(30, "Have you thought about buying?", "Hi {first},\n\nRent or buy? Sometimes a mortgage payment is close to rent. As a mortgage broker I can show you, with no obligation, what owning might cost you.\n\n{agent}"),
      E(90, "Checking in, {first}", "Hi {first},\n\nHow is everything going? If you're still looking, or thinking about buying, I'm here to help.\n\n{agent}"),
    ],
  },
  {
    name: "Landlord lead: rent out or sell",
    about: "For owners of rental properties: finding tenants, or selling.",
    leadTypes: ["landlord"],
    steps: [
      E(0, "Your rental property, {first}", "Hi {first},\n\nThanks for reaching out! I help landlords find good tenants and, when the time is right, sell their investment properties.\n\nTell me a little about the property and your plans, and I'll suggest the best next step.\n\n{agent}"),
      C(0, "Landlord welcome call", "Ask: property type, current tenant situation, rent, plans (lease, sell, buy more)."),
      E(2, "Finding the right tenant", "Hi {first},\n\nGood tenants start with good screening: a full application, credit check, employment confirmation and references. In Ontario we use the Standard Lease form. I handle all of this, plus marketing and showings.\n\n{agent}"),
      E(7, "What's your rental worth today?", "Hi {first},\n\nInvestment properties have changed in value a lot. Want to know what yours could sell for, and how that compares with keeping it? I'll put together the numbers.\n\n{agent}"),
      T(14, "Hi {first}, it's {agent}. Any questions about your rental? Happy to help with tenants or a value update."),
      E(30, "Growing your portfolio", "Hi {first},\n\nIf you're thinking about buying another property, I can help find one and arrange the financing as a mortgage broker. Investment mortgages have their own rules, and I can explain your options.\n\n{agent}"),
      C(60, "Check-in call", "Ask how the property is going; offer a value update or tenant placement."),
    ],
  },
  {
    name: "Unresponsive new lead",
    about: "For leads who haven't replied: short, low-pressure check-ins.",
    steps: [
      T(0, "Hi {first}, it's {agent}. Just making sure you got my message. Are you still looking at homes?"),
      E(2, "Still interested, {first}?", "Hi {first},\n\nI reached out a little while ago and wanted to make sure my note didn't get lost. Is there anything I can help with on your home plans?\n\n{agent}"),
      T(5, "Hi {first}, {agent} here. Is now a bad time? Happy to check back in a few months instead."),
      E(9, "Should I close your file?", "Hi {first},\n\nI haven't heard back, so I'll assume now isn't the right time. If you'd like me to keep you posted on homes or the market, just reply and I'll take care of it.\n\n{agent}"),
      C(14, "Last try call", "One friendly call. If no answer, mark them Nurture."),
    ],
  },
  {
    name: "New lead: first 2 weeks",
    about: "General welcome for any new lead.",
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
    about: "Keep in touch with past clients through the year.",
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
    about: "Reach homeowners before their mortgage renews.",
    steps: [
      { day: 0, channel: "email", subject: "Your mortgage renewal is coming up, {first}", body: "Hi {first},\n\nYour mortgage comes up for renewal in about six months. Lenders' renewal offers are rarely their best rate, so it pays to compare. As a licensed mortgage broker, I can shop it across lenders for you at no cost. Want me to take a look?\n\n{agent}" },
      { day: 30, channel: "call", subject: "Renewal call", body: "Review current rate, balance, goals (pay down faster, consolidate, renovate)." },
      { day: 90, channel: "text", subject: "", body: "Hi {first}, {agent} here. Your renewal is about 3 months away. Want me to start comparing lenders for you?" },
    ],
  },
];
