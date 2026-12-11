export type Channel = "sms" | "email" | "chat";
export type LeadScore = "hot" | "warm" | "nurture" | "unknown";
export type AiStatus = "active" | "paused" | "handed_off" | "off";
export type ContactStage = "New lead" | "Active buyer" | "Active seller" | "Past client" | "Sphere";

export interface Qualification {
  intent?: "buy" | "sell" | "both" | "browsing";
  timeline?: string;
  areas?: string;
  priceRange?: string;
  bedrooms?: string;
  mustHaves?: string;
  preApproved?: "yes" | "no" | "in progress";
  homeToSell?: "yes" | "no";
  bestContact?: string;
  needsMortgage?: "yes";
  /** Set when Leo started the conversation: what Ava should aim for in her replies. */
  _outreach?: string;
}

export interface Contact {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  postal?: string;
  lat?: number;
  lng?: number;
  geoQuality?: "exact" | "approximate";
  stage: ContactStage;
  source: string;
  sourcePage?: string;
  score: LeadScore;
  qualification: Qualification;
  matchRadiusMi?: number;
  consentEmail?: "express" | "implied" | "none";
  consentSms?: "express" | "implied" | "none";
  consentSource?: string;
  consentDate?: string;
  unsubscribedAt?: string;
  notes?: string;
  company?: string;
  birthday?: string;
  /** Where the address came from; only home/other addresses are used for Street Match. */
  addressType?: "home" | "other" | "work";
  /** Leo's value estimates over time (from his own comparable-sales analysis). */
  valueHistory?: { date: string; value: number }[];
  purchasePrice?: number;
  /** YYYY-MM-DD */
  purchaseDate?: string;
  mortgageBalance?: number;
  /** YYYY-MM-DD: Leo is also a mortgage broker, so renewals are a key reason to call. */
  mortgageRenewal?: string;
  lastValueUpdateSent?: string;
  campaignId?: string;
  campaignStart?: string;
  createdAt: string;
  lastContactedAt?: string;
  sample?: boolean;
  /** Labels Leo groups people by ("Investor", "Barrie buyer", "Open house 12 Oak"). */
  tags?: string[];
  /** Pinned priority: 1st, 2nd or 3rd. */
  priority?: 1 | 2 | 3;
  /** Home Buyer, Home Seller, Rental, Investor… */
  leadType?: string;
  city?: string;
  priceMin?: number;
  priceMax?: number;
  /** When they plan to move, in their words ("Spring 2027", "0-3 months"). */
  timeline?: string;
  /** Spouse, partner, co-buyer, lawyer… */
  additionalContacts?: AdditionalContact[];
  /** YYYY-MM-DD */
  weddingAnniversary?: string;
  buyerInfo?: BuyerInfo;
  sellerInfo?: SellerInfo;
  /** Leo's own fields: name → value. */
  customFields?: Record<string, string>;
  /** Who referred them (AgentLocator's "Ref. Source") */
  refSource?: string;
  ownsOrRents?: "owns" | "rents";
  houseToSell?: "yes" | "no";
  homePhone?: string;
  workPhone?: string;
  /** Street Match alerts: tell this person when homes near theirs list, sell or change price. */
  homeAlerts?: HomeAlert[];
  /** Id in the system the contact came from (e.g. AgentLocator), so a re-import doesn't duplicate. */
  externalId?: string;
  /** Homes they looked at on Leo's search site, most recent first. */
  propertyViews?: ViewedProperty[];
  /** Last time they were active on Leo's websites. */
  lastActiveAt?: string;
  /** Their current mortgage (rate, type, maturity, balance…). */
  mortgage?: MortgageInfo;
}

export const ALERT_EVENTS = ["new", "sold", "price"] as const;
export type AlertEvent = (typeof ALERT_EVENTS)[number];
export const ALERT_EVENT_LABELS: Record<AlertEvent, string> = { new: "New listings", sold: "Solds", price: "Price changes" };

export interface HomeAlert {
  id: string;
  /** The home being watched (usually theirs) */
  address: string;
  postal?: string;
  lat?: number;
  lng?: number;
  /** street: same street and city · radius: within radiusKm · building: same building (condos) */
  area: "street" | "radius" | "building";
  radiusKm?: number;
  frequency: "daily" | "weekly";
  events: AlertEvent[];
  active: boolean;
  /** Where the enrollment came from, e.g. "AgentLocator" */
  source?: string;
  lastSentAt?: string;
  createdAt: string;
}

export interface AdditionalContact {
  name: string;
  relation?: string;
  phone?: string;
  email?: string;
}

export interface BuyerInfo {
  areas?: string;
  propertyType?: string;
  beds?: string;
  baths?: string;
  mustHaves?: string;
  preApproved?: "yes" | "no" | "in progress";
  lender?: string;
}

export interface SellerInfo {
  address?: string;
  expectedPrice?: number;
  timeline?: string;
  reason?: string;
  mortgageWith?: string;
}

export interface ContactFile {
  id: string;
  contactId: string;
  name: string;
  size: number;
  mime: string;
  /** Storage path */
  path: string;
  createdAt: string;
}

