// Ready-made goals for conversations Leo starts and Ava continues.
export const GOALS = {
  mortgage: {
    label: "Mortgage check-in",
    message: "Hi {first}, it's Leo Falkovsky. Just checking in to see how everything is going with your mortgage. Has it come up for renewal yet?",
    goal: "Mortgage check-in. Find out whether their mortgage has renewed and with which lender, whether it's fixed or variable, the rate (or discount off prime for variable), and when the current term matures. Offer a free, no-obligation mortgage review with Leo. Hand off to Leo as soon as they're interested or ask anything specific.",
  },
  renewal: {
    label: "Renewal coming up",
    message: "Hi {first}, it's Leo Falkovsky. Your mortgage term is coming up for renewal soon. Before you sign your lender's offer, would you like me to compare rates for you? It's free and there's no obligation.",
    goal: "Upcoming renewal. Confirm their maturity date, current lender and rate, and whether they've received a renewal offer yet (and what rate it shows). Offer Leo's free rate comparison. Hand off to Leo as soon as they say yes or ask about rates.",
  },
  pastClient: {
    label: "Past client check-in",
    message: "Hi {first}, it's Leo Falkovsky. It's been a while, so I wanted to check in. How are you enjoying the home?",
    goal: "Past-client check-in. Be warm and brief. Ask how they're enjoying their home and whether any plans are coming up (moving, renovating, refinancing, buying a rental). Ask whether they know anyone thinking of buying or selling. Hand off to Leo if there's any interest.",
  },
} as const;
export type GoalKey = keyof typeof GOALS;
