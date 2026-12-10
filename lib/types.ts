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
  createdAt: string;
  lastContactedAt?: string;
  sample?: boolean;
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
}

export const DEFAULT_SETTINGS: Settings = {
  agentName: "Leo Falkovsky",
  assistantName: "Ava",
  brokerage: "RE/MAX Hallmark Chay Realty, Brokerage",
  agentEmail: "leo@leofalkovsky.com",
  defaultRadiusMi: 5,
  assistantEnabled: true,
  timezone: "America/Toronto",
};