export interface SavedFilter {
  id: string;
  name: string;
  /** The Contacts page query string, e.g. "stage=New+lead&tag=Investor" */
  query: string;
  createdAt: string;
}

export interface Listing {
  id: string;
  mls?: string;
  address: string;
  postal?: string;
  city?: string;
  lat?: number;
  lng?: number;
  price?: number;
  beds?: number;
  baths?: number;
  url?: string;
  status: "active" | "sold" | "terminated";
  listedAt: string;
  source: "feed" | "manual" | "sample";
  /** Set by the MLS feed, for Street Match sold and price-change alerts */
  soldAt?: string;
  soldPrice?: number;
  previousPrice?: number;
  priceChangedAt?: string;
}

export interface StreetMatch {
  id: string;
  listingId: string;
  contactId: string;
  distanceMi: number;
  createdAt: string;
  contactedAt?: string;
  dismissedAt?: string;
}

export interface Conversation {
  id: string;
  contactId: string;
  channel: Channel;
  aiStatus: AiStatus;
  handoffReason?: string;
  handoffAt?: string;
  followUpsSent: number;
  nextFollowUpAt?: string;
  chatSessionId?: string;
  /** Demo mode: which question was asked last. */
  lastAsked?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  direction: "in" | "out";
  author: "lead" | "ai" | "leo" | "system";
  channel: Channel;
  body: string;
  status: "received" | "queued" | "sent" | "simulated" | "blocked" | "failed";
  statusNote?: string;
  scheduledFor?: string;
  model?: string;
  toolsUsed?: string[];
  createdAt: string;
}

export interface Settings {
  agentName: string;
  assistantName: string;
  brokerage: string;
  agentEmail: string;
  agentMobile?: string;
  bookingLink?: string;
  defaultRadiusMi: number;
  assistantEnabled: boolean;
  timezone: string;
  /** Email branding */
  brandColor: string;
  accentColor: string;
  logoUrl?: string;
  headshotUrl?: string;
  agentTitle: string;
  agentPhone?: string;
  /** CASL requires a valid mailing address in every commercial email. */
  mailingAddress?: string;
  /** Lenders' prime rate in %, used to show variable clients' current rate. */
  primeRate?: number;
  /** Today's best rates Leo can offer; drives the Opportunities page. */
  marketRates?: import("./opportunities").MarketRates;
}

export const DEFAULT_SETTINGS: Settings = {
  agentName: "Leo Falkovsky",
  assistantName: "Ava",
  brokerage: "RE/MAX Hallmark Chay Realty, Brokerage",
  agentEmail: "leo@leofalkovsky.com",
  defaultRadiusMi: 5,
  assistantEnabled: true,
  timezone: "America/Toronto",
  brandColor: "#0B1B33",
  accentColor: "#B08D3C",
  agentTitle: "REALTOR® & Mortgage Broker",
};

