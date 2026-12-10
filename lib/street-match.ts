import { milesBetween } from "@/lib/geo";
import type { Contact, Listing } from "@/lib/types";

export interface MatchHit {
  contact: Contact;
  distanceMi: number;
}

const norm = (s?: string) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Contacts living within their radius of a listing, nearest first.
 * Skips: contacts without a location, unsubscribed contacts, and the listing's own owner (same address).
 * Each contact's own radius wins over the default.
 */
export function matchContacts(listing: Listing, contacts: Contact[], defaultRadiusMi: number): MatchHit[] {
  if (listing.lat == null || listing.lng == null) return [];
  const here = { lat: listing.lat, lng: listing.lng };
  return contacts
    .filter((c) => c.lat != null && c.lng != null && !c.unsubscribedAt && c.addressType !== "work")
    .filter((c) => !c.address || norm(c.address) !== norm(listing.address))
    .map((c) => ({ contact: c, distanceMi: milesBetween(here, { lat: c.lat!, lng: c.lng! }) }))
    .filter((m) => m.distanceMi <= (m.contact.matchRadiusMi ?? defaultRadiusMi))
    .sort((a, b) => a.distanceMi - b.distanceMi);
}
