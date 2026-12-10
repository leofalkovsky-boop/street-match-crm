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

/** Adds the province when it's missing, so "24 Buckthorn Rd, Thornhill" isn't matched to a US town. */
export function withProvince(q: string) {
  if (!q) return q;
  const hasProv = /\b(ON|ONT|Ontario|QC|BC|AB|SK|MB|NS|NB|NL|PE|YT|NT|NU)\b/i.test(q) || /\b[ABCEGHJ-NPRSTVXY]\d[A-Z]\s?\d[A-Z]\d\b/i.test(q);
  return hasProv ? q : `${q}, ON`;
}

/** Describes a bad key without revealing it: length and whether it looks like a Geocodio key (hex). */
export function describeGeocodioKey(k?: string) {
  if (!k) return "no key set";
  const hex = /^[a-f0-9]+$/i.test(k);
  return `${k.length} characters${hex ? ", letters a-f and digits only" : ", contains other characters (a Geocodio key is letters a-f and digits only)"}`;
}

/** Geocode a Canadian street address. Uses Geocodio when GEOCODIO_API_KEY is set, else the postal-area centre. */
export async function geocode(address?: string, postal?: string): Promise<GeoResult | null> {
  const key = process.env.GEOCODIO_API_KEY?.trim().replace(/^["']|["']$/g, "");
  const q = withProvince([address, postal].filter(Boolean).join(", "));
  if (key && q) {
    try {
      const url = `https://api.geocod.io/v1.7/geocode?country=CA&limit=1&q=${encodeURIComponent(q)}&api_key=${key}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) console.error("[geocode]", res.status, (await res.text()).slice(0, 200));
      else {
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

/**
 * Geocode many addresses at once (Geocodio batch: up to 10,000 per request).
 * Falls back to postal-area centres for anything not found, or when no key is set.
 */
/** The last Geocodio problem seen (shown in the app so a bad key or an account issue isn't silent). */
export let lastGeocodeError: string | null = null;

export async function geocodeMany(items: { address?: string; postal?: string }[]): Promise<(GeoResult | null)[]> {
  const key = process.env.GEOCODIO_API_KEY?.trim().replace(/^["']|["']$/g, "");
  const results: (GeoResult | null)[] = items.map(() => null);
  const queries = items.map((i) => withProvince([i.address, i.postal].filter(Boolean).join(", ")));
  if (key) {
    for (let start = 0; start < items.length; start += 1000) {
      const chunk = queries.slice(start, start + 1000);
      const idx = chunk.map((q, i) => (q ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) continue;
      try {
        const res = await fetch(`https://api.geocod.io/v1.7/geocode?country=CA&limit=1&api_key=${key}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(idx.map((i) => chunk[i])),
          signal: AbortSignal.timeout(60_000),
        });
        if (!res.ok) {
          const body = (await res.text()).slice(0, 120);
          lastGeocodeError = res.status === 403 ? `Geocodio says the key in Vercel is invalid (the saved value is ${describeGeocodioKey(key)}; a Geocodio key is 40).` : `Geocodio ${res.status}: ${body}`;
          console.error("[geocode]", lastGeocodeError);
          continue;
        }
        lastGeocodeError = null;
        const data = (await res.json()) as {
          results: { response: { results?: { location: { lat: number; lng: number }; accuracy: number; accuracy_type: string }[] } }[];
        };
        data.results.forEach((r, j) => {
          const hit = r.response.results?.[0];
          if (hit && hit.accuracy >= 0.8) {
            const exact = ["rooftop", "point", "range_interpolation", "nearest_rooftop_match"].includes(hit.accuracy_type);
            results[start + idx[j]] = { lat: hit.location.lat, lng: hit.location.lng, quality: exact ? "exact" : "approximate" };
          }
        });
      } catch (e) {
        lastGeocodeError = `Geocodio request failed: ${(e as Error).message}`;
        console.error("[geocode]", lastGeocodeError);
      }
    }
  }
  return results.map((r, i) => {
    if (r) return r;
    const c = FSA_CENTRES[fsa(items[i].postal)];
    return c ? { lat: c[0], lng: c[1], quality: "approximate" as const } : null;
  });
}