export const TASK_KINDS = ["Call", "Email", "Text", "Showing", "Meeting", "Follow-up", "Other"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export interface Task {
  id: string;
  contactId?: string;
  dealId?: string;
  title: string;
  kind: TaskKind;
  /** YYYY-MM-DD, Toronto date */
  due?: string;
  /** HH:MM */
  time?: string;
  notes?: string;
  /** Set when the task is a campaign step: the message is pre-written. */
  campaignId?: string;
  subject?: string;
  body?: string;
  /** A drip step that sends itself when due (otherwise it's a reminder for Leo). */
  auto?: boolean;
  done: boolean;
  doneAt?: string;
  createdAt: string;
}

export const DEAL_STAGES = ["Lead", "Appointment", "Active", "Offer", "Conditional", "Firm", "Closed"] as const;
export type DealStage = (typeof DEAL_STAGES)[number] | "Lost";
export const DOC_STATUSES = ["Not started", "Sent for signature", "Signed", "Not needed"] as const;
export const MORTGAGE_STATUSES = ["Not discussed", "Pre-approval", "Approved", "Funded", "Elsewhere"] as const;

/** Typical Ontario paperwork; Leo confirms exact forms with his brokerage. */
export const DEAL_DOCS: Record<"Buyer" | "Seller", string[]> = {
  Buyer: ["RECO Information Guide acknowledgment", "Buyer Representation Agreement", "FINTRAC identification record", "Agreement of Purchase and Sale", "Confirmation of Co-operation", "Deposit receipt", "Waiver / amendment"],
  Seller: ["RECO Information Guide acknowledgment", "Listing Agreement", "FINTRAC identification record", "Agreement of Purchase and Sale", "Confirmation of Co-operation", "Deposit receipt", "Waiver / amendment"],
};

export interface Deal {
  id: string;
  contactId: string;
  side: "Buyer" | "Seller";
  address?: string;
  price?: number;
  /** Leo's commission, percent of price */
  commissionPct: number;
  stage: DealStage;
  closeDate?: string;
  docs: Record<string, (typeof DOC_STATUSES)[number]>;
  mortgage: (typeof MORTGAGE_STATUSES)[number];
  notes?: string;
  createdAt: string;
  closedAt?: string;
}

export const ACTIVITY_KINDS = ["Note", "Call", "Meeting", "Showing", "Email", "Text"] as const;
export const CALL_OUTCOMES = ["Talked", "Left voicemail", "No answer", "Wrong number"] as const;
/** Kinds that only come from an import (AgentLocator history), never typed in by hand. */
export const IMPORTED_KINDS = ["Property view", "Property liked", "Website visit", "Stage change", "System"] as const;
export interface Activity {
  id: string;
  contactId: string;
  kind: (typeof ACTIVITY_KINDS)[number] | (typeof IMPORTED_KINDS)[number];
  note: string;
  /** Pinned notes stay at the top of the timeline. */
  pinned?: boolean;
  /** For calls */
  outcome?: (typeof CALL_OUTCOMES)[number];
  /** YYYY-MM-DD */
  date: string;
  createdAt: string;
  /** Exact time it happened (imported history); `date` stays the day. */
  at?: string;
  /** Where it came from, e.g. "AgentLocator". */
  source?: string;
  /** Id in that system, so re-importing doesn't duplicate. */
  externalId?: string;
  /** Imported details: direction ("in"/"out"), status ("Delivered", "Opened", "Failed"…), subject, MLS number… */
  meta?: { direction?: "in" | "out"; status?: string; subject?: string; mls?: string; url?: string; views?: number; bot?: boolean };
}

/** The client's current mortgage, for renewal and refinance follow-up. */
export interface MortgageInfo {
  lender?: string;
  /** e.g. "Conventional", "Manulife One", "HELOC", "Private" */
  product?: string;
  rateType?: "fixed" | "variable" | "adjustable" | "heloc";
  /** Fixed rate, or the current rate if they quote it, in % (e.g. 4.29) */
  rate?: number;
  /** Variable: discount below (negative) or premium above prime, in % (e.g. -0.9 for prime − 0.90) */
  primeOffset?: number;
  /** Term length in years */
  termYears?: number;
  /** YYYY-MM-DD */
  startDate?: string;
  /** YYYY-MM-DD, end of the term (renewal date) */
  maturityDate?: string;
  /** Balance on a given date */
  balance?: number;
  /** YYYY-MM-DD the balance is from */
  balanceDate?: string;
  /** Remaining amortization in years, as of balanceDate */
  amortizationYears?: number;
  /** Balance expected at maturity (entered, or estimated) */
  balanceAtMaturity?: number;
  payment?: number;
  paymentFrequency?: "monthly" | "semi-monthly" | "bi-weekly" | "accelerated bi-weekly" | "weekly" | "accelerated weekly";
  insurance?: "insured" | "insurable" | "uninsured";
  occupancy?: "owner-occupied" | "rental" | "second home";
  propertyValue?: number;
  /** Did Leo arrange it? */
  arrangedByLeo?: boolean;
  notes?: string;
  updatedAt?: string;
}

/** A home the lead looked at on Leo's search site (from AgentLocator). */
export interface ViewedProperty {
  address: string;
  city?: string;
  community?: string;
  mls?: string;
  price?: number;
  views?: number;
  photosViewed?: number;
  lastViewed?: string;
  beds?: number;
  baths?: number;
  type?: string;
  saved?: boolean;
  soldPrice?: number;
  soldDate?: string;
  image?: string;
}

export interface CampaignStep {
  /** Days after enrolment */
  day: number;
  channel: "email" | "text" | "call";
  /** Email subject, or the call's purpose */
  subject: string;
  /** Message text with {first}, {name}, {address}, {agent} */
  body: string;
  /** Email and text steps can go out on their own (10 am on weekdays, consent required); calls are always a task. */
  auto?: boolean;
}

/** Who a drip is written for; new leads of that kind can start it automatically. */
export const LEAD_KINDS = ["buyer", "seller", "renter", "landlord"] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];
export const LEAD_KIND_LABELS: Record<LeadKind, string> = { buyer: "Buyers", seller: "Sellers", renter: "Renters", landlord: "Landlords" };

export interface Campaign {
  id: string;
  name: string;
  steps: CampaignStep[];
  /** Start this drip automatically for new leads of these kinds. */
  leadTypes?: LeadKind[];
  createdAt: string;
}

export type EmailBlock =
  | { type: "header"; id: string; showPhoto: boolean }
  | { type: "heading"; id: string; text: string }
  | { type: "text"; id: string; text: string }
  | { type: "image"; id: string; url: string; alt: string; link?: string }
  | { type: "button"; id: string; label: string; url: string }
  | { type: "listing"; id: string; listingId: string; note?: string }
  | { type: "stats"; id: string; items: { label: string; value: string }[] }
  | { type: "divider"; id: string };

export interface EmailDesign {
  id: string;
  name: string;
  subject: string;
  /** Preview line shown after the subject in the inbox */
  preheader: string;
  blocks: EmailBlock[];
  createdAt: string;
  updatedAt: string;
}
