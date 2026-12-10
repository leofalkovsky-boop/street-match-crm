/** Google Maps / Earth links for a property. None of these need an API key. */

export interface Place {
  address: string;
  postal?: string;
  lat?: number;
  lng?: number;
}

/** Full address for Google, with ", ON" when no province is given (most of Leo's homes are in Ontario). */
export function placeQuery(p: Place) {
  const base = [p.address, p.postal].filter(Boolean).join(" ").trim();
  return /\b(ON|Ontario|QC|BC|AB|MB|SK|NS|NB|PE|NL|Canada)\b/i.test(base) ? base : `${base}, ON`;
}

/** Map or satellite view to show inside the page. */
export function embedUrl(p: Place, view: "map" | "satellite") {
  const q = encodeURIComponent(placeQuery(p));
  return `https://maps.google.com/maps?q=${q}&t=${view === "satellite" ? "k" : "m"}&z=${view === "satellite" ? 19 : 16}&output=embed`;
}

export function mapsUrl(p: Place) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeQuery(p))}`;
}

/** Street View at the home when we know where it is; otherwise Google Maps finds the address first. */
export function streetViewUrl(p: Place) {
  return p.lat != null && p.lng != null
    ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat},${p.lng}`
    : mapsUrl(p);
}

/** Google Earth in 3D at the address. */
export function earthUrl(p: Place) {
  return `https://earth.google.com/web/search/${encodeURIComponent(placeQuery(p))}`;
}
