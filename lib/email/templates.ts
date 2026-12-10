import type { EmailBlock } from "@/lib/types";

const uid = () => Math.random().toString(36).slice(2, 10);
type Draft = { name: string; subject: string; preheader: string; blocks: EmailBlock[] };

export const TEMPLATES: { key: string; label: string; make: () => Draft }[] = [
  {
    key: "market",
    label: "Monthly market update",
    make: () => ({
      name: "Market update",
      subject: "Your [Month] Barrie market update",
      preheader: "Prices, sales and what it means for you, in two minutes.",
      blocks: [
        { type: "header", id: uid(), showPhoto: true },
        { type: "heading", id: uid(), text: "Barrie & Simcoe County: [Month] at a glance" },
        { type: "stats", id: uid(), items: [{ label: "Average price", value: "[$000K]" }, { label: "Homes sold", value: "[000]" }, { label: "Days on market", value: "[00]" }] },
        { type: "text", id: uid(), text: "Hi {first},\n\n[Two or three sentences on what changed this month and why.]\n\n**What it means for you:** [one practical takeaway for buyers and one for sellers]." },
        { type: "button", id: uid(), label: "What's my home worth?", url: "https://leofalkovsky.com" },
        { type: "divider", id: uid() },
        { type: "text", id: uid(), text: "Thinking about your mortgage renewal? As a licensed mortgage broker I can compare lenders for you at no cost. Just reply to this email." },
      ],
    }),
  },
  {
    key: "listed",
    label: "Just listed",
    make: () => ({
      name: "Just listed",
      subject: "Just listed near you, {first}",
      preheader: "A new home on the market in your neighbourhood.",
      blocks: [
        { type: "header", id: uid(), showPhoto: false },
        { type: "heading", id: uid(), text: "Just listed" },
        { type: "image", id: uid(), url: "", alt: "Front of the home" },
        { type: "listing", id: uid(), listingId: "", note: "" },
        { type: "text", id: uid(), text: "Hi {first},\n\nA home just came on the market close to you. Sales this close are the best guide to what your own home is worth. Curious? I'm happy to put together a free estimate." },
        { type: "button", id: uid(), label: "Book a showing", url: "https://leofalkovsky.com" },
      ],
    }),
  },
  {
    key: "sold",
    label: "Just sold",
    make: () => ({
      name: "Just sold",
      subject: "Just sold in your neighbourhood",
      preheader: "Another home near you has sold. Here's what it means.",
      blocks: [
        { type: "header", id: uid(), showPhoto: false },
        { type: "heading", id: uid(), text: "Just sold: [address]" },
        { type: "image", id: uid(), url: "", alt: "The sold home" },
        { type: "text", id: uid(), text: "Hi {first},\n\nWe just sold [address] in [number] days. Buyers are still looking in your area, and some of them didn't get this one.\n\nIf you've wondered what your home could sell for, I'd be glad to tell you." },
        { type: "button", id: uid(), label: "Get my home's value", url: "https://leofalkovsky.com" },
      ],
    }),
  },
  {
    key: "openhouse",
    label: "Open house invitation",
    make: () => ({
      name: "Open house",
      subject: "You're invited: open house this [day]",
      preheader: "Drop by, no appointment needed.",
      blocks: [
        { type: "header", id: uid(), showPhoto: true },
        { type: "heading", id: uid(), text: "Open house: [day], [time]" },
        { type: "image", id: uid(), url: "", alt: "The home" },
        { type: "listing", id: uid(), listingId: "", note: "" },
        { type: "text", id: uid(), text: "Hi {first},\n\nCome see it in person this [day] from [time]. Bring your questions, and your neighbours." },
        { type: "button", id: uid(), label: "Get directions", url: "https://maps.google.com" },
      ],
    }),
  },
  {
    key: "value",
    label: "Home value check-in",
    make: () => ({
      name: "Home value check-in",
      subject: "What's your home worth today, {first}?",
      preheader: "A free, no-obligation update for {address}.",
      blocks: [
        { type: "header", id: uid(), showPhoto: true },
        { type: "heading", id: uid(), text: "What's {address} worth today?" },
        { type: "text", id: uid(), text: "Hi {first},\n\nPrices near you have been moving. I'd be happy to put together a free, no-obligation estimate from recent nearby sales, with no pressure to sell." },
        { type: "button", id: uid(), label: "Send me my estimate", url: "mailto:leo@leofalkovsky.com?subject=Home%20value%20estimate" },
      ],
    }),
  },
  {
    key: "renewal",
    label: "Mortgage renewal reminder",
    make: () => ({
      name: "Mortgage renewal reminder",
      subject: "Your mortgage renewal: don't just sign it, {first}",
      preheader: "Your lender's renewal offer is rarely its best rate.",
      blocks: [
        { type: "header", id: uid(), showPhoto: true },
        { type: "heading", id: uid(), text: "Renewing soon? Compare first." },
        { type: "text", id: uid(), text: "Hi {first},\n\nWhen your mortgage comes up for renewal, your lender's first offer is rarely its best. As a licensed mortgage broker, I can compare rates across lenders for you at no cost, and look at ways to pay it off sooner.\n\nIt takes one short call." },
        { type: "button", id: uid(), label: "Book a renewal review", url: "https://leofalkovsky.ca" },
      ],
    }),
  },
  {
    key: "holiday",
    label: "Holiday greeting",
    make: () => ({
      name: "Holiday greeting",
      subject: "Happy holidays from {agent}",
      preheader: "Wishing you a warm season at home.",
      blocks: [
        { type: "header", id: uid(), showPhoto: true },
        { type: "heading", id: uid(), text: "Happy holidays, {first}!" },
        { type: "text", id: uid(), text: "Thank you for being part of my year. I hope your home is full of warmth and good company this season.\n\nAll the best for the new year." },
      ],
    }),
  },
  {
    key: "blank",
    label: "Blank",
    make: () => ({ name: "Untitled email", subject: "", preheader: "", blocks: [{ type: "header", id: uid(), showPhoto: true }, { type: "text", id: uid(), text: "Hi {first},\n\n" }] }),
  },
];
