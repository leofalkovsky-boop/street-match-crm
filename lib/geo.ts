/** Great-circle distance in miles. */
export function milesBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 3958.8;
  const r = (x: number) => (x * Math.PI) / 180;
  const dLa = r(b.lat - a.lat);
  const dLo = r(b.lng - a.lng);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const fsa = (postal?: string) => (postal ?? "").toUpperCase().replace(/\s/g, "").slice(0, 3);

/**
 * Rough centre points for common postal-code areas, used only when an address can't be
 * geocoded. Results using these are marked "approximate". Extend as needed.
 */
const FSA_CENTRES: Record<string, [number, number]> = {
  L4M: [44.405, -79.672], // Barrie north / east
  L4N: [44.355, -79.675], // Barrie south
  L9S: [44.305, -79.565], // Innisfil (Alcona)
  L9X: [44.45, -79.74], // Midhurst / Springwater
  L9J: [44.33, -79.73], // Barrie west / Essa
};

export interface GeoResult {
  lat: number;
  lng: number;
  quality: "exact" | "approximate";
}

/** Geocode a Canadian street address. Uses Geocodio when GEOCODIO_API_KEY is set, else the postal-area centre. */
export async function geocode(address?: string, postal?: string): Promise<GeoResult | null> {
  const key = process.env.GEOCODIO_API_KEY;
  const q = [address, postal].filter(Boolean).join(", ");
  if (key && q) {
    try {
      const url = `https://api.geocod.io/v1.7/geocode?country=CA&limit=1&q=${encodeURIComponent(q)}&api_key=${key}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        const data = (await res.json()) as {
          results?: { location: { lat: number; lng: number }; accuracy: number; accuracy_type: string }[];
        };
        const hit = data.results?.[0];
        if (hit && hit.accuracy >= 0.8) {
          const exact = ["rooftop", "point", "range_interpolation", "nearest_rooftop_match"].includes(hit.accuracy_type);
          return { lat: hit.location.lat, lng: hit.location.lng, quality: exact ? "exact" : "approximate" };
        }
      }
    } catch {
      // fall through to the postal-area fallback
    }
  }
  const c = FSA_CENTRES[fsa(postal)];
  return c ? { lat: c[0], lng: c[1], quality: "approximate" } : null;
}
